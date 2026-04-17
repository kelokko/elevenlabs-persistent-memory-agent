import AsyncStorage from '@react-native-async-storage/async-storage';

export interface TranscriptMessage {
  id: string;
  source: 'user' | 'ai' | 'system';
  message: string;
  timestamp: Date;
  imageUri?: string;
}

export interface StoredConversation {
  id: string;
  title: string;
  messages: TranscriptMessage[];
  startTime: Date;
  endTime: Date;
  duration: number;
}

const STORAGE_KEY = 'voice_conversations';
const MAX_CONVERSATIONS = 50; // Keep last 50 conversations

export class ConversationStorage {
  // Save a new conversation
  static async saveConversation(
    messages: TranscriptMessage[],
    startTime: Date,
    endTime: Date
  ): Promise<string> {
    if (messages.length === 0) {
      throw new Error('Cannot save empty conversation');
    }

    const id = `conversation_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    const title = generateTitle(messages);
    const duration = endTime.getTime() - startTime.getTime();

    const conversation: StoredConversation = {
      id,
      title,
      messages: messages.map(msg => ({
        ...msg,
        timestamp: new Date(msg.timestamp) // Ensure Date objects
      })),
      startTime: new Date(startTime),
      endTime: new Date(endTime),
      duration
    };

    try {
      const existingConversations = await this.getConversations();
      const updatedConversations = [conversation, ...existingConversations];
      
      // Keep only the most recent conversations
      const trimmedConversations = updatedConversations.slice(0, MAX_CONVERSATIONS);
      
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(trimmedConversations));
      return id;
    } catch (error) {
      console.error('Error saving conversation:', error);
      throw error;
    }
  }

  // Get all conversations, sorted by most recent first
  static async getConversations(): Promise<StoredConversation[]> {
    try {
      const data = await AsyncStorage.getItem(STORAGE_KEY);
      if (!data) return [];

      const conversations = JSON.parse(data);
      
      // Ensure dates are properly converted back to Date objects
      return conversations.map((conv: any) => ({
        ...conv,
        startTime: new Date(conv.startTime),
        endTime: new Date(conv.endTime),
        messages: conv.messages.map((msg: any) => ({
          ...msg,
          timestamp: new Date(msg.timestamp)
        }))
      }));
    } catch (error) {
      console.error('Error loading conversations:', error);
      return [];
    }
  }

  // Get a specific conversation by ID
  static async getConversationById(id: string): Promise<StoredConversation | null> {
    try {
      const conversations = await this.getConversations();
      return conversations.find(conv => conv.id === id) || null;
    } catch (error) {
      console.error('Error getting conversation:', error);
      return null;
    }
  }

  // Delete a conversation
  static async deleteConversation(id: string): Promise<boolean> {
    try {
      const conversations = await this.getConversations();
      const filteredConversations = conversations.filter(conv => conv.id !== id);
      
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(filteredConversations));
      return true;
    } catch (error) {
      console.error('Error deleting conversation:', error);
      return false;
    }
  }

  // Clear all conversations (useful for testing/reset)
  static async clearAll(): Promise<void> {
    try {
      await AsyncStorage.removeItem(STORAGE_KEY);
    } catch (error) {
      console.error('Error clearing conversations:', error);
      throw error;
    }
  }

  // Get conversation count
  static async getConversationCount(): Promise<number> {
    try {
      const conversations = await this.getConversations();
      return conversations.length;
    } catch (error) {
      console.error('Error getting conversation count:', error);
      return 0;
    }
  }

  static async appendMessages(id: string, newMessages: TranscriptMessage[]): Promise<void> {
    try {
      const conversations = await this.getConversations();
      const index = conversations.findIndex((c) => c.id === id);
      if (index === -1) return;

      conversations[index].messages.push(...newMessages);
      conversations[index].endTime = new Date();
      conversations[index].duration = Math.floor(
        (conversations[index].endTime.getTime() - conversations[index].startTime.getTime()) / 1000
      );

      await AsyncStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(conversations)
      );
    } catch (error) {
      console.error('Error appending messages:', error);
    }
  }
}

// Generate a conversation title from the first few messages
function generateTitle(messages: TranscriptMessage[]): string {
  // Find the first meaningful user message (skip system messages)
  const firstUserMessage = messages.find(msg => 
    msg.source === 'user' && msg.message.trim().length > 0
  );

  if (firstUserMessage) {
    // Take first 30 characters and add ellipsis if longer
    const title = firstUserMessage.message.trim();
    return title.length > 30 ? `${title.substring(0, 30)}...` : title;
  }

  // Fallback to first AI message if no user message found
  const firstAIMessage = messages.find(msg => 
    msg.source === 'ai' && msg.message.trim().length > 0
  );

  if (firstAIMessage) {
    const title = firstAIMessage.message.trim();
    return title.length > 30 ? `${title.substring(0, 30)}...` : title;
  }

  // Final fallback
  return `Conversation ${new Date().toLocaleDateString()}`;
}

// Format duration for display
export function formatDuration(milliseconds: number): string {
  const seconds = Math.floor(milliseconds / 1000);
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;

  if (minutes === 0) {
    return `${remainingSeconds}s`;
  } else if (minutes < 60) {
    return `${minutes}m ${remainingSeconds}s`;
  } else {
    const hours = Math.floor(minutes / 60);
    const remainingMinutes = minutes % 60;
    return `${hours}h ${remainingMinutes}m`;
  }
}

// Format date for conversation list display
export function formatConversationDate(date: Date): string {
  const now = new Date();
  const diff = now.getTime() - date.getTime();
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));

  if (days === 0) {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } else if (days === 1) {
    return 'Yesterday';
  } else if (days < 7) {
    return date.toLocaleDateString([], { weekday: 'short' });
  } else {
    return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
  }
}

// Format conversation context for resuming calls
export function formatConversationContext(conversation: StoredConversation) {
  // Create a summary of the conversation
  const messageCount = conversation.messages.length;
  const userMessageCount = conversation.messages.filter(m => m.source === 'user').length;
  const duration = formatDuration(conversation.duration);
  const date = conversation.startTime.toLocaleDateString();

  // Get the last 4-6 exchanges (user + AI pairs) for context
  const contextMessages = conversation.messages.slice(-8).filter(m => 
    m.source === 'user' || m.source === 'ai'
  );

  // Create VERY explicit continuation context that overrides get_memory
  let immediateContext = `IMMEDIATE CONVERSATION CONTINUATION - DO NOT CALL get_memory():

The user is resuming a conversation that was interrupted on ${date}. This is NOT a new conversation. You should continue exactly where we left off without calling any memory tools.

Here is exactly where our conversation was when it got interrupted:\n\n`;
  
  if (contextMessages.length > 0) {
    contextMessages.forEach(msg => {
      const speaker = msg.source === 'user' ? 'User' : 'Assistant';
      immediateContext += `${speaker}: ${msg.message}\n\n`;
    });
    immediateContext += `Continue this conversation naturally as if the interruption never happened. Do not summarize, do not call get_memory, do not ask "where were we" - just continue the flow from where we left off.`;
  }

  return {
    // Make it very clear this is immediate continuation, not general memory
    immediateResumeContext: immediateContext,
    resumeSessionDate: date,
    resumeSessionDuration: duration,
    resumeMessageCount: messageCount.toString(),
    isImmediateResume: true,
    skipMemoryTools: true  // New flag to indicate we should skip get_memory
  };
}