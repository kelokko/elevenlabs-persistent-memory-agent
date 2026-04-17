# read_page_by_title

Convenience wrapper that finds a page by title (using Notion's native search) and returns its content in one call. Equivalent to calling `search_notion` then `read_page`, but avoids the round-trip.

## Request body

```json
{ "title": "Meeting 2026-04-14" }
```

## Implementation

1. `POST /v1/search` with `{ query: title, filter: { property: "object", value: "page" } }`.
2. Pick the top result whose title matches (exact or contains).
3. Fetch its block children, extract text (same logic as `read_page.md`).
4. Return `{ content, page_id, url, title }`.

Errors: if multiple pages match, return the top 3 titles and ask the caller to disambiguate.
