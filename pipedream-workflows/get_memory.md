# get_memory

Returns the last N session summaries from the memory database. Called at the start of every conversation.

## Trigger

HTTP webhook, no request body required.

## Implementation

Notion API query on the memory DB, sorted by `Date` descending, `page_size: 10`.

```js
export default defineComponent({
  // Optional: remove props if using NOTION_TOKEN env var instead of OAuth
  props: { notion: { type: "app", app: "notion" } },
  async run({ steps, $ }) {
    // Auth: use env var token OR Pipedream OAuth (env var takes precedence)
    const token = process.env.NOTION_TOKEN || this.notion?.$auth?.oauth_access_token;
    const dbId = process.env.NOTION_MEMORY_DB_ID;

    const res = await fetch(
      `https://api.notion.com/v1/databases/${dbId}/query`,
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

    // Customize these property names to match YOUR Notion database schema
    // Common variations: "Session" vs "Entry Title", "Summary" vs "Entry Body"
    const memories = (data.results || []).map((row) => {
      const props = row.properties || {};
      return {
        session: props.Session?.title?.[0]?.plain_text || "",
        summary:
          props.Summary?.rich_text?.map((t) => t.plain_text).join("") || "",
        topics: props.Topics?.multi_select?.map((t) => t.name) || [],
        date: props.Date?.date?.start || null,
      };
    });

    await $.respond({
      status: 200,
      headers: { "Content-Type": "application/json" },
      body: { memories, count: memories.length },
    });
  },
});
```

## Env vars

- `NOTION_MEMORY_DB_ID` — the Notion database ID for session summaries
- `NOTION_TOKEN` — (optional) Notion integration token. If set, OAuth is not required.

## Customization

If your Notion database uses different property names (e.g., `Entry Title` instead of `Session`), update the property names in the code where indicated.
