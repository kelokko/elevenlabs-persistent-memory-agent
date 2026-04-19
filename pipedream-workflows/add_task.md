# add_task

Creates a new row in the tasks database.

## Request body

```json
{
  "name": "Follow up with client on proposal",
  "description": "Send revised version by Friday.",
  "priority": "High",
  "status": "Inbox"
}
```

**Note:** The `status` value must match one of your Notion database's Status options. Common values include `Inbox`, `Not started`, `Now`, `Next`, `Waiting`, `Done`. Check your database schema.

## Test event

When testing in Pipedream, use this body:

```json
{
  "body": {
    "name": "Test task from Pipedream",
    "description": "This is a test task to verify the workflow.",
    "priority": "Medium"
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

    // Handle Pipedream test event nesting (body can be nested as body.body)
    const rawBody = steps.trigger.event.body || {};
    const body = rawBody.body || rawBody;
    
    // Default status should match YOUR Notion database's Status options
    // Common options: "Inbox", "Not started", "Now", "Next", "Waiting", "Done"
    const { name, description = "", priority = "Medium", status = "Inbox" } = body;

    const res = await fetch("https://api.notion.com/v1/pages", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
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

    // Log errors for debugging
    if (!res.ok) {
      console.error("Notion API error:", JSON.stringify(data, null, 2));
    }

    await $.respond({ status: res.ok ? 200 : 500, body: { ok: res.ok, id: data.id } });
  },
});
```

## Env vars

- `NOTION_TASKS_DB_ID` — the Notion database ID for tasks
- `NOTION_TOKEN` — (optional) Notion integration token. If set, OAuth is not required.
