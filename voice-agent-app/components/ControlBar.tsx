import { StyleSheet, View, Pressable, Text } from 'react-native';

interface ControlBarProps {
  isMuted: boolean;
  /** When true, agent is speaking (SDK) — show enabled interrupt affordance. */
  canInterrupt: boolean;
  onMuteToggle: () => void;
  onInterrupt: () => void;
  onEndCall: () => void;
}

export function ControlBar({ 
  isMuted, 
  canInterrupt, 
  onMuteToggle, 
  onInterrupt, 
  onEndCall 
}: ControlBarProps) {
  return (
    <View style={styles.container}>
      <View style={styles.topRow}>
        <Pressable
          style={({ pressed }) => [
            styles.button,
            styles.muteButton,
            isMuted && styles.muteButtonActive,
            pressed && styles.buttonPressed,
          ]}
          onPress={onMuteToggle}
        >
          <Text style={styles.buttonIcon}>{isMuted ? '”' : '🎤'}</Text>
          <Text style={styles.buttonLabel}>{isMuted ? 'Unmute' : 'Mute'}</Text>
        </Pressable>

        <Pressable
          style={({ pressed }) => [
            styles.button,
            styles.interruptButton,
            !canInterrupt && styles.buttonDisabled,
            pressed && canInterrupt && styles.buttonPressed,
          ]}
          onPress={onInterrupt}
          disabled={!canInterrupt}
        >
          <Text style={styles.buttonIcon}>✋</Text>
          <Text style={[
            styles.buttonLabel,
            !canInterrupt && styles.buttonLabelDisabled,
          ]}>Interrupt</Text>
        </Pressable>
      </View>

      <Pressable
        style={({ pressed }) => [
          styles.endCallButton,
          pressed && styles.endCallButtonPressed,
        ]}
        onPress={onEndCall}
      >
        <Text style={styles.endCallIcon}>“</Text>
        <Text style={styles.endCallLabel}>End Call</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 20,
    paddingBottom: 40,
    backgroundColor: '#1a1a2e',
    borderTopWidth: 1,
    borderTopColor: '#2d2d4a',
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 20,
    marginBottom: 20,
  },
  button: {
    width: 100,
    height: 80,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#2d2d4a',
  },
  buttonPressed: {
    transform: [{ scale: 0.95 }],
    opacity: 0.8,
  },
  buttonDisabled: {
    opacity: 0.4,
  },
  muteButton: {
    backgroundColor: '#2d2d4a',
  },
  muteButtonActive: {
    backgroundColor: '#ef4444',
  },
  interruptButton: {
    backgroundColor: '#f59e0b',
  },
  buttonIcon: {
    fontSize: 28,
    marginBottom: 4,
  },
  buttonLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#ffffff',
  },
  buttonLabelDisabled: {
    color: '#6b7280',
  },
  endCallButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#dc2626',
    paddingVertical: 16,
    borderRadius: 16,
    gap: 8,
  },
  endCallButtonPressed: {
    transform: [{ scale: 0.98 }],
    opacity: 0.9,
  },
  endCallIcon: {
    fontSize: 24,
  },
  endCallLabel: {
    fontSize: 18,
    fontWeight: '600',
    color: '#ffffff',
  },
});
