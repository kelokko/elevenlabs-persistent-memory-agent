# save_memory

Appends a new session summary row to the memory database. Called when the user says goodbye.

## Request body

```json
{
  "session_name": "Monday Morning Walk",
  "summary": "Discussed X, decided Y, action item Z.",
  "topics": ["work", "planning"]
}
```

## Test event

When testing in Pipedream, use this body:

```json
{
  "body": {
    "session_name": "Test Session - Sunday check-in",
    "summary": "Testing the save_memory workflow. Discussed weekend plans.",
    "topics": ["test", "planning"]
  }
}
```

## Implementation

```js
export default defineComponent({
  // Optional: remove props if using NOTION_TOKEN env var instead of OAuth
  props: { notion: { type: "app", app: "notion" } },
  async run({ steps, $ }) {
    // Auth: use env var token OR Pipedream OAuth (env var takes precedence)
    const token = process.env.NOTION_TOKEN || this.notion?.$auth?.oauth_access_token;
    const dbId = process.env.NOTION_MEMORY_DB_ID;

    // Handle Pipedream test event nesting (body can be nested as body.body)
    const rawBody = steps.trigger.event.body || {};
    const body = rawBody.body || rawBody;
    const { session_name, summary, topics = [] } = body;

    const today = new Date().toISOString().slice(0, 10);

    const res = await fetch("https://api.notion.com/v1/pages", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Notion-Version": "2022-06-28",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        parent: { database_id: dbId },
        // Customize these property names to match YOUR Notion database schema
        // Common variations: "Session" vs "Entry Title", "Summary" vs "Entry Body"
        properties: {
          Session: { title: [{ text: { content: session_name || "Session" } }] },
          Summary: { rich_text: [{ text: { content: summary || "" } }] },
          Topics: { multi_select: topics.map((name) => ({ name })) },
          Date: { date: { start: today } },
        },
      }),
    });

    const data = await res.json();

    // Log errors for debugging
    if (!res.ok) {
      console.error("Notion API error:", JSON.stringify(data, null, 2));
    }

    await $.respond({
      status: res.ok ? 200 : 500,
      body: { ok: res.ok, id: data.id, url: data.url },
    });
  },
});
```

## Env vars

- `NOTION_MEMORY_DB_ID` — the Notion database ID for session summaries
- `NOTION_TOKEN` — (optional) Notion integration token. If set, OAuth is not required.

## Customization

If your Notion database uses different property names (e.g., `Entry Title` instead of `Session`, `Entry Body` instead of `Summary`), update the property names in the code where indicated.
