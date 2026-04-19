# get_last_calls

Returns recent conversation sessions from the Notion session archive. Useful if you want the agent to say "we talked yesterday about..." with actual summaries and dates.

This queries the same database that `post_call_save` writes to, giving you richer context than the basic ElevenLabs API metadata.

## Trigger

HTTP webhook, no request body required.

## Implementation

Queries the Notion session archive database, returning the last 10 sessions with their summaries.

```js
export default defineComponent({
  // Optional: remove props if using NOTION_TOKEN env var instead of OAuth
  props: { notion: { type: "app", app: "notion" } },
  async run({ steps, $ }) {
    // Auth: use env var token OR Pipedream OAuth (env var takes precedence)
    const token = process.env.NOTION_TOKEN || this.notion?.$auth?.oauth_access_token;
    const sessionsDbId = process.env.NOTION_SESSIONS_DB_ID;

    const res = await fetch(
      `https://api.notion.com/v1/databases/${sessionsDbId}/query`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Notion-Version": "2022-06-28",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          sorts: [{ property: "Date", direction: "descending" }],
          page_size: 10,
        }),
      }
    );
    const data = await res.json();

    // Log errors for debugging
    if (!res.ok) {
      console.error("Notion API error:", JSON.stringify(data, null, 2));
      await $.respond({ status: 500, body: { error: data.message || "Notion API error" } });
      return;
    }

    // Customize property names to match YOUR Notion database
    const calls = (data.results || []).map((row) => {
      const p = row.properties || {};
      return {
        id: row.id,
        session: p.Session?.title?.[0]?.plain_text || "",
        summary: p.Summary?.rich_text?.map((t) => t.plain_text).join("") || "",
        date: p.Date?.date?.start || null,
        url: row.url,
      };
    });

    await $.respond({
      status: 200,
      headers: { "Content-Type": "application/json" },
      body: { calls, count: calls.length },
    });
  },
});
```

## Env vars

- `NOTION_SESSIONS_DB_ID` — Database ID for session archive (same as `post_call_save` uses)
- `NOTION_TOKEN` — (optional) Notion integration token. If set, OAuth is not required.

## Note

This workflow queries Notion instead of the ElevenLabs API. This approach gives you:
- Full conversation summaries (not just metadata)
- AI-generated session titles
- Data that lives in your own workspace

If you prefer the original ElevenLabs API approach, you can still use:

```js
const res = await fetch(
  `https://api.elevenlabs.io/v1/convai/conversations?agent_id=${process.env.ELEVENLABS_AGENT_ID}&page_size=10`,
  { headers: { "xi-api-key": process.env.ELEVENLABS_API_KEY } }
);
```

This returns basic metadata (conversation_id, start_time, duration, status) but no summaries.
