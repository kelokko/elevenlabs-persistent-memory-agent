import React, { useState } from 'react';
import {
  View,
  TextInput,
  Pressable,
  Text,
  StyleSheet,
  Image,
  ActivityIndicator,
  Alert,
  NativeModules,
} from 'react-native';

const getImagePicker = () => {
  try {
    return require('expo-image-picker') as typeof import('expo-image-picker');
  } catch {
    return null;
  }
};

interface ChatInputProps {
  onSend: (text: string, imageUri?: string) => void;
  placeholder?: string;
  disabled?: boolean;
  showPhotoButton?: boolean;
}

export function ChatInput({
  onSend,
  placeholder = 'Type a message...',
  disabled = false,
  showPhotoButton = false,
}: ChatInputProps) {
  const [text, setText] = useState('');
  const [imageUri, setImageUri] = useState<string | null>(null);

  const handleSend = () => {
    const trimmed = text.trim();
    if (!trimmed && !imageUri) return;

    onSend(trimmed, imageUri ?? undefined);
    setText('');
    setImageUri(null);
  };

  const pickImage = async () => {
    try {
      const ImagePicker = getImagePicker();
      if (!ImagePicker) {
        Alert.alert('Photo picker unavailable', 'Please rebuild the app to enable photo picking.');
        return;
      }

      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.8,
        allowsEditing: true, // This forces conversion to JPEG
        aspect: [4, 3],
        exif: false,
        base64: false,
        allowsMultipleSelection: false,
      });

      if (!result.canceled && result.assets[0]) {
        setImageUri(result.assets[0].uri);
      }
    } catch (error) {
      console.error('Error picking image:', error);
      Alert.alert('Error', 'Failed to open photo picker. Please try again.');
    }
  };

  const hasContent = text.trim().length > 0 || imageUri !== null;

  return (
    <View style={styles.wrapper}>
      {imageUri && (
        <View style={styles.previewRow}>
          <Image source={{ uri: imageUri }} style={styles.previewImage} />
          <Pressable style={styles.previewRemove} onPress={() => setImageUri(null)}>
            <Text style={styles.previewRemoveText}>✕</Text>
          </Pressable>
        </View>
      )}
      <View style={styles.container}>
        {showPhotoButton && (
          <Pressable
            style={({ pressed }) => [styles.photoButton, pressed && styles.photoButtonPressed]}
            onPress={pickImage}
            disabled={disabled}
          >
            <Text style={[styles.photoIcon, disabled && styles.disabledIcon]}>“</Text>
          </Pressable>
        )}
        <TextInput
          style={styles.input}
          value={text}
          onChangeText={setText}
          placeholder={placeholder}
          placeholderTextColor="#6b7280"
          multiline
          maxLength={4000}
          editable={!disabled}
          returnKeyType="default"
          blurOnSubmit={false}
        />
        {disabled ? (
          <View style={styles.sendButton}>
            <ActivityIndicator size="small" color="#a855f7" />
          </View>
        ) : (
          <Pressable
            style={({ pressed }) => [
              styles.sendButton,
              hasContent && styles.sendButtonActive,
              pressed && hasContent && styles.sendButtonPressed,
            ]}
            onPress={handleSend}
            disabled={!hasContent}
          >
            <Text style={[styles.sendIcon, hasContent && styles.sendIconActive]}>↑</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    borderTopWidth: 1,
    borderTopColor: '#2d2d4a',
    backgroundColor: '#1a1a2e',
  },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 10,
    gap: 8,
  },
  previewImage: {
    width: 60,
    height: 60,
    borderRadius: 8,
  },
  previewRemove: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(239, 68, 68, 0.3)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  previewRemoveText: {
    color: '#ef4444',
    fontSize: 12,
    fontWeight: '700',
  },
  container: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
  },
  photoButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 2,
  },
  photoButtonPressed: {
    backgroundColor: 'rgba(168, 85, 247, 0.15)',
  },
  photoIcon: {
    fontSize: 20,
  },
  disabledIcon: {
    opacity: 0.4,
  },
  input: {
    flex: 1,
    backgroundColor: '#2d2d4a',
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 16,
    color: '#fff',
    maxHeight: 100,
    minHeight: 40,
  },
  sendButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#2d2d4a',
    marginBottom: 2,
  },
  sendButtonActive: {
    backgroundColor: '#a855f7',
  },
  sendButtonPressed: {
    backgroundColor: '#9333ea',
  },
  sendIcon: {
    fontSize: 18,
    fontWeight: '700',
    color: '#6b7280',
  },
  sendIconActive: {
    color: '#fff',
  },
});
