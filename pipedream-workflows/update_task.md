# update_task

Updates status, priority, or description of an existing task.

## Request body

```json
{ "task_id": "<notion-page-id>", "status": "Done" }
```

Any of `status`, `priority`, `description`, `name` can be included.

## Implementation

```js
export default defineComponent({
  props: { notion: { type: "app", app: "notion" } },
  async run({ steps, $ }) {
    const { task_id, status, priority, description, name } =
      steps.trigger.event.body || {};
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
        Authorization: `Bearer ${this.notion.$auth.oauth_access_token}`,
        "Notion-Version": "2022-06-28",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ properties }),
    });

    await $.respond({ status: res.ok ? 200 : 500, body: { ok: res.ok } });
  },
});
```
