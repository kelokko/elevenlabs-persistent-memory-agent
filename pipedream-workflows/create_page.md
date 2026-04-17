# create_page

Creates a standalone Notion page (not a row in a database) with optional content.

## Request body

```json
{
  "title": "Ideas to explore",
  "content": "Some notes in markdown-ish paragraphs.",
  "parent_page_id": "<optional-parent-page-id>"
}
```

If `parent_page_id` is omitted, the page is created at the workspace root.

## Implementation

```js
export default defineComponent({
  props: { notion: { type: "app", app: "notion" } },
  async run({ steps, $ }) {
    const { title, content = "", parent_page_id } = steps.trigger.event.body || {};

    const parent = parent_page_id
      ? { page_id: parent_page_id }
      : { workspace: true };

    const children = content
      .split(/\n\n+/)
      .filter((p) => p.trim())
      .map((para) => ({
        object: "block",
        type: "paragraph",
        paragraph: { rich_text: [{ text: { content: para.slice(0, 2000) } }] },
      }));

    const res = await fetch("https://api.notion.com/v1/pages", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.notion.$auth.oauth_access_token}`,
        "Notion-Version": "2022-06-28",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        parent,
        properties: {
          title: { title: [{ text: { content: title || "Untitled" } }] },
        },
        children,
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
