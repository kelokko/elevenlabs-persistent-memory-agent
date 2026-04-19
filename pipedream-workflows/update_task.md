# update_task

Updates status, priority, or description of an existing task.

## Request body

```json
{ "task_id": "<notion-page-id>", "status": "Done" }
```

Any of `status`, `priority`, `description`, `name` can be included.

**Note:** The `status` value must match one of your Notion database's Status options. Common values: `Inbox`, `Not started`, `Now`, `Next`, `Waiting`, `Done`.

## Test event

When testing in Pipedream, use this body (replace `task_id` with a real task ID from `get_tasks`):

```json
{
  "body": {
    "task_id": "347f28cf-2b67-8141-818f-fbfdd8adc94c",
    "status": "Done"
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
    const { task_id, status, priority, description, name } = body;

    if (!task_id) {
      await $.respond({ status: 400, body: { error: "task_id required" } });
      return;
    }

    const properties = {};
    if (status) properties.Status = { status: { name: status } };
    if (priority) properties.Priority = { select: { name: priority } };
    if (description)
      properties.Description = {
        rich_text: [{ text: { content: description } }],
      };
    if (name) properties["Task name"] = { title: [{ text: { content: name } }] };

    const res = await fetch(`https://api.notion.com/v1/pages/${task_id}`, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${token}`,
        "Notion-Version": "2022-06-28",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ properties }),
    });

    const data = await res.json();

    // Log errors for debugging
    if (!res.ok) {
      console.error("Notion API error:", JSON.stringify(data, null, 2));
    }

    await $.respond({ status: res.ok ? 200 : 500, body: { ok: res.ok } });
  },
});
```

## Env vars

- `NOTION_TOKEN` — (optional) Notion integration token. If set, OAuth is not required.
