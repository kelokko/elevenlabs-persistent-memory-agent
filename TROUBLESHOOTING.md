# Troubleshooting

Common issues and fixes when deploying the voice agent.

## Notion API Errors

### "X is not a property that exists"

```
Notion API error: {
  "message": "Session is not a property that exists. Summary is not a property that exists."
}
```

**Cause:** Your Notion database uses different property names than the workflow code expects.

**Fix:** 
1. Check your database's actual property names (open in Notion, look at column headers)
2. Update the workflow code to match. See [SETUP.md](SETUP.md) section 4 for examples.

Common variations:
- `Session` → `Entry Title`, `Name`, `Title`
- `Summary` → `Entry Body`, `Content`, `Notes`

---

### "Could not find database with ID..."

```
Notion API error: {
  "message": "Could not find database with ID: abc123... Make sure the relevant pages and databases are shared with your integration."
}
```

**Cause:** The Notion integration doesn't have access to the database.

**Fix:**
1. Open the database in Notion
2. Click `...` menu → `Connections` → Add your integration
3. Make sure the database ID in your env var matches the URL

---

### "Status X does not exist"

```
Notion API error: {
  "message": "Invalid status option: Not started"
}
```

**Cause:** The status value in the code doesn't match your database's Status property options.

**Fix:**
1. Open your Tasks database in Notion
2. Click on the Status column header to see available options
3. Update the default status in `add_task.md` to match (e.g., change `"Not started"` to `"Inbox"`)

---

## Pipedream Issues

### Test events return 500 errors

**Cause:** Pipedream's "Generate Test Event" wraps your body in an extra `body` object, causing parsing issues.

**How it works:**
```js
// What you enter in Pipedream:
{ "query": "test" }

// What the workflow receives:
{ "body": { "query": "test" } }
```

**Fix:** All updated workflows handle this automatically:
```js
const rawBody = steps.trigger.event.body || {};
const body = rawBody.body || rawBody;  // Handles nesting
```

If you're using older workflow code, add this pattern.

---

### "Cannot read property of undefined" errors

**Cause:** Usually means the request body structure is unexpected.

**Fix:** Add debug logging to see what's being received:
```js
console.log("Full event:", JSON.stringify(steps.trigger.event, null, 2));
console.log("Body:", JSON.stringify(steps.trigger.event.body, null, 2));
```

Check the Pipedream logs to see the actual structure.

---

### OAuth vs API Token

**When to use OAuth:**
- Quick setup for personal use
- Pipedream's built-in Notion app works for your account

**When to use API Token (`NOTION_TOKEN`):**
- Setting up for someone else
- OAuth connection fails or times out
- You want explicit control over permissions
- Sharing the setup across multiple Pipedream accounts

To create a Notion integration token:
1. Go to [notion.so/my-integrations](https://notion.so/my-integrations)
2. Click "New integration"
3. Give it a name and select your workspace
4. Copy the "Internal Integration Secret"
5. Add as `NOTION_TOKEN` in Pipedream env vars
6. Share each database with the integration (database `...` menu → Connections)

---

## ElevenLabs Issues

### Agent doesn't call tools

**Cause:** The system prompt instructions are being ignored.

**Fix:**
1. Make tool instructions explicit and early in the prompt
2. Use strong language: "You MUST call get_memory at the start of every conversation"
3. Test with a simple prompt first to verify tools are connected correctly

---

### Tool calls fail silently

**Cause:** The webhook URL is incorrect or the Pipedream workflow has errors.

**Fix:**
1. Test the Pipedream workflow directly (use "Generate Test Event")
2. Check the webhook URL matches exactly
3. Look at Pipedream logs for errors

---

### Post-call webhook not firing

**Cause:** ElevenLabs post-call webhook configuration issue.

**Fix:**
1. Verify the webhook URL in ElevenLabs agent settings
2. Check that the workflow deployed successfully
3. Test manually with a curl request:

```bash
curl -X POST "https://YOUR-WEBHOOK.m.pipedream.net" \
  -H "Content-Type: application/json" \
  -d '{"conversation_id": "test", "transcript": "User: Hello\n\nAgent: Hi there!"}'
```

---

### "Invalid signature" on post-call webhook

**Cause:** The webhook secret doesn't match.

**Fix:**
1. Copy the secret from ElevenLabs agent settings → Post-call webhooks
2. Set it as `ELEVENLABS_WEBHOOK_SECRET` in Pipedream env vars
3. Or remove signature verification (not recommended for production):
   - Delete the `ELEVENLABS_WEBHOOK_SECRET` env var
   - The workflow will fall back to IP allowlist verification

---

## AWS Bedrock Issues

### "Missing AWS credentials" in post_call_save

**Cause:** AWS credentials not set in Pipedream.

**Fix:** Add these env vars to Pipedream:
- `AWS_ACCESS_KEY_ID`
- `AWS_SECRET_ACCESS_KEY`
- `AWS_REGION` (optional, defaults to `us-east-1`)

The workflow will fall back to ElevenLabs' built-in summary if Bedrock is unavailable.

---

### "Access denied" for Bedrock model

**Cause:** The AWS credentials don't have Bedrock model access.

**Fix:**
1. In AWS Console, go to Amazon Bedrock → Model access
2. Request access to the Claude models you want to use
3. Wait for approval (usually instant for Claude models)

---

## General Debugging Tips

### Enable error logging

All workflows should log Notion API errors:
```js
if (!res.ok) {
  const error = await res.json();
  console.error("Notion API error:", JSON.stringify(error, null, 2));
}
```

Check Pipedream's execution logs to see these errors.

### Test workflows in isolation

Before connecting to ElevenLabs:
1. Deploy the Pipedream workflow
2. Use "Generate Test Event" with a sample body (see each `.md` file for examples)
3. Check the response and logs
4. Fix any errors
5. Then connect to ElevenLabs

### Check the full event structure

When debugging, log the entire event to see what's available:
```js
console.log("Full event:", JSON.stringify(steps.trigger.event, null, 2));
```

This helps identify:
- How the body is structured
- What headers are present
- Query parameters
- Client IP (useful for webhook verification)
