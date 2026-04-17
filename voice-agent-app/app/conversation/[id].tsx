import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  Alert,
  Share,
  ActionSheetIOS,
  Platform,
  Image,
  ActivityIndicator,
  Keyboard,
  Animated,
} from 'react-native';
import { useLocalSearchParams, router } from 'expo-router';
import * as Clipboard from 'expo-clipboard';

import * as FileSystem from 'expo-file-system/legacy';

import { ConversationStorage, formatDuration, StoredConversation, TranscriptMessage } from '../../lib/storage';
import { sendChatMessage, AVAILABLE_MODELS, type ModelId } from '../../lib/bedrockChat';
import { useColorScheme } from '../../components/useColorScheme';
import { ChatInput } from '../../components/ChatInput';

export default function ConversationDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [conversation, setConversation] = useState<StoredConversation | null>(null);
  const [messages, setMessages] = useState<TranscriptMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [selectedModel, setSelectedModel] = useState<ModelId>(AVAILABLE_MODELS[0].id);
  const colorScheme = useColorScheme();
  const flatListRef = useRef<FlatList>(null);
  const keyboardHeight = useRef(new Animated.Value(0)).current;
  const msgIdRef = useRef(0);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const showSub = Keyboard.addListener(showEvent, (e) => {
      Animated.timing(keyboardHeight, {
        toValue: e.endCoordinates.height,
        duration: e.duration || 250,
        useNativeDriver: false,
      }).start();
    });
    const hideSub = Keyboard.addListener(hideEvent, (e) => {
      Animated.timing(keyboardHeight, {
        toValue: 0,
        duration: (e && e.duration) || 250,
        useNativeDriver: false,
      }).start();
    });
    return () => { showSub.remove(); hideSub.remove(); };
  }, []);

  useEffect(() => {
    if (!id) { router.back(); return; }
    loadConversation();
  }, [id]);

  const loadConversation = async () => {
    try {
      const conv = await ConversationStorage.getConversationById(id!);
      if (!conv) {
        Alert.alert('Error', 'Conversation not found', [{ text: 'OK', onPress: () => router.back() }]);
        return;
      }
      setConversation(conv);
      setMessages(conv.messages);
    } catch (error) {
      console.error('Failed to load conversation:', error);
      Alert.alert('Error', 'Failed to load conversation', [{ text: 'OK', onPress: () => router.back() }]);
    } finally {
      setLoading(false);
    }
  };

  const handleSend = async (text: string, imageUri?: string) => {
    if (!conversation) return;

    let imageBase64: string | undefined;
    let imageMimeType: string | undefined;

    if (imageUri && FileSystem) {
      try {
        const base64 = await FileSystem.readAsStringAsync(imageUri, {
          encoding: 'base64',
        });
        
        imageBase64 = base64;
        
        // Detect HEIC/HEIF format (not supported by Bedrock)
        if (imageUri.toLowerCase().match(/\.(heic|heif)$/)) {
          console.error('HEIC format detected - not supported by Bedrock');
          Alert.alert(
            'Unsupported Format',
            'HEIC/HEIF images are not supported. Please select a JPEG or PNG image, or convert this photo first.',
            [{ text: 'OK' }]
          );
          return;
        }
        
        imageMimeType = imageUri.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg';
      } catch (err) {
        console.error('Failed to read image:', err);
      }
    }

    const userMsg: TranscriptMessage = {
      id: `text-${Date.now()}-${msgIdRef.current++}`,
      source: 'user',
      message: text || (imageUri ? '(photo)' : ''),
      timestamp: new Date(),
      imageUri,
    };

    const updatedMessages = [...messages, userMsg];
    setMessages(updatedMessages);
    setIsSending(true);

    try {
      const response = await sendChatMessage(messages, text || 'What do you see in this image?', imageBase64, imageMimeType, selectedModel);

      const aiMsg: TranscriptMessage = {
        id: `text-${Date.now()}-${msgIdRef.current++}`,
        source: 'ai',
        message: response,
        timestamp: new Date(),
      };

      setMessages([...updatedMessages, aiMsg]);
      await ConversationStorage.appendMessages(conversation.id, [userMsg, aiMsg]);
    } catch (error: any) {
      console.error('Bedrock chat error:', error);
      const errorMsg: TranscriptMessage = {
        id: `text-${Date.now()}-${msgIdRef.current++}`,
        source: 'system',
        message: `Failed to send: ${error.message || 'Unknown error'}`,
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setIsSending(false);
    }
  };

  const copyMessage = async (message: TranscriptMessage) => {
    try {
      await Clipboard.setStringAsync(message.message);
      Alert.alert('Copied', 'Message copied to clipboard');
    } catch (error) {
      console.error('Failed to copy message:', error);
    }
  };

  const copyFullConversation = async () => {
    if (!conversation) return;
    try {
      let fullText = `Conversation: ${conversation.title}\n`;
      fullText += `Date: ${conversation.startTime.toLocaleDateString()} ${conversation.startTime.toLocaleTimeString()}\n`;
      fullText += `Duration: ${formatDuration(conversation.duration)}\n`;
      fullText += `Messages: ${messages.length}\n\n--- TRANSCRIPT ---\n\n`;
      messages.forEach((message) => {
        const timestamp = message.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const speaker = message.source === 'user' ? 'You' : message.source === 'ai' ? 'Claude' : 'System';
        fullText += `[${timestamp}] ${speaker}: ${message.message}\n\n`;
      });
      await Clipboard.setStringAsync(fullText);
      Alert.alert('Copied', 'Full conversation copied to clipboard');
    } catch (error) {
      console.error('Failed to copy conversation:', error);
    }
  };

  const shareConversation = async () => {
    if (!conversation) return;
    try {
      let shareText = `Conversation with Claude\n`;
      shareText += `${conversation.startTime.toLocaleDateString()} • ${formatDuration(conversation.duration)}\n\n`;
      messages.forEach((message) => {
        const speaker = message.source === 'user' ? 'Me' : message.source === 'ai' ? 'Claude' : 'System';
        shareText += `${speaker}: ${message.message}\n\n`;
      });
      await Share.share({ message: shareText, title: `Conversation: ${conversation.title}` });
    } catch (error) {
      console.error('Failed to share conversation:', error);
    }
  };

  const continueConversation = () => {
    if (!conversation) return;
    router.push({ pathname: '/', params: { resumeConversationId: conversation.id } });
  };

  const deleteConversation = () => {
    Alert.alert('Delete Conversation', 'Are you sure? This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await ConversationStorage.deleteConversation(conversation!.id);
            router.back();
          } catch (error) {
            console.error('Failed to delete conversation:', error);
          }
        },
      },
    ]);
  };

  const showActionSheet = () => {
    const options = ['Continue (Voice)', 'Copy Full Conversation', 'Share Conversation', 'Delete Conversation', 'Cancel'];
    const cancelButtonIndex = 4;
    const destructiveButtonIndex = 3;

    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        { options, cancelButtonIndex, destructiveButtonIndex, title: 'Conversation Actions' },
        (buttonIndex) => {
          if (buttonIndex === 0) continueConversation();
          else if (buttonIndex === 1) copyFullConversation();
          else if (buttonIndex === 2) shareConversation();
          else if (buttonIndex === 3) deleteConversation();
        }
      );
    } else {
      Alert.alert('Conversation Actions', 'Choose an action', [
        { text: 'Continue (Voice)', onPress: continueConversation },
        { text: 'Copy Full Conversation', onPress: copyFullConversation },
        { text: 'Share Conversation', onPress: shareConversation },
        { text: 'Delete Conversation', style: 'destructive', onPress: deleteConversation },
        { text: 'Cancel', style: 'cancel' },
      ]);
    }
  };

  const isDark = colorScheme === 'dark';
  const reversedMessages = [...messages].reverse();

  const renderMessage = useCallback(({ item: message }: { item: TranscriptMessage }) => {
    const isUser = message.source === 'user';
    const isSystem = message.source === 'system';
    const timestamp = message.timestamp.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    return (
      <TouchableOpacity
        style={[
          styles.messageContainer,
          isUser && styles.userMessage,
          isSystem && styles.systemMessage,
          {
            backgroundColor: isUser
              ? (isDark ? '#0d47a1' : '#007AFF')
              : isSystem
                ? (isDark ? '#333' : '#f0f0f0')
                : (isDark ? '#2a2a2a' : '#e9ecef')
          }
        ]}
        onPress={() => copyMessage(message)}
        activeOpacity={0.7}
      >
        <View style={styles.messageHeader}>
          <Text style={[styles.messageSource, { color: isUser ? '#fff' : isSystem ? (isDark ? '#888' : '#666') : (isDark ? '#a855f7' : '#007AFF') }]}>
            {isUser ? 'You' : isSystem ? 'System' : 'Claude'}
          </Text>
          <Text style={[styles.messageTime, { color: isUser ? 'rgba(255,255,255,0.7)' : isSystem ? (isDark ? '#666' : '#999') : (isDark ? '#888' : '#666') }]}>
            {timestamp}
          </Text>
        </View>
        {message.imageUri && (
          <View style={{ width: '100%' }}>
            <Image 
              source={{ uri: message.imageUri }} 
              style={styles.messageImage} 
              resizeMode="cover"
            />
          </View>
        )}
        {message.message && message.message !== '(photo)' && (
          <Text style={[styles.messageText, { color: isUser ? '#fff' : isSystem ? (isDark ? '#ccc' : '#666') : (isDark ? '#fff' : '#000') }]}>
            {message.message}
          </Text>
        )}
      </TouchableOpacity>
    );
  }, [isDark]);

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: isDark ? '#000' : '#fff' }]}>
        <View style={styles.loadingContainer}>
          <Text style={[styles.loadingText, { color: isDark ? '#ccc' : '#666' }]}>Loading conversation...</Text>
        </View>
      </View>
    );
  }

  if (!conversation) return null;

  return (
    <View style={[styles.container, { backgroundColor: isDark ? '#000' : '#fff' }]}>
      <View style={[styles.header, { backgroundColor: isDark ? '#1a1a1a' : '#f8f9fa' }]}>
        <View style={styles.headerRow}>
          <View style={styles.headerInfo}>
            <Text style={[styles.headerTitle, { color: isDark ? '#fff' : '#000' }]} numberOfLines={1}>
              {conversation.title}
            </Text>
            <Text style={[styles.headerSubtitle, { color: isDark ? '#888' : '#666' }]}>
              {conversation.startTime.toLocaleDateString()} • {messages.length} messages
            </Text>
          </View>
          <TouchableOpacity
            style={[styles.actionButton, { backgroundColor: isDark ? '#333' : '#007AFF' }]}
            onPress={showActionSheet}
          >
            <Text style={styles.actionButtonText}>⋯</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={[styles.modelPicker, { backgroundColor: isDark ? '#111' : '#f0f0f0' }]}>
        {AVAILABLE_MODELS.map((m) => {
          const active = m.id === selectedModel;
          return (
            <TouchableOpacity
              key={m.id}
              style={[
                styles.modelChip,
                active && { backgroundColor: isDark ? '#6C47FF' : '#007AFF' },
                !active && { backgroundColor: isDark ? '#2a2a2a' : '#ddd' },
              ]}
              onPress={() => setSelectedModel(m.id)}
            >
              <Text style={[styles.modelLabel, active && styles.modelLabelActive]}>{m.label}</Text>
              <Text style={[styles.modelTag, active && styles.modelTagActive]}>{m.tag}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      <FlatList
        ref={flatListRef}
        data={reversedMessages}
        renderItem={renderMessage}
        keyExtractor={(item) => item.id}
        inverted
        style={styles.messagesContainer}
        contentContainerStyle={styles.messagesContent}
        showsVerticalScrollIndicator={false}
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          isSending ? (
            <View style={[styles.typingIndicator, { backgroundColor: isDark ? '#1a1a1a' : '#f8f9fa' }]}>
              <ActivityIndicator size="small" color="#a855f7" />
              <Text style={[styles.typingText, { color: isDark ? '#888' : '#666' }]}>Claude is thinking...</Text>
            </View>
          ) : null
        }
      />

      <ChatInput
        onSend={handleSend}
        placeholder="Reply to this conversation..."
        disabled={isSending}
        showPhotoButton
      />
      <Animated.View style={{ height: keyboardHeight }} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.1)',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerInfo: {
    flex: 1,
    marginRight: 12,
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: 'bold',
  },
  headerSubtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  actionButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  actionButtonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '700',
  },
  modelPicker: {
    flexDirection: 'row',
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(0,0,0,0.1)',
  },
  modelChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 6,
    borderRadius: 16,
    gap: 4,
  },
  modelLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#999',
  },
  modelLabelActive: {
    color: '#fff',
  },
  modelTag: {
    fontSize: 10,
    color: '#777',
    fontWeight: '500',
  },
  modelTagActive: {
    color: 'rgba(255,255,255,0.7)',
  },
  messagesContainer: {
    flex: 1,
  },
  messagesContent: {
    padding: 16,
    paddingBottom: 8,
  },
  messageContainer: {
    padding: 12,
    marginBottom: 8,
    borderRadius: 12,
  },
  userMessage: {
    alignSelf: 'flex-end',
    maxWidth: '80%',
  },
  systemMessage: {
    alignSelf: 'center',
    maxWidth: '90%',
  },
  messageHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  messageSource: {
    fontSize: 12,
    fontWeight: '600',
  },
  messageTime: {
    fontSize: 11,
  },
  messageImage: {
    width: '100%',
    aspectRatio: 4/3,
    borderRadius: 8,
    marginTop: 8,
    marginBottom: 8,
  },
  messageText: {
    fontSize: 16,
    lineHeight: 22,
  },
  typingIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    gap: 8,
  },
  typingText: {
    fontSize: 13,
    fontStyle: 'italic',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    fontSize: 16,
  },
});
