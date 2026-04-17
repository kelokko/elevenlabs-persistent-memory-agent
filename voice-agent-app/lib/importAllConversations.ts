import { ConversationStorage } from './storage';
import conversationsData from '../assets/elevenlabs_conversations.json';

// Import conversations data from the JSON file
const CONVERSATIONS_DATA = conversationsData;

/**
 * One-time import function - run this once to load all your ElevenLabs history
 * 
 * The JSON data is automatically imported from assets/elevenlabs_conversations.json
 * Just call this function and all 50 conversations will be imported!
 */
export async function importAllConversations(): Promise<void> {
  if (!CONVERSATIONS_DATA || !Array.isArray(CONVERSATIONS_DATA)) {
    console.error('❌ No conversation data found in assets/elevenlabs_conversations.json');
    return;
  }

  console.log('“ Starting one-time conversation import...');
  console.log(`“ Importing ${CONVERSATIONS_DATA.length} conversations...`);
  
  let imported = 0;
  let errors = 0;
  let skipped = 0;
  
  for (const conversation of CONVERSATIONS_DATA) {
    try {
      // Convert timestamps back to Date objects
      const messages = conversation.messages.map((msg: any) => ({
        ...msg,
        timestamp: new Date(msg.timestamp)
      }));
      
      const startTime = new Date(conversation.startTime);
      const endTime = new Date(conversation.endTime);
      
      // Check for duplicates
      const existingConversations = await ConversationStorage.getConversations();
      const isDuplicate = existingConversations.some(existing => 
        existing.messages.length === messages.length &&
        Math.abs(existing.startTime.getTime() - startTime.getTime()) < 1000
      );
      
      if (isDuplicate) {
        console.log(`⚠️  Skipping duplicate: ${conversation.title}`);
        skipped++;
        continue;
      }
      
      // Save to storage
      await ConversationStorage.saveConversation(messages, startTime, endTime);
      
      console.log(`✅ Imported: ${conversation.title}`);
      imported++;
      
    } catch (error) {
      console.error(`❌ Error importing conversation "${conversation.title}":`, error);
      errors++;
    }
  }
  
  const total = await ConversationStorage.getConversationCount();
  
  console.log('\n🎉 Import completed!');
  console.log(`✅ Imported: ${imported} conversations`);
  console.log(`⚠️  Skipped: ${skipped} duplicates`);
  console.log(`❌ Errors: ${errors} conversations`);
  console.log(`“ Total conversations in app: ${total}`);
  console.log('\n🎊 Check your conversation history in the app!');
}