# Setup Guide

End-to-end deploy in ~1-2 hours. The bulk is Pipedream workflow wiring.

## Prerequisites

- **Notion account** with a workspace you want the agent to read/write
- **Pipedream account** (free tier is fine)
- **ElevenLabs account** with access to Conversational AI agents
- **AWS account with Bedrock enabled** (optional, only for text-mode continuation)
- **Node 20+** and **Xcode** (only if you want to build the iOS app)

## 1. Set up Notion databases

Create four databases in your Notion workspace:

### a) Memory / session archive
| Property     | Type          |
|--------------|---------------|
| Session      | Title         |
| Summary      | Rich text     |
| Topics       | Multi-select  |
| Date         | Date          |

### b) Tasks
| Property     | Type          |
|--------------|---------------|
| Task name    | Title         |
| Description  | Rich text     |
| Status       | Status        |
| Priority     | Select        |

### c) Diary / notes (optional, for content search)
| Property     | Type          |
|--------------|---------------|
| Entry Title  | Title         |
| Entry Body   | Rich text     |
| Date         | Date          |

### d) Chat archive (optional, stores text-mode continuations)
| Property     | Type          |
|--------------|---------------|
| Chat Title   | Title         |
| Summary      | Rich text     |
| Date         | Date          |

For each database, open it, click the `...` menu ? `Copy link`, and keep the 32-char DB ID from the URL. You'll need these in step 3.

## 2. Deploy Pipedream workflows

For each workflow in `pipedream-workflows/`, create a new HTTP-triggered workflow in Pipedream:

1. **Trigger:** New HTTP / Webhook Requests (default endpoint, POST)
2. **Action:** Add a Node.js code step, paste in the code from the corresponding `.md` or `.js` file
3. **Authentication:** Choose one:
   - **Option A (OAuth):** Click "Connect Notion" on the code step to use Pipedream's built-in OAuth
   - **Option B (API Token):** Set `NOTION_TOKEN` env var with your Notion integration token (go to [notion.so/my-integrations](https://notion.so/my-integrations) → New integration → Copy token). If `NOTION_TOKEN` is set, OAuth is not required.
4. **Deploy** the workflow and copy the webhook URL

Minimum viable set of workflows to deploy:

- `get_memory` — queries the memory DB, returns last 10 summaries
- `save_memory` — creates a row in the memory DB
- `search_notion` — use the provided `search_notion.js`
- `read_page` — fetches page blocks by ID
- `add_task` / `get_tasks` / `update_task` — task DB CRUD
- `search_web` — OpenAI search call (optional)
- `post_call_save` — saves full transcripts after calls (optional but recommended)

## 3. Configure Pipedream env vars

On the Pipedream project, set:

- `NOTION_SEARCHABLE_DBS` — JSON array telling `search_notion` which databases to content-search. Example:

  ```json
  [
    { "id": "<diary-db-id>",    "titleProp": "Entry Title", "textProps": ["Entry Body"], "label": "diary" },
    { "id": "<tasks-db-id>",    "titleProp": "Task name",   "textProps": ["Description"], "label": "tasks" },
    { "id": "<memory-db-id>",   "titleProp": "Session",     "textProps": ["Summary"],    "label": "memory" }
  ]
  ```

Any other workflow-specific DB IDs can be stored as env vars too (recommended) and read via `process.env` in the workflow code, keeping DB IDs out of the code itself.

**Full list of env vars** — see `.env.example` and `pipedream-workflows/README.md` for complete documentation.

## 4. Customize property names (if needed)

The workflow code assumes certain Notion property names. If your databases use different names, update the code to match.

### How to find your property names

1. Open your Notion database
2. Click on a column header to see the property name
3. Or use the Notion API to query the database schema:

```bash
curl "https://api.notion.com/v1/databases/YOUR_DB_ID" \
  -H "Authorization: Bearer YOUR_NOTION_TOKEN" \
  -H "Notion-Version: 2022-06-28" | jq '.properties | keys'
```

### Common variations

| Workflow default | Your database might use |
|------------------|------------------------|
| `Session` | `Entry Title`, `Name`, `Title` |
| `Summary` | `Entry Body`, `Content`, `Notes` |
| `Task name` | `Name`, `Title`, `Task` |
| `Topics` | `Tags`, `Categories` |

### Status values

The Tasks database uses a `Status` property. The default status in `add_task` is `Inbox`, but your database might use different options like:
- `Not started`, `In progress`, `Done`
- `Inbox`, `Now`, `Next`, `Waiting`, `Done`
- `To do`, `Doing`, `Complete`

Check your database's Status property options and update the default value in the workflow code.

### Example: Updating property names

If your memory database uses `Entry Title` instead of `Session`:

```js
// Change this:
session: props.Session?.title?.[0]?.plain_text || "",
summary: props.Summary?.rich_text?.map((t) => t.plain_text).join("") || "",

// To this:
session: props["Entry Title"]?.title?.[0]?.plain_text || "",
summary: props["Entry Body"]?.rich_text?.map((t) => t.plain_text).join("") || "",
```

## 5. Configure the ElevenLabs agent

1. Go to ElevenLabs → Conversational AI → Create new agent
2. **System prompt:** paste from `elevenlabs-config/system_prompt.template.md` (customize personality and "who the user is" sections for your deployment)
3. **LLM:** Claude Sonnet 4 (or your preferred model)
4. **Voice:** your choice
5. **First message:** something open-ended, e.g. "Hey, how's it going?"
6. **Tools:** for each tool in `elevenlabs-config/tools.template.json`:
   - Add a custom tool with matching name, description, and parameters JSON
   - Set webhook URL to the corresponding deployed Pipedream workflow URL

Save and test the agent directly in the ElevenLabs dashboard. Run through: greet → "remember last time we talked about X?" → confirm it calls `get_memory`.

## 6. Configure post-call webhook (optional)

To save full conversation transcripts after each call:

1. In ElevenLabs agent settings, go to **Post-call webhooks**
2. Set the URL to your deployed `post_call_save` Pipedream workflow
3. Copy the **webhook secret** and add it as `ELEVENLABS_WEBHOOK_SECRET` in Pipedream env vars
4. (Optional) Set up AWS Bedrock credentials for AI-generated summaries

## 7. Build the iOS app (optional)

```sh
cd voice-agent-app
cp .env.example .env
# Fill in AWS + ElevenLabs credentials in .env
npm install
npx expo run:ios
```

The app uses the ElevenLabs React Native SDK for voice sessions and optionally AWS Bedrock for text-mode continuation.

For physical device testing, use EAS Build:
```sh
npx eas build --profile device --platform ios
```

You'll need to `eas init` first to create your own EAS project; the repo ships no project ID.

## 8. Verify

- Start a call in the app
- Say something worth remembering
- Say goodbye (agent should call `save_memory`)
- Start a new call
- Agent should reference what you said (agent called `get_memory`)

If `get_memory` is not being called at session start, double-check the system prompt's guardrails section — it's the single instruction the model most often skips.

## Troubleshooting

See [`TROUBLESHOOTING.md`](TROUBLESHOOTING.md) for common issues and fixes.
