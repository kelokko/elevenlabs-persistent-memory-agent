import React, { useState, useCallback } from 'react';
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  RefreshControl,
  Alert,
} from 'react-native';
import { router } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import { ConversationStorage, formatConversationDate, formatDuration, StoredConversation } from '../lib/storage';
import { useColorScheme } from '../components/useColorScheme';

export default function HistoryScreen() {
  const [conversations, setConversations] = useState<StoredConversation[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);
  const colorScheme = useColorScheme();

  const loadConversations = async () => {
    try {
      const allConversations = await ConversationStorage.getConversations();
      // Sort by start time, newest first
      const sorted = allConversations.sort((a, b) => b.startTime.getTime() - a.startTime.getTime());
      setConversations(sorted);
    } catch (error) {
      console.error('Failed to load conversations:', error);
      Alert.alert('Error', 'Failed to load conversation history');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(
    useCallback(() => {
      loadConversations();
    }, [])
  );

  const onRefresh = () => {
    setRefreshing(true);
    loadConversations();
  };

  const handleConversationPress = (conversation: StoredConversation) => {
    router.push(`/conversation/${conversation.id}`);
  };

  const handleDeleteConversation = async (conversation: StoredConversation) => {
    Alert.alert(
      'Delete Conversation',
      `Delete "${conversation.title}"? This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await ConversationStorage.deleteConversation(conversation.id);
              setConversations(prev => prev.filter(c => c.id !== conversation.id));
            } catch (error) {
              console.error('Failed to delete conversation:', error);
              Alert.alert('Error', 'Failed to delete conversation');
            }
          },
        },
      ]
    );
  };

  const renderConversationItem = ({ item }: { item: StoredConversation }) => {
    const messageCount = item.messages.length;
    const userMessages = item.messages.filter(m => m.source === 'user').length;
    const previewMessage = item.messages.find(m => m.source === 'user')?.message || 
                          item.messages.find(m => m.source === 'ai')?.message || 
                          'No messages';
    
    return (
      <TouchableOpacity
        style={[
          styles.conversationItem,
          { 
            backgroundColor: colorScheme === 'dark' ? '#2a2a2a' : '#f8f9fa',
            borderColor: colorScheme === 'dark' ? '#404040' : '#e9ecef'
          }
        ]}
        onPress={() => handleConversationPress(item)}
        onLongPress={() => handleDeleteConversation(item)}
      >
        <View style={styles.conversationHeader}>
          <Text 
            style={[
              styles.conversationTitle,
              { color: colorScheme === 'dark' ? '#ffffff' : '#000000' }
            ]}
            numberOfLines={1}
          >
            {item.title}
          </Text>
          <Text style={[styles.conversationDate, { color: colorScheme === 'dark' ? '#888' : '#666' }]}>
            {formatConversationDate(item.startTime)}
          </Text>
        </View>
        
        <Text 
          style={[styles.conversationPreview, { color: colorScheme === 'dark' ? '#ccc' : '#555' }]}
          numberOfLines={2}
        >
          {previewMessage}
        </Text>
        
        <View style={styles.conversationMeta}>
          <Text style={[styles.metaText, { color: colorScheme === 'dark' ? '#888' : '#666' }]}>
            {messageCount} messages • {userMessages} from you • {formatDuration(item.duration)}
          </Text>
        </View>
      </TouchableOpacity>
    );
  };

  const renderEmptyState = () => (
    <View style={styles.emptyState}>
      <Text style={[styles.emptyTitle, { color: colorScheme === 'dark' ? '#ccc' : '#666' }]}>
        No conversations yet
      </Text>
      <Text style={[styles.emptySubtitle, { color: colorScheme === 'dark' ? '#888' : '#999' }]}>
        Your voice conversations will appear here after you finish calls
      </Text>
    </View>
  );

  const renderHeader = () => (
    <View style={styles.header}>
      <Text style={[styles.headerTitle, { color: colorScheme === 'dark' ? '#ffffff' : '#000000' }]}>
        Conversation History
      </Text>
      <Text style={[styles.headerSubtitle, { color: colorScheme === 'dark' ? '#888' : '#666' }]}>
        {conversations.length} conversation{conversations.length !== 1 ? 's' : ''}
      </Text>
    </View>
  );

  if (loading) {
    return (
      <View style={[styles.container, { backgroundColor: colorScheme === 'dark' ? '#000' : '#fff' }]}>
        <View style={styles.loadingContainer}>
          <Text style={[styles.loadingText, { color: colorScheme === 'dark' ? '#ccc' : '#666' }]}>
            Loading conversations...
          </Text>
        </View>
      </View>
    );
  }

  return (
    <View style={[styles.container, { backgroundColor: colorScheme === 'dark' ? '#000' : '#fff' }]}>
      <FlatList
        data={conversations}
        keyExtractor={(item) => item.id}
        renderItem={renderConversationItem}
        ListHeaderComponent={renderHeader}
        ListEmptyComponent={renderEmptyState}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
        contentContainerStyle={[
          styles.listContainer,
          conversations.length === 0 && styles.emptyContainer
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  listContainer: {
    padding: 16,
  },
  emptyContainer: {
    flex: 1,
  },
  header: {
    marginBottom: 24,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  headerSubtitle: {
    fontSize: 16,
  },
  conversationItem: {
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
  },
  conversationHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
  },
  conversationTitle: {
    fontSize: 16,
    fontWeight: '600',
    flex: 1,
    marginRight: 12,
  },
  conversationDate: {
    fontSize: 14,
    fontWeight: '500',
  },
  conversationPreview: {
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 8,
  },
  conversationMeta: {
    borderTopWidth: 1,
    borderTopColor: 'rgba(0,0,0,0.1)',
    paddingTop: 8,
  },
  metaText: {
    fontSize: 12,
    fontWeight: '500',
  },
  emptyState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  emptyTitle: {
    fontSize: 20,
    fontWeight: '600',
    marginBottom: 8,
    textAlign: 'center',
  },
  emptySubtitle: {
    fontSize: 16,
    textAlign: 'center',
    lineHeight: 22,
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