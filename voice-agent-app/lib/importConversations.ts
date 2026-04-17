import { ConversationStorage, StoredConversation, TranscriptMessage } from './storage';

/**
 * Import conversations from the Python sync script output
 * 
 * Usage:
 * 1. Run the Python sync script: python sync_elevenlabs.py
 * 2. This creates elevenlabs_conversations.json
 * 3. Call this function to import into the app
 * 
 * You can call this from the React Native debugger console:
 * import('./lib/importConversations').then(({ importSyncedConversations }) => importSyncedConversations())
 */
export async function importSyncedConversations(): Promise<void> {
  try {
    // In React Native, we can't directly read files from the project directory
    // So we'll need to manually paste the JSON data or serve it via Metro
    
    console.log('“ Starting conversation import...');
    
    // For now, we'll need to manually paste the data
    // In production, you could serve this via Metro's asset system
    const response = await fetch('http://localhost:8081/elevenlabs_conversations.json');
    
    if (!response.ok) {
      throw new Error(`Failed to fetch conversations: ${response.status}`);
    }
    
    const conversations = await response.json();
    
    console.log(`“ Importing ${conversations.length} conversations...`);
    
    let imported = 0;
    let errors = 0;
    let skipped = 0;
    
    for (const conversation of conversations) {
      try {
        // Convert timestamps back to Date objects
        const messages: TranscriptMessage[] = conversation.messages.map((msg: any) => ({
          ...msg,
          timestamp: new Date(msg.timestamp)
        }));
        
        const startTime = new Date(conversation.startTime);
        const endTime = new Date(conversation.endTime);
        
        // Check for duplicates
        const existingConversations = await ConversationStorage.getConversations();
        const isDuplicate = existingConversations.some(existing => 
          existing.messages.length === messages.length &&
          Math.abs(existing.startTime.getTime() - startTime.getTime()) < 1000 // Within 1 second
        );
        
        if (isDuplicate) {
          console.log(`⚠️  Skipping duplicate: ${conversation.title}`);
          skipped++;
          continue;
        }
        
        // Save to storage using the existing save method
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
    
    return;
    
  } catch (error) {
    console.error('’ Import failed:', error);
    
    // Fallback: manual data paste method
    console.log('\n” Fallback method:');
    console.log('1. Copy the contents of elevenlabs_conversations.json');
    console.log('2. Call: await importConversationsFromData(pastedData)');
    
    throw error;
  }
}

/**
 * Import conversations from manually pasted JSON data
 * 
 * Usage:
 * 1. Copy the content from elevenlabs_conversations.json
 * 2. Call: await importConversationsFromData(jsonData)
 */
export async function importConversationsFromData(conversationsData: any[]): Promise<void> {
  console.log('“ Starting manual conversation import...');
  console.log(`“ Importing ${conversationsData.length} conversations...`);
  
  let imported = 0;
  let errors = 0;
  let skipped = 0;
  
  for (const conversation of conversationsData) {
    try {
      // Convert timestamps back to Date objects
      const messages: TranscriptMessage[] = conversation.messages.map((msg: any) => ({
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
  
  console.log('\n🎉 Manual import completed!');
  console.log(`✅ Imported: ${imported} conversations`);
  console.log(`⚠️  Skipped: ${skipped} duplicates`);
  console.log(`❌ Errors: ${errors} conversations`);
  console.log(`“ Total conversations in app: ${total}`);
}