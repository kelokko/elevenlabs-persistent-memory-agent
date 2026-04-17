import { useRef, useEffect } from 'react';
import { StyleSheet, View, Text, FlatList, type ListRenderItem } from 'react-native';
import type { TranscriptMessage } from '../hooks/useVoiceCall';

interface TranscriptViewProps {
  messages: TranscriptMessage[];
}

export function TranscriptView({ messages }: TranscriptViewProps) {
  const flatListRef = useRef<FlatList>(null);

  useEffect(() => {
    if (messages.length > 0) {
      setTimeout(() => {
        flatListRef.current?.scrollToEnd({ animated: true });
      }, 100);
    }
  }, [messages]);

  const renderMessage: ListRenderItem<TranscriptMessage> = ({ item }) => {
    const isUser = item.source === 'user';
    const isSystem = item.source === 'system';
    return (
      <View
        style={[
          styles.messageContainer,
          isUser ? styles.userMessage : isSystem ? styles.systemMessage : styles.aiMessage,
        ]}
      >
        <Text style={[styles.sourceLabel, isSystem && styles.systemSourceLabel]}>
          {isUser ? 'You' : isSystem ? 'Tools' : 'Claude'}
        </Text>
        <Text style={[styles.messageText, isSystem && styles.systemMessageText]}>{item.message}</Text>
      </View>
    );
  };

  if (messages.length === 0) {
    return (
      <View style={styles.emptyContainer}>
        <Text style={styles.emptyText}>Conversation will appear here...</Text>
      </View>
    );
  }

  return (
    <FlatList
      ref={flatListRef}
      data={messages}
      renderItem={renderMessage}
      keyExtractor={(item) => item.id}
      style={styles.list}
      contentContainerStyle={styles.contentContainer}
      showsVerticalScrollIndicator={false}
      onContentSizeChange={() => {
        flatListRef.current?.scrollToEnd({ animated: true });
      }}
    />
  );
}

const styles = StyleSheet.create({
  list: {
    flex: 1,
  },
  contentContainer: {
    padding: 16,
    paddingBottom: 24,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 40,
  },
  emptyText: {
    fontSize: 16,
    color: '#6b7280',
    textAlign: 'center',
  },
  messageContainer: {
    marginBottom: 16,
    padding: 14,
    borderRadius: 16,
    maxWidth: '90%',
  },
  userMessage: {
    backgroundColor: '#3b3b5c',
    alignSelf: 'flex-end',
    borderBottomRightRadius: 4,
  },
  aiMessage: {
    backgroundColor: '#2d2d4a',
    alignSelf: 'flex-start',
    borderBottomLeftRadius: 4,
  },
  systemMessage: {
    backgroundColor: '#1a1a2e',
    alignSelf: 'center',
    maxWidth: '95%',
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: '#3f3f5c',
  },
  sourceLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#a855f7',
    marginBottom: 4,
  },
  messageText: {
    fontSize: 16,
    color: '#ffffff',
    lineHeight: 22,
  },
  systemSourceLabel: {
    color: '#94a3b8',
    textAlign: 'center',
  },
  systemMessageText: {
    fontSize: 14,
    color: '#cbd5e1',
    textAlign: 'center',
    lineHeight: 20,
  },
});
