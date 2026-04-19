# post_call_save

Saves the complete transcript and AI-generated summary to Notion's session archive after each call ends. This is triggered by ElevenLabs' post-call webhook feature.

## Overview

When a call ends, ElevenLabs sends a webhook with the full transcript. This workflow:
1. Verifies the webhook signature (optional but recommended)
2. Generates a title and summary using AWS Bedrock (Claude)
3. Creates a Notion page with the summary as properties
4. Appends the full transcript as page content

## ElevenLabs Setup

1. In your ElevenLabs agent settings, go to **Post-call webhooks**
2. Set the URL to your deployed Pipedream webhook
3. Copy the **webhook secret** and add it as `ELEVENLABS_WEBHOOK_SECRET` in Pipedream env vars
4. Optionally enable IP allowlist verification (ElevenLabs egress IPs are hardcoded in the workflow)

## Notion Database Schema

Create a "Session Archive" database with these properties:

| Property   | Type       |
|------------|------------|
| Session    | Title      |
| Summary    | Rich text  |
| Date       | Date       |
| Compressed | Checkbox   |

## Test event

When testing in Pipedream, use this body:

```json
{
  "body": {
    "conversation_id": "test-123",
    "transcript": "User: Hello, how are you?\n\nAgent: I'm doing great! How can I help you today?\n\nUser: Just testing the post-call webhook.\n\nAgent: Perfect, this looks like it's working!",
    "analysis": {
      "transcript_summary": "A brief test conversation to verify the post-call webhook.",
      "call_summary_title": "Webhook Test Call"
    },
    "metadata": {
      "start_time": "2026-04-19T10:00:00Z"
    }
  }
}
```

## Implementation

```js
import crypto from "crypto";
import { BedrockRuntimeClient, InvokeModelCommand } from "@aws-sdk/client-bedrock-runtime";

/** Official ElevenLabs HMAC verification */
function verifyElevenLabsSignature(rawBody, sigHeader, secret) {
  if (!sigHeader || !secret) return true;

  const parts = String(sigHeader).split(",").map((s) => s.trim());
  const tsPart = parts.find((p) => p.startsWith("t="));
  const v0Part = parts.find((p) => p.startsWith("v0="));
  if (!tsPart || !v0Part) return false;

  const timestamp = tsPart.slice(2);
  const reqMs = Number(timestamp) * 1000;
  if (Number.isFinite(reqMs) && Date.now() - reqMs > 30 * 60 * 1000) return false;

  const message = `${timestamp}.${rawBody}`;
  const digest =
    "v0=" +
    crypto.createHmac("sha256", secret).update(message, "utf8").digest("hex");

  try {
    const a = Buffer.from(digest, "utf8");
    const b = Buffer.from(v0Part, "utf8");
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

/** Resolve raw body for signature verification */
async function resolveRawBodyString(steps) {
  const ev = steps.trigger.event;
  const b = ev.body;
  if (typeof b === "string") return b;
  if (b && typeof b === "object" && typeof b.raw_body_url === "string") {
    const r = await fetch(b.raw_body_url);
    return await r.text();
  }
  if (typeof ev.raw_body_url === "string") {
    const r = await fetch(ev.raw_body_url);
    return await r.text();
  }
  if (typeof ev.bodyRaw === "string") return ev.bodyRaw;
  return JSON.stringify(b);
}

/** ElevenLabs static egress IPs for IP allowlist fallback */
const ELEVENLABS_EGRESS_IPS = new Set([
  "34.67.146.145", "34.59.11.47", "35.204.38.71", "34.147.113.54",
  "35.185.187.110", "35.247.157.189", "34.77.234.246", "34.140.184.144",
  "34.93.26.174", "34.93.252.69",
]);

const NOTION_TEXT_CHUNK = 2000;
const BEDROCK_REGION = process.env.AWS_REGION || "us-east-1";
const BEDROCK_MODEL = process.env.BEDROCK_MODEL_ID || "anthropic.claude-3-sonnet-20240229-v1:0";

/** Format transcript from ElevenLabs turns array */
function formatTranscriptFromTurns(turns) {
  if (!Array.isArray(turns)) return "";
  return turns
    .map((t) => {
      const role = t.role === "user" ? "User" : "Agent";
      const msg = typeof t.message === "string" ? t.message.trim() : "";
      const toolCalls = Array.isArray(t.tool_calls)
        ? t.tool_calls.map((c) => `[${role} → ${c.tool_name || "tool"}]`).join("\n")
        : "";
      return [msg ? `${role}: ${msg}` : "", toolCalls].filter(Boolean).join("\n\n");
    })
    .filter(Boolean)
    .join("\n\n");
}

/** Notion rich_text segments (max 2000 chars each) */
function notionRichTextChunks(text) {
  const t = (text || "").slice(0, 180000);
  const chunks = [];
  for (let i = 0; i < t.length; i += NOTION_TEXT_CHUNK) {
    chunks.push({ text: { content: t.slice(i, i + NOTION_TEXT_CHUNK) } });
  }
  return chunks.length ? chunks : [{ text: { content: "" } }];
}

/** Page body blocks for transcript */
function paragraphBlocksForNotion(text) {
  const t = text || "";
  const blocks = [];
  for (let i = 0; i < t.length; i += NOTION_TEXT_CHUNK) {
    blocks.push({
      object: "block",
      type: "paragraph",
      paragraph: { rich_text: [{ type: "text", text: { content: t.slice(i, i + NOTION_TEXT_CHUNK) } }] },
    });
  }
  return blocks;
}

/** Append transcript as page body (Notion max 100 blocks per request) */
async function appendTranscriptBlocks(pageId, transcriptFull, headers) {
  const paras = paragraphBlocksForNotion(transcriptFull);
  const heading = {
    object: "block",
    type: "heading_2",
    heading_2: { rich_text: [{ type: "text", text: { content: "Full transcript" } }] },
  };
  const allBlocks = paras.length === 0
    ? [heading, { object: "block", type: "paragraph", paragraph: { rich_text: [{ type: "text", text: { content: "(no transcript text)" } }] } }]
    : [heading, ...paras];

  for (let i = 0; i < allBlocks.length; i += 100) {
    const batch = allBlocks.slice(i, i + 100);
    const r = await fetch(`https://api.notion.com/v1/blocks/${pageId}/children`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ children: batch }),
    });
    const j = await r.json();
    if (j.object === "error") throw new Error(JSON.stringify(j));
  }
}

/** Parse Bedrock response for TITLE and SUMMARY */
function parseTitleAndSummary(raw) {
  const text = (raw || "").trim();
  const m = text.match(/^TITLE:\s*(.+?)\s*\r?\n+\s*SUMMARY:\s*\r?\n([\s\S]*)$/is);
  if (m) {
    return {
      title: m[1].trim().replace(/\s+/g, " ").slice(0, 180),
      summary: m[2].trim(),
    };
  }
  return { title: null, summary: text };
}

/** Summarize transcript with AWS Bedrock (Claude) */
async function summarizeTranscriptWithBedrock(transcriptText, fallbackSummary) {
  const body = (transcriptText || "").trim() || fallbackSummary || "(no transcript text)";
  const client = new BedrockRuntimeClient({
    region: BEDROCK_REGION,
    credentials: {
      accessKeyId: process.env.AWS_ACCESS_KEY_ID,
      secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    },
  });

  const payload = {
    anthropic_version: "bedrock-2023-05-31",
    max_tokens: 2200,
    system: `You analyze a voice conversation transcript.

You MUST reply in exactly this format (no markdown code fences, no text before TITLE:):

TITLE: <short specific name for this chat, 3–10 words, Title Case>

SUMMARY:
<blank line>
<2–5 short paragraphs: main topics, decisions, names, dates, emotions worth recalling. Plain text.>`,
    messages: [{ role: "user", content: `Conversation transcript:\n\n${body.slice(0, 120000)}` }],
  };

  const command = new InvokeModelCommand({
    modelId: BEDROCK_MODEL,
    contentType: "application/json",
    accept: "application/json",
    body: JSON.stringify(payload),
  });

  const response = await client.send(command);
  const result = JSON.parse(new TextDecoder().decode(response.body));
  const raw = result.content?.[0]?.text?.trim() || "";
  const parsed = parseTitleAndSummary(raw);
  return {
    title: parsed.title,
    summary: parsed.summary || fallbackSummary || "No summary generated.",
  };
}

export default defineComponent({
  async run({ steps, $ }) {
    const token = process.env.NOTION_TOKEN;
    const sessionsDbId = process.env.NOTION_SESSIONS_DB_ID;
    const sigHeader = steps.trigger.event.headers?.["elevenlabs-signature"];
    const secret = process.env.ELEVENLABS_WEBHOOK_SECRET;
    const clientIp = steps.trigger.event.client_ip || "";

    const rawBody = await resolveRawBodyString(steps);

    // Signature verification
    const hmacOk = !secret || !sigHeader ? true : verifyElevenLabsSignature(rawBody, sigHeader, secret);
    let cryptoOk = hmacOk;
    let trustNote = !secret ? "no_secret" : !sigHeader ? "no_signature_header" : hmacOk ? "hmac" : "hmac_mismatch";

    if (!cryptoOk && ELEVENLABS_EGRESS_IPS.has(clientIp)) {
      cryptoOk = true;
      trustNote = "ip_allowlist_fallback";
    }

    if (secret && sigHeader && !cryptoOk) {
      await $.respond({ status: 401, body: { error: "Invalid signature" } });
      return;
    }

    let payload;
    try {
      payload = JSON.parse(rawBody);
    } catch {
      await $.respond({ status: 400, body: { error: "Body is not valid JSON" } });
      return;
    }

    // Handle Pipedream test event nesting
    if (payload.body && !payload.data && !payload.conversation_id) {
      payload = payload.body;
    }

    const root = payload.data ?? payload;
    const conversationId = root.conversation_id || root.id || payload.conversation_id || "unknown";
    const elSummary = root.analysis?.transcript_summary || root.analysis?.summary || payload.analysis?.transcript_summary || "";
    const elTitle = (root.analysis?.call_summary_title || payload.analysis?.call_summary_title || "").trim();

    const transcriptFull = typeof root.transcript === "string"
      ? root.transcript
      : formatTranscriptFromTurns(root.transcript);

    const startUnix = root.metadata?.start_time_unix_secs ?? root.metadata?.accepted_time_unix_secs;
    const startTime = startUnix
      ? new Date(Number(startUnix) * 1000).toISOString()
      : root.metadata?.start_time || payload.metadata?.start_time || new Date().toISOString();

    const date = new Date(startTime);
    const dateFallbackTitle = `${date.toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" })} Call`;

    const headers = {
      Authorization: `Bearer ${token}`,
      "Notion-Version": "2022-06-28",
      "Content-Type": "application/json",
    };

    // Generate summary with Bedrock (falls back to ElevenLabs summary)
    let summaryText, sessionTitleFromBedrock = null, bedrockNote = "ok";
    try {
      if (!process.env.AWS_ACCESS_KEY_ID || !process.env.AWS_SECRET_ACCESS_KEY) {
        throw new Error("Missing AWS credentials");
      }
      const out = await summarizeTranscriptWithBedrock(transcriptFull, elSummary);
      summaryText = out.summary;
      sessionTitleFromBedrock = out.title;
    } catch (e) {
      bedrockNote = String(e?.message || e);
      summaryText = elSummary || "Bedrock failed; no ElevenLabs summary available.";
    }

    const sessionName = sessionTitleFromBedrock || elTitle || dateFallbackTitle;

    // Create Notion page
    const response = await fetch("https://api.notion.com/v1/pages", {
      method: "POST",
      headers,
      body: JSON.stringify({
        parent: { database_id: sessionsDbId },
        // Customize property names to match YOUR Notion database
        properties: {
          Session: { title: [{ text: { content: sessionName.slice(0, 2000) } }] },
          Summary: { rich_text: notionRichTextChunks(summaryText) },
          Date: { date: { start: date.toISOString().split("T")[0] } },
          Compressed: { checkbox: false },
        },
      }),
    });

    const result = await response.json();

    if (result.object === "error") {
      console.error("Notion API error:", JSON.stringify(result, null, 2));
      await $.respond({
        status: 502,
        body: { success: false, notion_error: result, hint: "Check database property names." },
      });
      return;
    }

    // Append transcript as page content
    try {
      await appendTranscriptBlocks(result.id, transcriptFull, headers);
    } catch (e) {
      console.error("Transcript append error:", e);
      await $.respond({
        status: 502,
        body: { success: false, page_id: result.id, transcript_append_error: String(e?.message || e) },
      });
      return;
    }

    await $.respond({
      status: 200,
      body: {
        success: true,
        page_id: result.id,
        session: sessionName,
        conversation_id: conversationId,
        verification: trustNote,
        bedrock: bedrockNote,
      },
    });
  },
});
```

## Env vars

- `NOTION_TOKEN` — Notion integration token
- `NOTION_SESSIONS_DB_ID` — Database ID for session archive
- `ELEVENLABS_WEBHOOK_SECRET` — (optional) Webhook secret for signature verification
- `AWS_ACCESS_KEY_ID` — AWS credentials for Bedrock
- `AWS_SECRET_ACCESS_KEY` — AWS credentials for Bedrock
- `AWS_REGION` — (optional) Defaults to `us-east-1`
- `BEDROCK_MODEL_ID` — (optional) Defaults to `anthropic.claude-3-sonnet-20240229-v1:0`

## Notes

- If AWS credentials are not set, the workflow falls back to ElevenLabs' built-in summary
- The transcript is stored as page content (blocks), not as a property, to avoid Notion's 2000 char limit
- Signature verification is optional but recommended for production
