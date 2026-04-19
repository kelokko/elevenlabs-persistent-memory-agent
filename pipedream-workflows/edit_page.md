# edit_page

Appends content to an existing Notion page.

## Request body

```json
{ "page_id": "<notion-page-id>", "content": "Text to append, can include\n\nmultiple paragraphs." }
```

## Test event

When testing in Pipedream, use this body (replace with a real page ID):

```json
{
  "body": {
    "page_id": "347f28cf-2b67-8192-a34d-f5ac470aeb2b",
    "content": "Appending this content.\n\nAnd this second paragraph."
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
    const { page_id, content = "" } = body;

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
          Authorization: `Bearer ${token}`,
          "Notion-Version": "2022-06-28",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ children: blocks }),
      }
    );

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
