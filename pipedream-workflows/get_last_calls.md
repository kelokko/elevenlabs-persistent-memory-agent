# get_last_calls

Returns metadata for recent ElevenLabs conversations. Optional — useful if you want the agent to say "we talked 3 hours ago about..." rather than relying on saved memory alone.

## Implementation

Calls the ElevenLabs Conversational AI API `GET /v1/convai/conversations?agent_id=...&page_size=10` and returns a compact shape.

```js
export default defineComponent({
  async run({ steps, $ }) {
    const agentId = process.env.ELEVENLABS_AGENT_ID;
    const apiKey = process.env.ELEVENLABS_API_KEY;

    const res = await fetch(
      `https://api.elevenlabs.io/v1/convai/conversations?agent_id=${agentId}&page_size=10`,
      { headers: { "xi-api-key": apiKey } }
    );
    const data = await res.json();

    const calls = (data.conversations || []).map((c) => ({
      id: c.conversation_id,
      started_at: c.start_time_unix_secs,
      duration_secs: c.call_duration_secs,
      status: c.status,
    }));

    await $.respond({ status: 200, body: { calls } });
  },
});
```

## Env vars

- `ELEVENLABS_AGENT_ID`
- `ELEVENLABS_API_KEY`
