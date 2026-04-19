# Pipedream Workflows

Each file in this directory corresponds to a Pipedream workflow that backs one ElevenLabs custom tool.

## Deploy pattern

For every workflow:

1. In Pipedream, create a new workflow with an **HTTP / Webhook** trigger.
2. Add a **Node.js code step**.
3. **Authentication options:**
   - **Option A (OAuth):** Connect your Notion account via Pipedream's UI (click "Connect Notion" on the code step)
   - **Option B (API Token):** Set `NOTION_TOKEN` env var with your Notion integration token (no OAuth needed)
   
   If `NOTION_TOKEN` is set, it takes precedence over OAuth. This is useful for sharing setups or when Pipedream's OAuth doesn't work for your use case.
4. Paste the code from the corresponding file.
5. Deploy and copy the webhook URL.
6. Put the URL in `elevenlabs-config/tools.template.json`.

## Workflow inventory

| Workflow                    | Purpose                                                               |
|-----------------------------|-----------------------------------------------------------------------|
| `get_memory.md`             | Return last N session summaries from the memory DB                    |
| `save_memory.md`            | Append a new session summary to the memory DB                         |
| `get_tasks.md`              | Return open tasks from the tasks DB                                   |
| `add_task.md`               | Create a row in the tasks DB                                          |
| `update_task.md`            | Update status/priority/fields of a task                               |
| `search_notion.js`          | 2-layer Notion search (title + content-level across configured DBs)   |
| `read_page.md`              | Fetch block content of a specific Notion page by ID                   |
| `create_page.md`            | Create a standalone Notion page                                       |
| `edit_page.md`              | Append content or edit an existing page                               |
| `search_web.md`             | OpenAI-backed web search for in-conversation queries                  |
| `get_last_calls.md`         | Return recent sessions from Notion archive (with summaries)           |
| `post_call_save.md`         | Post-call webhook: save transcripts with AI summaries to Notion       |
| `compress_memory.md`        | (Optional) periodic higher-order compression of older summaries       |
| `read_page_by_title.md`     | Title-based lookup wrapper around the native Notion search API        |

## Environment Variables

Set these in **Pipedream project settings** (Settings → Environment Variables), NOT in code.

### Required

| Variable | Used by | Description |
|----------|---------|-------------|
| `NOTION_MEMORY_DB_ID` | get_memory, save_memory | Database ID for session summaries |
| `NOTION_TASKS_DB_ID` | add_task, get_tasks, update_task | Database ID for tasks |

### Recommended

| Variable | Used by | Description |
|----------|---------|-------------|
| `NOTION_TOKEN` | All Notion workflows | Notion integration token (alternative to OAuth) |
| `NOTION_SESSIONS_DB_ID` | post_call_save, get_last_calls | Database ID for full session archive |
| `NOTION_PARENT_PAGE_ID` | create_page | Default parent page for new pages |

### For search_notion

| Variable | Used by | Description |
|----------|---------|-------------|
| `NOTION_SEARCHABLE_DBS` | search_notion | JSON array of databases to search. Example: |

```json
[
  { "id": "<db-id>", "titleProp": "Session", "textProps": ["Summary"], "label": "memory" },
  { "id": "<db-id>", "titleProp": "Task name", "textProps": ["Description"], "label": "tasks" }
]
```

### For search_web

| Variable | Used by | Description |
|----------|---------|-------------|
| `OPENAI_API_KEY` | search_web | OpenAI API key for web search |

### For post_call_save (optional)

| Variable | Used by | Description |
|----------|---------|-------------|
| `AWS_ACCESS_KEY_ID` | post_call_save | AWS credentials for Bedrock summarization |
| `AWS_SECRET_ACCESS_KEY` | post_call_save | AWS credentials for Bedrock summarization |
| `AWS_REGION` | post_call_save | AWS region (default: `us-east-1`) |
| `BEDROCK_MODEL_ID` | post_call_save | Bedrock model (default: `anthropic.claude-3-sonnet-20240229-v1:0`) |
| `ELEVENLABS_WEBHOOK_SECRET` | post_call_save | Webhook secret for signature verification |

## Testing workflows

Each workflow `.md` file includes a **Test event** section with a sample body you can use in Pipedream's "Generate Test Event" feature.

**Important:** Pipedream's test events wrap your body in an extra `body` object. All workflows handle this automatically:

```js
const rawBody = steps.trigger.event.body || {};
const body = rawBody.body || rawBody;  // Handles nesting
```

## Customizing property names

Your Notion databases may use different property names than the defaults in these workflows. Common variations:

| Default in code | Your database might use |
|-----------------|------------------------|
| `Session` | `Entry Title`, `Name`, `Title` |
| `Summary` | `Entry Body`, `Content`, `Notes` |
| `Task name` | `Name`, `Title`, `Task` |
| `Status` | Check your status options: `Inbox`, `Not started`, `In progress`, etc. |

Update the property names in the workflow code to match your database schema.

## Why so many small workflows

Each custom tool in ElevenLabs is one webhook. One webhook = one Pipedream workflow. Tools are intentionally narrow-purpose so the LLM picks the right one without a meta-router.

## Latency note

Each tool call adds ~300–800ms round-trip. The system prompt tells the agent to acknowledge ("let me look that up") while tools run so the latency is covered conversationally.
