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

If `parent_page_id` is omitted, uses `NOTION_PARENT_PAGE_ID` from env vars. If that's also not set, creates at workspace root.

## Test event

When testing in Pipedream, use this body:

```json
{
  "body": {
    "title": "Test page from Pipedream",
    "content": "This is a test page.\n\nIt has multiple paragraphs."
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
    const { title, content = "", parent_page_id } = body;

    // Use provided parent_page_id, fall back to env var, then workspace root
    const parentId = parent_page_id || process.env.NOTION_PARENT_PAGE_ID;
    const parent = parentId
      ? { page_id: parentId }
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
        Authorization: `Bearer ${token}`,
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

    // Log errors for debugging
    if (!res.ok) {
      console.error("Notion API error:", JSON.stringify(data, null, 2));
    }

    await $.respond({
      status: res.ok ? 200 : 500,
      body: { ok: res.ok, id: data.id, url: data.url },
    });
  },
});
```

## Env vars

- `NOTION_TOKEN` — (optional) Notion integration token. If set, OAuth is not required.
- `NOTION_PARENT_PAGE_ID` — (optional) Default parent page for new pages.
