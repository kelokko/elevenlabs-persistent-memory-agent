# edit_page

Appends content to an existing Notion page.

## Request body

```json
{ "page_id": "<notion-page-id>", "content": "Text to append, can include\n\nmultiple paragraphs." }
```

## Implementation

```js
export default defineComponent({
  props: { notion: { type: "app", app: "notion" } },
  async run({ steps, $ }) {
    const { page_id, content = "" } = steps.trigger.event.body || {};
    if (!page_id) {
      await $.respond({ status: 400, body: { error: "page_id required" } });
      return;
    }

    const blocks = content
      .split(/\n\n+/)
      .filter((p) => p.trim())
      .map((para) => ({
        object: "block",
        type: "paragraph",
        paragraph: { rich_text: [{ text: { content: para.slice(0, 2000) } }] },
      }));

    const res = await fetch(
      `https://api.notion.com/v1/blocks/${page_id}/children`,
      {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${this.notion.$auth.oauth_access_token}`,
          "Notion-Version": "2022-06-28",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ children: blocks }),
      }
    );

    await $.respond({ status: res.ok ? 200 : 500, body: { ok: res.ok } });
  },
});
```
