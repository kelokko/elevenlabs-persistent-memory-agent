# Pipedream Workflows

Each file in this directory corresponds to a Pipedream workflow that backs one ElevenLabs custom tool.

## Deploy pattern

For every workflow:

1. In Pipedream, create a new workflow with an **HTTP / Webhook** trigger.
2. Add a **Node.js code step** connected to your **Notion** account (and **OpenAI** for `search_web`).
3. Paste the code from the corresponding file, or follow the notes in the `.md` if no `.js` is provided (the simpler workflows are described as "Notion API call + light transformation" rather than shipped as code).
4. Deploy and copy the webhook URL.
5. Put the URL in `elevenlabs-config/tools.template.json` (copy to `tools.json` and keep `tools.json` out of git — it's effectively a credential file).

## Workflow inventory

| Workflow                    | Purpose                                                               |
|-----------------------------|-----------------------------------------------------------------------|
| `search_notion.js`          | 2-layer Notion search (title + content-level across configured DBs)   |
| `read_page.md`              | Fetch block content of a specific Notion page by ID                   |
| `get_memory.md`             | Return last N session summaries from the memory DB                    |
| `save_memory.md`            | Append a new session summary to the memory DB                         |
| `compress_memory.md`        | (Optional) periodic higher-order compression of older summaries       |
| `add_task.md`               | Create a row in the tasks DB                                          |
| `get_tasks.md`              | Return open tasks from the tasks DB                                   |
| `update_task.md`            | Update status/priority/fields of a task                               |
| `read_page_by_title.md`     | Title-based lookup wrapper around the native Notion search API        |
| `create_page.md`            | Create a standalone Notion page                                       |
| `edit_page.md`              | Append content or edit an existing page                               |
| `search_web.md`             | OpenAI-backed web search for in-conversation queries                  |
| `get_last_calls.md`         | Pull recent ElevenLabs conversation metadata                          |

## Env vars the workflows expect

Set in the Pipedream project settings (NOT in code):

- `NOTION_SEARCHABLE_DBS` — JSON array for `search_notion`. See root `.env.example`.
- `NOTION_MEMORY_DB_ID`, `NOTION_TASKS_DB_ID`, `NOTION_DIARY_DB_ID`, `NOTION_CHAT_ARCHIVE_DB_ID` — individual DB IDs referenced by the simpler workflows.
- `OPENAI_API_KEY` — for `search_web`.

## Why so many small workflows

Each custom tool in ElevenLabs is one webhook. One webhook = one Pipedream workflow. Tools are intentionally narrow-purpose so the LLM picks the right one without a meta-router.

## Latency note

Each tool call adds ~300€“800ms round-trip. The system prompt tells the agent to acknowledge ("let me look that up") while tools run so the latency is covered conversationally.
