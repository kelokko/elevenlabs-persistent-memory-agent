import { ConversationStorage, TranscriptMessage, StoredConversation } from './storage';

// ElevenLabs API types
interface ElevenLabsConversation {
  conversation_id: string;
  agent_id: string;
  start_time_unix_secs: number;
  call_duration_secs: number;
  message_count: number;
  status: string;
  transcript_summary?: string;
  call_summary_title?: string;
}

interface ElevenLabsTranscript {
  source: 'user' | 'ai' | 'system';
  message: string;
  timestamp?: string;
}

interface ElevenLabsConversationDetail {
  conversation_id: string;
  agent_id: string;
  status: string;
  transcript?: ElevenLabsTranscript[];
}

const ELEVENLABS_API_BASE = 'https://api.elevenlabs.io/v1';
const AGENT_ID = 'agent_9601kg9p8myyfm6bc0n2q4xmwvfh';

/**
 * ONE-TIME SCRIPT: Import all existing conversations from ElevenLabs
 * 
 * Usage:
 * 1. Add your ElevenLabs API key below
 * 2. Run this function once in development
 * 3. All existing conversations will be imported
 * 4. Remove/comment out after successful import
 */
export async function syncElevenLabsHistory(apiKey: string) {
  if (!apiKey) {
    throw new Error('ElevenLabs API key is required');
  }

  console.log('🚀 Starting ElevenLabs history sync...');

  try {
    // Check if we already have conversations (avoid re-sync)
    const existingCount = await ConversationStorage.getConversationCount();
    if (existingCount > 0) {
      const shouldProceed = confirm(`You already have ${existingCount} conversations. Import anyway? This may create duplicates.`);
      if (!shouldProceed) {
        console.log('❌ Sync cancelled by user');
        return;
      }
    }

    // Step 1: Fetch all conversations for your agent
    console.log('“ Fetching conversation list from ElevenLabs...');
    const conversations = await fetchAllConversations(apiKey);
    console.log(`“ Found ${conversations.length} conversations`);

    // Step 2: Import each conversation
    let imported = 0;
    let errors = 0;

    for (const [index, conversation] of conversations.entries()) {
      try {
        console.log(`“ Importing conversation ${index + 1}/${conversations.length}: ${conversation.call_summary_title || conversation.conversation_id}`);
        
        // Get full transcript
        const detail = await fetchConversationDetail(apiKey, conversation.conversation_id);
        
        if (!detail.transcript || detail.transcript.length === 0) {
          console.log(`⚠️  Skipping conversation ${conversation.conversation_id} - no transcript available`);
          continue;
        }

        // Convert to our format
        const storedConversation = convertToStoredConversation(conversation, detail);
        
        // Check for duplicates (basic check by comparing message content)
        const existing = await ConversationStorage.getConversations();
        const isDuplicate = existing.some(existing => 
          existing.messages.length === storedConversation.messages.length &&
          existing.startTime.getTime() === storedConversation.startTime.getTime()
        );

        if (isDuplicate) {
          console.log(`⚠️  Skipping duplicate conversation: ${storedConversation.title}`);
          continue;
        }

        // Save to local storage
        await ConversationStorage.saveConversation(
          storedConversation.messages,
          storedConversation.startTime,
          storedConversation.endTime
        );

        imported++;
        console.log(`✅ Imported: ${storedConversation.title}`);

        // Small delay to be respectful to the API
        await new Promise(resolve => setTimeout(resolve, 100));

      } catch (error) {
        console.error(`❌ Error importing conversation ${conversation.conversation_id}:`, error);
        errors++;
      }
    }

    console.log(`🎉 Sync completed!`);
    console.log(`✅ Imported: ${imported} conversations`);
    console.log(`❌ Errors: ${errors} conversations`);
    console.log(`“ Total local conversations: ${await ConversationStorage.getConversationCount()}`);

  } catch (error) {
    console.error('’ Sync failed:', error);
    throw error;
  }
}

async function fetchAllConversations(apiKey: string): Promise<ElevenLabsConversation[]> {
  const allConversations: ElevenLabsConversation[] = [];
  let cursor: string | undefined;
  let hasMore = true;

  while (hasMore) {
    const url = new URL(`${ELEVENLABS_API_BASE}/convai/conversations`);
    url.searchParams.set('agent_id', AGENT_ID);
    url.searchParams.set('page_size', '100');
    url.searchParams.set('summary_mode', 'include');
    
    if (cursor) {
      url.searchParams.set('cursor', cursor);
    }

    const response = await fetch(url.toString(), {
      headers: {
        'xi-api-key': apiKey,
        'Content-Type': 'application/json',
      },
    });

    if (!response.ok) {
      throw new Error(`ElevenLabs API error: ${response.status} ${response.statusText}`);
    }

    const data = await response.json();
    allConversations.push(...data.conversations);
    
    hasMore = data.has_more;
    cursor = data.next_cursor;
  }

  return allConversations;
}

async function fetchConversationDetail(apiKey: string, conversationId: string): Promise<ElevenLabsConversationDetail> {
  const response = await fetch(`${ELEVENLABS_API_BASE}/convai/conversations/${conversationId}`, {
    headers: {
      'xi-api-key': apiKey,
      'Content-Type': 'application/json',
    },
  });

  if (!response.ok) {
    throw new Error(`ElevenLabs API error fetching conversation detail: ${response.status} ${response.statusText}`);
  }

  return response.json();
}

function convertToStoredConversation(
  conversation: ElevenLabsConversation,
  detail: ElevenLabsConversationDetail
): StoredConversation {
  // Convert ElevenLabs transcript to our format
  const messages: TranscriptMessage[] = detail.transcript?.map((msg, index) => ({
    id: `imported_${conversation.conversation_id}_${index}`,
    source: msg.source as 'user' | 'ai' | 'system',
    message: msg.message,
    timestamp: msg.timestamp ? new Date(msg.timestamp) : new Date(conversation.start_time_unix_secs * 1000)
  })) || [];

  const startTime = new Date(conversation.start_time_unix_secs * 1000);
  const endTime = new Date(startTime.getTime() + (conversation.call_duration_secs * 1000));
  const duration = conversation.call_duration_secs * 1000; // Convert to milliseconds

  // Generate title from ElevenLabs data or first message
  let title = conversation.call_summary_title || conversation.transcript_summary;
  if (!title || title.length === 0) {
    const firstUserMessage = messages.find(m => m.source === 'user');
    title = firstUserMessage?.message.substring(0, 30) + '...' || `Conversation ${startTime.toLocaleDateString()}`;
  }
  
  // Ensure title isn't too long
  if (title.length > 50) {
    title = title.substring(0, 47) + '...';
  }

  return {
    id: `imported_${conversation.conversation_id}`,
    title,
    messages,
    startTime,
    endTime,
    duration
  };
}

/**
 * DEV UTILITY: Quick function to run the sync
 * 
 * HOW TO USE:
 * 1. Set ELEVENLABS_API_KEY environment variable (or add to .env file)
 * 2. Open React Native debugger console  
 * 3. Import this function
 * 4. Call: await runElevenLabsSync()
 * 5. Wait for completion
 * 6. Check your conversation history in the app!
 */
export async function runElevenLabsSync() {
  // Try to get API key from environment
  let apiKey = process.env.ELEVENLABS_API_KEY;
  
  if (!apiKey) {
    console.error('”‘ ELEVENLABS_API_KEY environment variable not found!');
    console.log('Options:');
    console.log('1. Set ELEVENLABS_API_KEY environment variable');
    console.log('2. Add ELEVENLABS_API_KEY=your-key to .env file');
    console.log('3. Get your API key from: https://elevenlabs.io/app/profile');
    return;
  }

  try {
    await syncElevenLabsHistory(apiKey);
    console.log('🎉 Sync completed! Check your conversation history in the app!');
  } catch (error) {
    console.error('’ Sync failed:', error);
  }
}