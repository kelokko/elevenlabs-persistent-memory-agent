# add_task

Creates a new row in the tasks database.

## Request body

```json
{
  "name": "Follow up with client on proposal",
  "description": "Send revised version by Friday.",
  "priority": "High",
  "status": "Not started"
}
```

## Implementation

```js
export default defineComponent({
  props: { notion: { type: "app", app: "notion" } },
  async run({ steps, $ }) {
    const body = steps.trigger.event.body || {};
    const { name, description = "", priority = "Medium", status = "Not started" } = body;

    const res = await fetch("https://api.notion.com/v1/pages", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.notion.$auth.oauth_access_token}`,
        "Notion-Version": "2022-06-28",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        parent: { database_id: process.env.NOTION_TASKS_DB_ID },
        properties: {
          "Task name": { title: [{ text: { content: name } }] },
          Description: { rich_text: [{ text: { content: description } }] },
          Priority: { select: { name: priority } },
          Status: { status: { name: status } },
        },
      }),
    });

    const data = await res.json();
    await $.respond({ status: res.ok ? 200 : 500, body: { ok: res.ok, id: data.id } });
  },
});
```

## Env vars

- `NOTION_TASKS_DB_ID`
