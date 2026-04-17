import { StyleSheet, View, Text, Pressable, SafeAreaView, Alert } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useConversation } from '@elevenlabs/react-native';
import { useEffect, useState } from 'react';
import { ConversationStorage, formatConversationContext } from '../lib/storage';
import { importAllConversations } from '../lib/importAllConversations';

const AGENT_ID = 'agent_9601kg9p8myyfm6bc0n2q4xmwvfh';

export default function HomeScreen() {
  const router = useRouter();
  const { resumeConversationId } = useLocalSearchParams<{ resumeConversationId?: string }>();
  const conversation = useConversation();
  const [resumeContext, setResumeContext] = useState<any>(null);
  const [isLoadingContext, setIsLoadingContext] = useState(false);

  // Load resume context when resumeConversationId is present
  useEffect(() => {
    if (resumeConversationId) {
      loadResumeContext();
    }
  }, [resumeConversationId]);

  const loadResumeContext = async () => {
    if (!resumeConversationId) return;
    
    setIsLoadingContext(true);
    try {
      const storedConversation = await ConversationStorage.getConversationById(resumeConversationId);
      if (storedConversation) {
        const context = formatConversationContext(storedConversation);
        setResumeContext({
          conversation: storedConversation,
          context
        });
      }
    } catch (error) {
      console.error('Failed to load resume context:', error);
      Alert.alert('Error', 'Failed to load conversation context');
    } finally {
      setIsLoadingContext(false);
    }
  };

  const runImport = async () => {
    try {
      console.log('” Starting conversation import...');
      await importAllConversations();
      Alert.alert('Import Complete!', 'Check your conversation history to see all imported conversations.');
    } catch (error) {
      console.error('Import error:', error);
      Alert.alert('Import Error', 'Check the console for details.');
    }
  };

  const startCall = async () => {
    try {
      let config: any = { agentId: AGENT_ID };

      // If we have resume context, inject it (simple approach - send as user message after connect)
      if (resumeContext) {
        // Don't override anything - let the call connect normally
        // We'll send the context as a user message after connection
        
        if (__DEV__) {
          console.log('Will resume conversation after connection:', {
            conversationTitle: resumeContext.conversation.title,
            resumeDate: resumeContext.context.resumeSessionDate
          });
        }
      }

      await conversation.startSession(config);
      
      // Clear resume context after successful start
      setResumeContext(null);
      
      router.push({
        pathname: '/call',
        params: {
          agentId: AGENT_ID,
          ...(resumeContext ? { resumeContext: JSON.stringify(resumeContext) } : {}),
        },
      });
    } catch (error) {
      console.error('Failed to start call:', error);
      Alert.alert('Error', 'Failed to start call. Please try again.');
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.content}>
        <View style={styles.header}>
          <Text style={styles.title}>Claude</Text>
          <Text style={styles.subtitle}>Voice Companion</Text>
        </View>

        <View style={styles.centerContent}>
          {resumeContext && (
            <View style={styles.resumeContext}>
              <Text style={styles.resumeTitle}>Resuming conversation:</Text>
              <Text style={styles.resumeSubtitle}>{resumeContext.conversation.title}</Text>
              <Text style={styles.resumeDate}>
                {resumeContext.conversation.startTime.toLocaleDateString()} • 
                {resumeContext.conversation.messages.length} messages
              </Text>
            </View>
          )}

          <Pressable 
            style={({ pressed }) => [
              styles.callButton,
              pressed && styles.callButtonPressed,
              resumeContext && styles.callButtonResume,
            ]}
            onPress={startCall}
            disabled={isLoadingContext}
          >
            <Text style={styles.callButtonIcon}>
              {isLoadingContext ? '⏳' : resumeContext ? '”' : '“'}
            </Text>
            <Text style={styles.callButtonText}>
              {isLoadingContext ? 'Loading...' : resumeContext ? 'Continue Call' : 'Start Call'}
            </Text>
          </Pressable>
          
          <Text style={styles.hint}>
            {resumeContext 
              ? 'Claude will continue exactly where your previous conversation left off'
              : 'Tap to start a voice conversation with Claude'
            }
          </Text>

          {!resumeContext && (
            <Pressable 
              style={({ pressed }) => [
                styles.historyButton,
                pressed && styles.historyButtonPressed,
              ]}
              onPress={() => router.push('/history')}
            >
              <Text style={styles.historyButtonIcon}>“</Text>
              <Text style={styles.historyButtonText}>View History</Text>
            </Pressable>
          )}

          {resumeContext && (
            <Pressable 
              style={({ pressed }) => [
                styles.cancelButton,
                pressed && styles.cancelButtonPressed,
              ]}
              onPress={() => {
                setResumeContext(null);
                router.replace('/');
              }}
            >
              <Text style={styles.cancelButtonText}>Start New Conversation</Text>
            </Pressable>
          )}
        </View>

        <View style={styles.footer}>
          <Text style={styles.footerText}>Powered by ElevenLabs</Text>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#1a1a2e',
  },
  content: {
    flex: 1,
    paddingHorizontal: 24,
    paddingVertical: 40,
  },
  header: {
    alignItems: 'center',
    marginTop: 40,
  },
  title: {
    fontSize: 48,
    fontWeight: '700',
    color: '#ffffff',
    letterSpacing: -1,
  },
  subtitle: {
    fontSize: 20,
    color: '#a855f7',
    marginTop: 4,
    fontWeight: '500',
  },
  centerContent: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  callButton: {
    width: 180,
    height: 180,
    borderRadius: 90,
    backgroundColor: '#a855f7',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#a855f7',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.4,
    shadowRadius: 20,
    elevation: 10,
  },
  callButtonPressed: {
    transform: [{ scale: 0.95 }],
    shadowOpacity: 0.2,
  },
  callButtonIcon: {
    fontSize: 48,
    marginBottom: 8,
  },
  callButtonText: {
    fontSize: 18,
    fontWeight: '600',
    color: '#ffffff',
  },
  hint: {
    fontSize: 14,
    color: '#6b7280',
    marginTop: 32,
    marginBottom: 40,
    textAlign: 'center',
  },
  historyButton: {
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 24,
    backgroundColor: 'rgba(168, 85, 247, 0.15)',
    borderWidth: 1.5,
    borderColor: 'rgba(168, 85, 247, 0.3)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  historyButtonPressed: {
    transform: [{ scale: 0.98 }],
    backgroundColor: 'rgba(168, 85, 247, 0.25)',
  },
  historyButtonIcon: {
    fontSize: 16,
    marginRight: 8,
  },
  historyButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#a855f7',
  },
  resumeContext: {
    backgroundColor: 'rgba(168, 85, 247, 0.15)',
    borderRadius: 16,
    padding: 16,
    marginBottom: 32,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(168, 85, 247, 0.3)',
  },
  resumeTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#a855f7',
    marginBottom: 4,
  },
  resumeSubtitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#ffffff',
    textAlign: 'center',
    marginBottom: 4,
  },
  resumeDate: {
    fontSize: 12,
    color: '#888',
  },
  callButtonResume: {
    backgroundColor: '#10b981', // Green for resume
    shadowColor: '#10b981',
  },
  cancelButton: {
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 24,
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    borderWidth: 1.5,
    borderColor: 'rgba(239, 68, 68, 0.3)',
    marginTop: 16,
  },
  cancelButtonPressed: {
    transform: [{ scale: 0.98 }],
    backgroundColor: 'rgba(239, 68, 68, 0.25)',
  },
  cancelButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#ef4444',
    textAlign: 'center',
  },
  importButton: {
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 24,
    backgroundColor: 'rgba(34, 197, 94, 0.15)',
    borderWidth: 1.5,
    borderColor: 'rgba(34, 197, 94, 0.3)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
  importButtonPressed: {
    transform: [{ scale: 0.98 }],
    backgroundColor: 'rgba(34, 197, 94, 0.25)',
  },
  importButtonIcon: {
    fontSize: 16,
    marginRight: 8,
  },
  importButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#22c55e',
  },
  footer: {
    alignItems: 'center',
    paddingBottom: 20,
  },
  footerText: {
    fontSize: 12,
    color: '#4b5563',
  },
});
