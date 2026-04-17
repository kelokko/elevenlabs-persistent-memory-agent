import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import type { AgentToolResponse, TextResponsePart } from '@elevenlabs/types';
import { useConversation, type Conversation } from '@elevenlabs/react-native';
import { ConversationStorage } from '../lib/storage';

/** SDK: conversation.isSpeaking means the agent is speaking (see @elevenlabs/react-native README). */
export interface TranscriptMessage {
  id: string;
  source: 'user' | 'ai' | 'system';
  message: string;
  timestamp: Date;
}

function formatAgentToolLine(r: AgentToolResponse): string {
  if (r.is_error) {
    return `Tool failed: ${r.tool_name}`;
  }
  if (!r.is_called) {
    return `Tool not run: ${r.tool_name}`;
  }
  return `Tool succeeded: ${r.tool_name}`;
}

export type CallUiPhase =
  | 'connecting'
  | 'listening'
  | 'agent_speaking'
  | 'reconnecting'
  | 'disconnected';

/** VAD above this ’ throttled sendUserActivity while user likely speaking (0€“1 scale). */
const USER_VAD_THRESHOLD = 0.35;
/** Min interval between sendUserActivity calls while user VAD is high (SDK: prevents interruptions). */
const USER_ACTIVITY_THROTTLE_MS = 2000;
/** How long to show "Listening" after Interrupt if isSpeaking lags (ms). */
const INTERRUPT_OPTIMISTIC_MS = 2000;
/** Injected as a user_message so the session treats it like you spoke (best available barge-in hook). */
const INTERRUPT_USER_MESSAGE = 'Sorry, can I say something?';

const VOICE_DEBUG =
  typeof __DEV__ !== 'undefined' && __DEV__ && process.env.EXPO_PUBLIC_VOICE_DEBUG === '1';

// --- Reconnection config ---
const MAX_RECONNECT_ATTEMPTS = 5;
const RECONNECT_BACKOFF_MS = [3000, 6000, 10000, 15000, 20000];
/** How many recent messages to feed back as context after reconnect. */
const RECONNECT_CONTEXT_MESSAGES = 10;
/** Interval for auto-saving transcript during a call (ms). */
const TRANSCRIPT_AUTOSAVE_INTERVAL_MS = 30_000;

interface UseVoiceCallOptions {
  resumeContext?: any;
  agentId: string;
}

export function useVoiceCall({ resumeContext, agentId }: UseVoiceCallOptions) {
  const [messages, setMessages] = useState<TranscriptMessage[]>([]);
  const [isMuted, setIsMuted] = useState(false);
  const messageIdRef = useRef(0);

  // Track call timing for conversation storage
  const callStartTimeRef = useRef<Date | null>(null);

  // Track if we've sent resume context (initial or post-reconnect)
  const resumeContextSentRef = useRef(false);

  // --- Reconnection state ---
  const [isReconnecting, setIsReconnecting] = useState(false);
  const [reconnectAttempt, setReconnectAttempt] = useState(0);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** True when the user explicitly ended the call — don't auto-reconnect. */
  const userEndedRef = useRef(false);
  /** Snapshot of messages at the moment of disconnect, used to re-inject context. */
  const disconnectSnapshotRef = useRef<TranscriptMessage[]>([]);
  /** True after a reconnect succeeds and we need to send context into the new session. */
  const pendingReconnectContextRef = useRef(false);
  /** Auto-save timer ref. */
  const autosaveTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  /** Latest messages ref for autosave (avoids stale closure). */
  const messagesRef = useRef<TranscriptMessage[]>([]);
  messagesRef.current = messages;

  /** Still updated for dev logs and clearing optimistic interrupt when mode flips to listening. */
  const [sdkMode, setSdkMode] = useState<'speaking' | 'listening' | null>(null);
  /** Brief "Listening" after Interrupt while isSpeaking may still be true. */
  const [optimisticListening, setOptimisticListening] = useState(false);

  const conversationRef = useRef<Conversation | null>(null);
  const interruptOptimisticTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastUserActivitySentRef = useRef(0);
  /** Accumulates `agent_chat_response_part` stream (greeting often never sends `agent_response`). */
  const agentStreamBufferRef = useRef<{ eventId: number; text: string } | null>(null);
  /** Skip next `onMessage` AI if it duplicates text we already flushed from the stream. */
  const dedupeNextAgentMessageRef = useRef<string | null>(null);

  const conversation = useConversation({
    onConnect: () => {
      if (__DEV__) console.log('[VoiceCall] onConnect');
      if (!callStartTimeRef.current) {
        callStartTimeRef.current = new Date();
      }
      // If this is a reconnect, mark that we need to send context
      if (isReconnecting || reconnectAttempt > 0) {
        pendingReconnectContextRef.current = true;
        setIsReconnecting(false);
        setReconnectAttempt(0);
        if (__DEV__) console.log('[VoiceCall] Reconnected successfully!');
      }
      resumeContextSentRef.current = false;
    },
    onDisconnect: () => {
      if (__DEV__) console.log('[VoiceCall] onDisconnect, userEnded:', userEndedRef.current);
      setSdkMode(null);

      if (!userEndedRef.current) {
        // Unexpected disconnect — attempt reconnection
        disconnectSnapshotRef.current = [...messagesRef.current];
        attemptReconnect(0);
      }
    },
    onMessage: (event) => {
      if (VOICE_DEBUG) {
        console.log('[VoiceCall] onMessage', event.source, event.message?.slice?.(0, 80));
      }

      // Universally suppress "..." placeholder messages from the ASR — never useful in transcript
      const rawText = (event.message ?? '').trim();
      if (rawText === '...' || rawText === '') {
        if (__DEV__) console.log('[VoiceCall] suppressed "..." ASR placeholder');
        return;
      }

      const isUser = event.source === 'user';
      if (!isUser) {
        const incoming = rawText;
        const dup = dedupeNextAgentMessageRef.current;
        if (incoming && dup !== null && incoming === dup) {
          dedupeNextAgentMessageRef.current = null;
          return;
        }
      }
      const newMessage: TranscriptMessage = {
        id: `msg-${messageIdRef.current++}`,
        source: isUser ? 'user' : 'ai',
        message: event.message,
        timestamp: new Date(),
      };
      setMessages((prev) => [...prev, newMessage]);
    },
    onAgentChatResponsePart: (part: TextResponsePart) => {
      if (VOICE_DEBUG) {
        console.log('[VoiceCall] onAgentChatResponsePart', part.type, part.text?.slice?.(0, 40));
      }
      const { text, type, event_id } = part;
      const chunk = text ?? '';

      if (type === 'start') {
        agentStreamBufferRef.current = { eventId: event_id, text: chunk };
        return;
      }

      if (type === 'delta') {
        const buf = agentStreamBufferRef.current;
        if (!buf || buf.eventId !== event_id) {
          agentStreamBufferRef.current = { eventId: event_id, text: chunk };
        } else {
          buf.text += chunk;
        }
        return;
      }

      if (type === 'stop') {
        let combined = '';
        const buf = agentStreamBufferRef.current;
        if (buf && buf.eventId === event_id) {
          combined = buf.text + chunk;
        } else {
          combined = chunk || buf?.text || '';
        }
        agentStreamBufferRef.current = null;

        const trimmed = combined.trim();
        if (!trimmed) return;

        dedupeNextAgentMessageRef.current = trimmed;
        setMessages((prev) => [
          ...prev,
          {
            id: `msg-${messageIdRef.current++}`,
            source: 'ai',
            message: combined,
            timestamp: new Date(),
          },
        ]);
      }
    },
    onError: (error) => {
      console.error('Conversation error:', error);
    },
    onModeChange: (event) => {
      setSdkMode(event.mode);
      if (__DEV__) {
        console.log('[VoiceCall] onModeChange', event.mode);
      }
    },
    onVadScore: ({ vadScore }) => {
      if (VOICE_DEBUG) {
        console.log('[VoiceCall] onVadScore', vadScore);
      }
      if (vadScore > USER_VAD_THRESHOLD) {
        const now = Date.now();
        if (now - lastUserActivitySentRef.current >= USER_ACTIVITY_THROTTLE_MS) {
          lastUserActivitySentRef.current = now;
          conversationRef.current?.sendUserActivity();
        }
      }
    },
    onInterruption: (event) => {
      if (__DEV__) {
        console.log('[VoiceCall] onInterruption', event);
      }
    },
    onAgentToolResponse: (r: AgentToolResponse) => {
      if (VOICE_DEBUG) {
        console.log('[VoiceCall] onAgentToolResponse', r.tool_name, r.is_error, r.is_called);
      }
      const line = formatAgentToolLine(r);
      setMessages((prev) => [
        ...prev,
        {
          id: `tool-${r.event_id}-${messageIdRef.current++}`,
          source: 'system',
          message: line,
          timestamp: new Date(),
        },
      ]);
    },
  });

  conversationRef.current = conversation;

  const rawAgentSpeaking = conversation.isSpeaking;

  // --- Reconnection logic ---

  const attemptReconnect = useCallback((attempt: number) => {
    if (attempt >= MAX_RECONNECT_ATTEMPTS) {
      if (__DEV__) console.log('[VoiceCall] Max reconnect attempts reached, giving up');
      setIsReconnecting(false);
      setReconnectAttempt(0);
      return;
    }

    setIsReconnecting(true);
    setReconnectAttempt(attempt + 1);
    const delay = RECONNECT_BACKOFF_MS[attempt] ?? RECONNECT_BACKOFF_MS[RECONNECT_BACKOFF_MS.length - 1];

    if (__DEV__) {
      console.log(`[VoiceCall] Reconnect attempt ${attempt + 1}/${MAX_RECONNECT_ATTEMPTS} in ${delay}ms`);
    }

    setMessages((prev) => [
      ...prev,
      {
        id: `msg-${messageIdRef.current++}`,
        source: 'system',
        message: `Connection lost. Reconnecting${attempt > 0 ? ` (attempt ${attempt + 1}/${MAX_RECONNECT_ATTEMPTS})` : ''}...`,
        timestamp: new Date(),
      },
    ]);

    reconnectTimerRef.current = setTimeout(async () => {
      try {
        if (__DEV__) console.log('[VoiceCall] Calling startSession for reconnect...');
        await conversation.startSession({ agentId });
        // onConnect callback handles the rest
      } catch (error) {
        console.error('[VoiceCall] Reconnect attempt failed:', error);
        if (!userEndedRef.current) {
          attemptReconnect(attempt + 1);
        }
      }
    }, delay);
  }, [agentId, conversation]);

  // Clean up reconnect timer on unmount
  useEffect(() => {
    return () => {
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
      }
    };
  }, []);

  // --- After reconnect: re-inject conversation context ---
  useEffect(() => {
    if (
      pendingReconnectContextRef.current &&
      conversation.status === 'connected' &&
      !rawAgentSpeaking &&
      messages.length > disconnectSnapshotRef.current.length // New greeting arrived
    ) {
      pendingReconnectContextRef.current = false;

      const snapshot = disconnectSnapshotRef.current;
      const contextMessages = snapshot
        .filter((m) => m.source === 'user' || m.source === 'ai')
        .filter((m) => m.message && m.message.trim().length > 3)
        .slice(-RECONNECT_CONTEXT_MESSAGES)
        .map((m) => `${m.source === 'user' ? 'Me' : 'You'}: ${m.message}`)
        .join('\n');

      if (contextMessages) {
        const contextMsg = `Hey, we got disconnected. Here's where our conversation was:\n\n${contextMessages}\n\nPlease continue from where we left off, no need to call get_memory.`;

        setMessages((prev) => [
          ...prev,
          {
            id: `msg-${messageIdRef.current++}`,
            source: 'user',
            message: contextMsg,
            timestamp: new Date(),
          },
        ]);

        conversationRef.current?.sendUserMessage(contextMsg);

        if (__DEV__) {
          console.log('[VoiceCall] Sent reconnection context');
        }
      }

      disconnectSnapshotRef.current = [];
    }
  }, [conversation.status, rawAgentSpeaking, messages.length]);

  // --- Original resume context (from history "Continue Conversation") ---
  useEffect(() => {
    if (sdkMode === 'listening') {
      setOptimisticListening(false);
      if (interruptOptimisticTimerRef.current) {
        clearTimeout(interruptOptimisticTimerRef.current);
        interruptOptimisticTimerRef.current = null;
      }
    }
  }, [sdkMode]);

  useEffect(() => {
    if (
      resumeContext &&
      !resumeContextSentRef.current &&
      !pendingReconnectContextRef.current &&
      conversation.status === 'connected' &&
      !rawAgentSpeaking &&
      messages.length > 0
    ) {
      resumeContextSentRef.current = true;

      const lastMessages = resumeContext.conversation.messages
        .filter((m: any) => m.source === 'user' || m.source === 'ai')
        .filter((m: any) => m.message && m.message.trim().length > 3)
        .slice(-10)
        .map((m: any) => `${m.source === 'user' ? 'Me' : 'You'}: ${m.message}`)
        .join('\n');

      const contextMessage = `Hey, I want to continue our conversation from ${resumeContext.context.resumeSessionDate}. Here are the last few exchanges from that chat:\n\n${lastMessages}\n\nLet's pick up from there, no need to call get_memory.`;

      setMessages((prev) => [
        ...prev,
        {
          id: `msg-${messageIdRef.current++}`,
          source: 'user',
          message: contextMessage,
          timestamp: new Date(),
        },
      ]);

      conversationRef.current?.sendUserMessage(contextMessage);

      if (__DEV__) {
        console.log('[VoiceCall] Sent resume context after greeting finished');
      }
    }
  }, [resumeContext, conversation.status, rawAgentSpeaking, messages.length]);

  // --- Auto-save transcript periodically ---
  useEffect(() => {
    if (conversation.status === 'connected' && !autosaveTimerRef.current) {
      autosaveTimerRef.current = setInterval(async () => {
        const msgs = messagesRef.current;
        if (msgs.length > 0 && callStartTimeRef.current) {
          try {
            await ConversationStorage.saveConversation(
              msgs,
              callStartTimeRef.current,
              new Date()
            );
            if (__DEV__) {
              console.log(`[VoiceCall] Auto-saved transcript (${msgs.length} messages)`);
            }
          } catch (error) {
            console.error('[VoiceCall] Auto-save failed:', error);
          }
        }
      }, TRANSCRIPT_AUTOSAVE_INTERVAL_MS);
    }

    if (conversation.status === 'disconnected' && !isReconnecting && autosaveTimerRef.current) {
      clearInterval(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }

    return () => {
      if (autosaveTimerRef.current) {
        clearInterval(autosaveTimerRef.current);
        autosaveTimerRef.current = null;
      }
    };
  }, [conversation.status, isReconnecting]);

  // Clean up optimistic interrupt timer
  useEffect(() => {
    return () => {
      if (interruptOptimisticTimerRef.current) {
        clearTimeout(interruptOptimisticTimerRef.current);
      }
    };
  }, []);

  const uiPhase: CallUiPhase = useMemo(() => {
    if (isReconnecting) {
      return 'reconnecting';
    }

    const status = conversation.status;

    if (status === 'disconnected') {
      return 'disconnected';
    }

    if (status === 'connecting' || status === 'disconnecting') {
      return 'connecting';
    }

    if (status !== 'connected') {
      return 'disconnected';
    }

    if (optimisticListening) {
      return 'listening';
    }

    if (rawAgentSpeaking) {
      return 'agent_speaking';
    }

    return 'listening';
  }, [conversation.status, rawAgentSpeaking, optimisticListening, isReconnecting]);

  const canInterrupt = rawAgentSpeaking;

  const toggleMute = useCallback(() => {
    const newMuted = !isMuted;
    setIsMuted(newMuted);
    conversation.setMicMuted(newMuted);
  }, [isMuted, conversation]);

  /** sendUserMessage = user turn as if spoken (no dedicated stop-TTS API in SDK). */
  const interrupt = useCallback(() => {
    if (__DEV__) {
      console.log('[VoiceCall] Interrupt button ’ sendUserMessage');
    }
    conversation.sendUserMessage(INTERRUPT_USER_MESSAGE);
    setOptimisticListening(true);
    if (interruptOptimisticTimerRef.current) {
      clearTimeout(interruptOptimisticTimerRef.current);
    }
    interruptOptimisticTimerRef.current = setTimeout(() => {
      setOptimisticListening(false);
      interruptOptimisticTimerRef.current = null;
    }, INTERRUPT_OPTIMISTIC_MS);
  }, [conversation]);

  const endCall = useCallback(async () => {
    userEndedRef.current = true;

    // Cancel any pending reconnect
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    setIsReconnecting(false);
    setReconnectAttempt(0);

    // Stop autosave
    if (autosaveTimerRef.current) {
      clearInterval(autosaveTimerRef.current);
      autosaveTimerRef.current = null;
    }

    // Save conversation
    if (messages.length > 0 && callStartTimeRef.current) {
      try {
        const endTime = new Date();
        const conversationId = await ConversationStorage.saveConversation(
          messages,
          callStartTimeRef.current,
          endTime
        );
        if (__DEV__) {
          console.log(`[VoiceCall] Saved conversation: ${conversationId}`);
        }
      } catch (error) {
        console.error('[VoiceCall] Failed to save conversation:', error);
      }
    }

    await conversation.endSession();
    setMessages([]);
    setIsMuted(false);
    setSdkMode(null);
    setOptimisticListening(false);
    agentStreamBufferRef.current = null;
    dedupeNextAgentMessageRef.current = null;
    lastUserActivitySentRef.current = 0;
    callStartTimeRef.current = null;
    if (interruptOptimisticTimerRef.current) {
      clearTimeout(interruptOptimisticTimerRef.current);
      interruptOptimisticTimerRef.current = null;
    }
  }, [conversation, messages]);

  const clearMessages = useCallback(() => {
    setMessages([]);
  }, []);

  /** Cancel reconnection and end the call for real. */
  const cancelReconnect = useCallback(async () => {
    userEndedRef.current = true;
    if (reconnectTimerRef.current) {
      clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }
    setIsReconnecting(false);
    setReconnectAttempt(0);

    // Save whatever we have
    if (messagesRef.current.length > 0 && callStartTimeRef.current) {
      try {
        await ConversationStorage.saveConversation(
          messagesRef.current,
          callStartTimeRef.current,
          new Date()
        );
      } catch (error) {
        console.error('[VoiceCall] Failed to save on cancel:', error);
      }
    }
  }, []);

  return {
    messages,
    status: conversation.status,
    isSpeaking: rawAgentSpeaking,
    uiPhase,
    canInterrupt,
    isMuted,
    isReconnecting,
    reconnectAttempt,
    toggleMute,
    interrupt,
    endCall,
    cancelReconnect,
    clearMessages,
  };
}
