# Architecture Notes

Design choices and trade-offs behind this voice agent.

## The core problem

ElevenLabs Conversational AI agents are **stateless between sessions**. Every call starts cold. For a voice agent used daily (walks, between meetings, thinking out loud), session isolation is the single biggest UX gap — more than latency, more than voice quality, more than any individual model's capabilities.

The question this repo answers: **how do you give an ElevenLabs agent persistent memory without standing up your own backend?**

## Why Pipedream as the backend

Three reasons:

1. **Webhook-first by design.** ElevenLabs custom tools are webhooks. Pipedream workflows expose HTTP endpoints natively. No Express server, no Cloud Function cold-start config, no container.
2. **First-class integrations.** Pipedream ships with OAuth-ready Notion, OpenAI, and 2000+ other app integrations. The Notion auth token rotation is handled for you.
3. **Free tier is genuinely usable** for personal/prototype scale. Payed tiers are reasonable if usage grows.

The trade-off: you don't own the runtime. If Pipedream breaks, the agent loses its tools. For a personal assistant that's fine; for a production product you'd port the workflows to your own compute.

## Why Notion as the memory store

- **The user's data stays in their own workspace.** No "our memory database" with your conversations on our servers.
- **Memory is browsable and editable.** Every saved summary is a row in a Notion database the user can open, correct, delete, or annotate. The agent's memory is legible to the human.
- **Notion's database model is a good fit for summaries.** Sessions have a name, date, summary, topics. Relational structure comes for free.

The trade-off: Notion's search API is **slow and incomplete** — particularly bad at finding content inside database rows. That's why the `search_notion` workflow does a two-layer search (see below).

## Two-layer Notion search

`pipedream-workflows/search_notion.js` does not rely on Notion's native `/v1/search` alone. It:

1. Fires the native search API (catches page titles and top-level pages)
2. **In parallel**, queries each of the user's configured databases with a keyword-based rich_text filter (catches content inside database rows that native search misses)
3. Merges, deduplicates, scores by match type and recency, and returns the top N with snippets

Result: queries like "what did I decide about X last week?" actually find the Monday meeting notes DB entry, not just the page titled "X". 2-3x recall improvement on content queries.

Databases to search are configured via the `NOTION_SEARCHABLE_DBS` env var as JSON. The workflow falls back to native-only if that's unset.

## Text continuation via Bedrock

When a voice call ends, the transcript is saved locally. The user can reopen that conversation in text mode and continue — same model (Claude via Bedrock), same system prompt behavior, different medium.

The implementation (`voice-agent-app/lib/bedrockChat.ts`) feeds the voice transcript as Claude's `messages` history. The system prompt tells the model "you said those things in voice mode, continue from there." Works well because Claude can seamlessly switch between conversational styles when instructed.

Why Bedrock instead of calling Anthropic or OpenAI directly? Practical reasons: Bedrock inference profiles give you regional data residency (EU in our case), AWS credential management if you're already on AWS, and price parity with direct Anthropic API. No meaningful quality difference.

## What's NOT here

Things this repo deliberately doesn't include:

- **Server-side user account system.** Single-user by design. Bring your own Notion.
- **Conversation history in the cloud.** Transcripts are stored on-device via AsyncStorage. No cloud sync of conversation content.
- **Voice cloning or TTS customization.** Uses ElevenLabs' default agent voice; swap in the ElevenLabs dashboard if needed.
- **Multi-turn tool orchestration beyond what ElevenLabs provides.** The agent decides which tool to call per turn; no agentic multi-step tool chains beyond that.

## Known trade-offs

- **Tool-call latency.** Each webhook round-trip to Pipedream adds ~300-800ms. For `search_notion` with multiple parallel DB queries, worst case is ~2s. The agent acknowledges mid-call ("let me look that up") to cover it.
- **Notion rate limits.** Heavy parallel DB querying can hit Notion's 3 req/sec per integration limit. The current implementation doesn't throttle; fine for personal use, would need queue for multi-user.
- **Memory compression is naive.** Summaries accumulate linearly. A production version would periodically compress older summaries into higher-level digests. The `compress_memory` workflow stub is a placeholder for this.
