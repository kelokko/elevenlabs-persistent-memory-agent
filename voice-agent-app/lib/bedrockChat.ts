// Polyfill crypto.getRandomValues if native module isn't available (pre-rebuild)
if (typeof globalThis.crypto === 'undefined') {
  (globalThis as any).crypto = {};
}
if (typeof globalThis.crypto.getRandomValues !== 'function') {
  globalThis.crypto.getRandomValues = function <T extends ArrayBufferView>(array: T): T {
    const bytes = array as unknown as Uint8Array;
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
    return array;
  };
}

try { require('react-native-get-random-values'); } catch {}
try { require('react-native-url-polyfill/auto'); } catch {}

import { BedrockRuntimeClient, InvokeModelCommand } from '@aws-sdk/client-bedrock-runtime';
import type { TranscriptMessage } from './storage';

const REGION = process.env.EXPO_PUBLIC_AWS_REGION || 'eu-north-1';
const MAX_TOKENS = 2048;

// Configure your Bedrock inference profile ARNs via env vars.
// Example value: arn:aws:bedrock:<region>:<account_id>:inference-profile/<profile>
const MODEL_OPUS = process.env.EXPO_PUBLIC_BEDROCK_MODEL_OPUS || '';
const MODEL_SONNET = process.env.EXPO_PUBLIC_BEDROCK_MODEL_SONNET || '';
const MODEL_HAIKU = process.env.EXPO_PUBLIC_BEDROCK_MODEL_HAIKU || '';

export const AVAILABLE_MODELS = [
  { id: MODEL_OPUS, label: 'Opus', tag: 'Best' },
  { id: MODEL_SONNET, label: 'Sonnet', tag: 'Fast' },
  { id: MODEL_HAIKU, label: 'Haiku', tag: 'Fastest' },
].filter(m => m.id) as ReadonlyArray<{ id: string; label: string; tag: string }>;

export type ModelId = string;

const DEFAULT_MODEL: ModelId = MODEL_OPUS || MODEL_SONNET || MODEL_HAIKU;

// Loaded from elevenlabs-config/system_prompt.template.md at runtime via a constant or env var.
// Keep the in-code prompt short and generic; customize via your own config.
const SYSTEM_PROMPT = `You are a voice-first AI assistant with persistent memory across sessions.

The user is continuing a conversation they previously had with you in voice mode. The message history you receive contains the prior voice transcript — treat it as your conversation, you said those things. Continue naturally from where you left off.

Be helpful, thoughtful, and direct. Use formatting where it helps readability. Adapt to the text medium — you don't need the verbal markers like [excited] or [thinking] that belong to voice mode.`;

function getClient(): BedrockRuntimeClient {
  const accessKeyId = process.env.EXPO_PUBLIC_AWS_ACCESS_KEY_ID;
  const secretAccessKey = process.env.EXPO_PUBLIC_AWS_SECRET_ACCESS_KEY;

  if (!accessKeyId || !secretAccessKey) {
    throw new Error('AWS credentials not configured. Set EXPO_PUBLIC_AWS_ACCESS_KEY_ID and EXPO_PUBLIC_AWS_SECRET_ACCESS_KEY in .env');
  }

  return new BedrockRuntimeClient({
    region: REGION,
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
  });
}

interface ClaudeMessage {
  role: 'user' | 'assistant';
  content: string | Array<{ type: string; [key: string]: any }>;
}

function convertHistory(messages: TranscriptMessage[]): ClaudeMessage[] {
  const result: ClaudeMessage[] = [];

  for (const msg of messages) {
    if (msg.source === 'system') continue;

    const role: 'user' | 'assistant' = msg.source === 'user' ? 'user' : 'assistant';
    const text = msg.message?.trim();
    if (!text) continue;

    // Merge consecutive same-role messages
    const last = result[result.length - 1];
    if (last && last.role === role && typeof last.content === 'string') {
      last.content += '\n\n' + text;
    } else {
      result.push({ role, content: text });
    }
  }

  // Claude requires messages to start with a user turn
  if (result.length > 0 && result[0].role === 'assistant') {
    result.unshift({ role: 'user', content: '(continuing conversation)' });
  }

  return result;
}

export async function sendChatMessage(
  history: TranscriptMessage[],
  newMessage: string,
  imageBase64?: string,
  imageMimeType?: string,
  modelId?: ModelId
): Promise<string> {
  const client = getClient();
  const messages = convertHistory(history);

  // Build the new user message content
  let newContent: string | Array<{ type: string; [key: string]: any }>;

  if (imageBase64) {
    const parts: Array<{ type: string; [key: string]: any }> = [
      {
        type: 'image',
        source: {
          type: 'base64',
          media_type: imageMimeType || 'image/jpeg',
          data: imageBase64,
        },
      },
    ];
    if (newMessage) {
      parts.push({ type: 'text', text: newMessage });
    }
    newContent = parts;
  } else {
    newContent = newMessage;
  }

  messages.push({ role: 'user', content: newContent });

  const payload = {
    anthropic_version: 'bedrock-2023-05-31',
    max_tokens: MAX_TOKENS,
    system: SYSTEM_PROMPT,
    messages,
  };

  const command = new InvokeModelCommand({
    modelId: modelId || DEFAULT_MODEL,
    contentType: 'application/json',
    accept: 'application/json',
    body: JSON.stringify(payload),
  });

  const response = await client.send(command);
  const responseBody = JSON.parse(new TextDecoder().decode(response.body));

  if (responseBody.content && responseBody.content.length > 0) {
    return responseBody.content
      .filter((block: any) => block.type === 'text')
      .map((block: any) => block.text)
      .join('\n\n');
  }

  throw new Error('Empty response from Bedrock');
}
