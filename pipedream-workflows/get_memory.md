# get_memory

Returns the last N session summaries from the memory database. Called at the start of every conversation.

## Trigger

HTTP webhook, no request body required.

## Implementation

Notion API query on the memory DB, sorted by `Date` descending, `page_size: 10`.

```js
export default defineComponent({
  props: { notion: { type: "app", app: "notion" } },
  async run({ steps, $ }) {
    const dbId = process.env.NOTION_MEMORY_DB_ID;
    const res = await fetch(
      `https://api.notion.com/v1/databases/${dbId}/query`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.notion.$auth.oauth_access_token}`,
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

- `NOTION_MEMORY_DB_ID` — the Notion database ID for session summaries.
