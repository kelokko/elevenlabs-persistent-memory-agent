import { StyleSheet, View, Text, SafeAreaView, BackHandler, Pressable } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef } from 'react';
import { useVoiceCall } from '../hooks/useVoiceCall';
import { TranscriptView } from '../components/TranscriptView';
import { ControlBar } from '../components/ControlBar';
import { StatusIndicator } from '../components/StatusIndicator';

export default function CallScreen() {
  const router = useRouter();
  const { resumeContext, agentId } = useLocalSearchParams<{
    resumeContext?: string;
    agentId: string;
  }>();
  const endingRef = useRef(false);

  const parsedResumeContext = resumeContext ? JSON.parse(resumeContext) : null;
  const {
    messages,
    status,
    uiPhase,
    canInterrupt,
    isMuted,
    isReconnecting,
    reconnectAttempt,
    toggleMute,
    interrupt,
    endCall,
    cancelReconnect,
  } = useVoiceCall({
    resumeContext: parsedResumeContext,
    agentId: agentId || '',
  });

  const handleEndCall = async () => {
    if (endingRef.current) return;
    endingRef.current = true;
    await endCall();
    router.replace('/');
  };

  const handleCancelReconnect = async () => {
    if (endingRef.current) return;
    endingRef.current = true;
    await cancelReconnect();
    router.replace('/');
  };

  useEffect(() => {
    const backHandler = BackHandler.addEventListener('hardwareBackPress', () => {
      if (isReconnecting) {
        handleCancelReconnect();
      } else {
        handleEndCall();
      }
      return true;
    });

    return () => backHandler.remove();
  }, [isReconnecting]);

  // Only navigate away on disconnect if NOT reconnecting and user didn't end
  useEffect(() => {
    if (status === 'disconnected' && !endingRef.current && !isReconnecting) {
      handleEndCall();
    }
  }, [status, isReconnecting]);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.content}>
        <StatusIndicator status={status} phase={uiPhase} reconnectAttempt={reconnectAttempt} />

        <View style={styles.transcriptContainer}>
          <TranscriptView messages={messages} />
        </View>

        {isReconnecting ? (
          <View style={styles.reconnectBar}>
            <View style={styles.reconnectInfo}>
              <Text style={styles.reconnectPulse}>—</Text>
              <Text style={styles.reconnectText}>
                Reconnecting{reconnectAttempt > 1 ? ` (${reconnectAttempt}/5)` : ''}...
              </Text>
            </View>
            <Pressable
              style={({ pressed }) => [
                styles.reconnectEndButton,
                pressed && styles.reconnectEndButtonPressed,
              ]}
              onPress={handleCancelReconnect}
            >
              <Text style={styles.reconnectEndText}>End Call</Text>
            </Pressable>
          </View>
        ) : (
          <ControlBar
            isMuted={isMuted}
            canInterrupt={canInterrupt}
            onMuteToggle={toggleMute}
            onInterrupt={interrupt}
            onEndCall={handleEndCall}
          />
        )}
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
  },
  transcriptContainer: {
    flex: 1,
    backgroundColor: '#16162a',
  },
  reconnectBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    paddingVertical: 16,
    backgroundColor: '#2a1a1a',
    borderTopWidth: 1,
    borderTopColor: 'rgba(239, 68, 68, 0.3)',
  },
  reconnectInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  reconnectPulse: {
    color: '#f59e0b',
    fontSize: 16,
  },
  reconnectText: {
    color: '#f59e0b',
    fontSize: 15,
    fontWeight: '600',
  },
  reconnectEndButton: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 20,
    backgroundColor: 'rgba(239, 68, 68, 0.2)',
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.4)',
  },
  reconnectEndButtonPressed: {
    backgroundColor: 'rgba(239, 68, 68, 0.4)',
  },
  reconnectEndText: {
    color: '#ef4444',
    fontSize: 14,
    fontWeight: '600',
  },
});
