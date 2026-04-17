# search_web

Performs a web search using OpenAI's responses API with web-search tool enabled, returning a synthesized answer with citations. Lets the agent answer current-events / live-info questions without a separate search API.

## Request body

```json
{ "query": "what's the current price of natural gas in Europe" }
```

## Implementation

```js
export default defineComponent({
  async run({ steps, $ }) {
    const query =
      steps.trigger.event.body?.query ||
      steps.trigger.event.query?.query;

    if (!query) {
      await $.respond({ status: 400, body: { error: "query required" } });
      return;
    }

    const res = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.OPENAI_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-4.1-mini",
        tools: [{ type: "web_search_preview" }],
        input: query,
      }),
    });

    const data = await res.json();
    const answer =
      data.output_text ||
      data.output
        ?.flatMap((item) => item.content || [])
        ?.map((c) => c.text)
        ?.filter(Boolean)
        ?.join("\n") ||
      "";

    await $.respond({ status: 200, body: { answer, query } });
  },
});
```

## Env vars

- `OPENAI_API_KEY`
