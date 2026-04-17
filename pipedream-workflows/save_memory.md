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

## Implementation

```js
export default defineComponent({
  props: { notion: { type: "app", app: "notion" } },
  async run({ steps, $ }) {
    const body = steps.trigger.event.body || {};
    const { session_name, summary, topics = [] } = body;

    const dbId = process.env.NOTION_MEMORY_DB_ID;
    const today = new Date().toISOString().slice(0, 10);

    const res = await fetch("https://api.notion.com/v1/pages", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.notion.$auth.oauth_access_token}`,
        "Notion-Version": "2022-06-28",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        parent: { database_id: dbId },
        properties: {
          Session: { title: [{ text: { content: session_name || "Session" } }] },
          Summary: { rich_text: [{ text: { content: summary || "" } }] },
          Topics: { multi_select: topics.map((name) => ({ name })) },
          Date: { date: { start: today } },
        },
      }),
    });

    const data = await res.json();

    await $.respond({
      status: res.ok ? 200 : 500,
      body: { ok: res.ok, id: data.id, url: data.url },
    });
  },
});
```

## Env vars

- `NOTION_MEMORY_DB_ID`
