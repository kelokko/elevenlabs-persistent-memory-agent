# read_page

Fetches block content of a specific Notion page.

## Request body

```json
{ "page_id": "<32-char-notion-id>" }
```

## Implementation

Call `GET /v1/blocks/{page_id}/children?page_size=100`, extract `rich_text` from each block type, concatenate into a readable string. Optionally follow child blocks recursively (the ElevenLabs agent usually only needs the top-level content).

```js
export default defineComponent({
  props: { notion: { type: "app", app: "notion" } },
  async run({ steps, $ }) {
    const pageId =
      steps.trigger.event.body?.page_id ||
      steps.trigger.event.query?.page_id;

    if (!pageId) {
      await $.respond({ status: 400, body: { error: "page_id required" } });
      return;
    }

    const headers = {
      Authorization: `Bearer ${this.notion.$auth.oauth_access_token}`,
      "Notion-Version": "2022-06-28",
    };

    const res = await fetch(
      `https://api.notion.com/v1/blocks/${pageId}/children?page_size=100`,
      { headers }
    );
    const data = await res.json();

    const textTypes = [
      "paragraph",
      "heading_1",
      "heading_2",
      "heading_3",
      "bulleted_list_item",
      "numbered_list_item",
      "callout",
      "quote",
      "toggle",
    ];

    const content = (data.results || [])
      .filter((b) => textTypes.includes(b.type))
      .map((b) => b[b.type]?.rich_text?.map((t) => t.plain_text).join("") || "")
      .filter(Boolean)
      .join("\n\n");

    await $.respond({
      status: 200,
      body: { content, page_id: pageId, block_count: data.results?.length || 0 },
    });
  },
});
```
