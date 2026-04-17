# get_tasks

Returns open tasks from the tasks database.

## Implementation

Query the tasks DB filtered by `Status != "Done"`, sorted by priority then date. Return `name`, `description`, `priority`, `status`, `url`.

```js
export default defineComponent({
  props: { notion: { type: "app", app: "notion" } },
  async run({ steps, $ }) {
    const res = await fetch(
      `https://api.notion.com/v1/databases/${process.env.NOTION_TASKS_DB_ID}/query`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.notion.$auth.oauth_access_token}`,
          "Notion-Version": "2022-06-28",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          filter: { property: "Status", status: { does_not_equal: "Done" } },
          page_size: 25,
        }),
      }
    );
    const data = await res.json();

    const tasks = (data.results || []).map((row) => {
      const p = row.properties || {};
      return {
        id: row.id,
        name: p["Task name"]?.title?.[0]?.plain_text || "",
        description: p.Description?.rich_text?.map((t) => t.plain_text).join("") || "",
        priority: p.Priority?.select?.name || null,
        status: p.Status?.status?.name || null,
        url: row.url,
      };
    });

    await $.respond({ status: 200, body: { tasks, count: tasks.length } });
  },
});
```

## Env vars

- `NOTION_TASKS_DB_ID`
