# search_web

Performs a web search using OpenAI's responses API with web-search tool enabled, returning a synthesized answer with citations. Lets the agent answer current-events / live-info questions without a separate search API.

## Request body

```json
{ "query": "what's the current price of natural gas in Europe" }
```

## Test event

When testing in Pipedream, use this body:

```json
{
  "body": {
    "query": "current weather in Helsinki"
  }
}
```

## Implementation

```js
export default defineComponent({
  async run({ steps, $ }) {
    // Handle Pipedream test event nesting (body can be nested as body.body)
    const rawBody = steps.trigger.event.body || {};
    const body = rawBody.body || rawBody;
    const query = body.query || steps.trigger.event.query?.query;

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

    // Log errors for debugging
    if (!res.ok) {
      console.error("OpenAI API error:", JSON.stringify(data, null, 2));
      await $.respond({ status: 500, body: { error: data.error?.message || "OpenAI API error" } });
      return;
    }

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

- `OPENAI_API_KEY` — your OpenAI API key
