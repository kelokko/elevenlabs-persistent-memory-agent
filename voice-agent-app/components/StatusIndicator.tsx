import { StyleSheet, View, Text } from 'react-native';
import type { ConversationStatus } from '@elevenlabs/react-native';
import type { CallUiPhase } from '../hooks/useVoiceCall';

interface StatusIndicatorProps {
  status: ConversationStatus;
  phase: CallUiPhase;
  reconnectAttempt?: number;
}

/** In-call phases that should win over generic "Connecting..." when room status lags. */
function phaseIsLiveConversation(p: CallUiPhase): boolean {
  return p === 'agent_speaking' || p === 'listening';
}

export function StatusIndicator({ status, phase, reconnectAttempt = 0 }: StatusIndicatorProps) {
  const getStatusInfo = () => {
    if (phase === 'reconnecting') {
      return {
        color: '#f59e0b',
        label: reconnectAttempt > 1
          ? `Reconnecting (${reconnectAttempt}/5)...`
          : 'Reconnecting...',
      };
    }

    if (status === 'disconnected') {
      return { color: '#ef4444', label: 'Disconnected' };
    }

    const connectingOrDisconnecting =
      status === 'connecting' || status === 'disconnecting';

    // Room may still report "connecting" while onModeChange already says speaking/listening — trust phase.
    if (connectingOrDisconnecting && phaseIsLiveConversation(phase)) {
      return labelForPhase(phase);
    }

    if (connectingOrDisconnecting) {
      return { color: '#f59e0b', label: 'Connecting...' };
    }

    if (status === 'connected') {
      return labelForPhase(phase);
    }

    return { color: '#ef4444', label: 'Disconnected' };
  };

  const { color, label } = getStatusInfo();

  return (
    <View style={styles.container}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={[styles.label, { color }]}>{label}</Text>
    </View>
  );
}

function labelForPhase(phase: CallUiPhase): { color: string; label: string } {
  switch (phase) {
    case 'agent_speaking':
      return { color: '#a855f7', label: 'Claude is speaking' };
    case 'listening':
      return { color: '#22c55e', label: 'Listening' };
    case 'connecting':
      return { color: '#f59e0b', label: 'Connecting...' };
    case 'reconnecting':
      return { color: '#f59e0b', label: 'Reconnecting...' };
    case 'disconnected':
      return { color: '#ef4444', label: 'Disconnected' };
  }
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    gap: 8,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  label: {
    fontSize: 14,
    fontWeight: '500',
  },
});
