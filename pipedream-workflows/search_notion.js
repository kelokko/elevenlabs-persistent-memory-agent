/**
 * Pipedream workflow: search_notion
 *
 * Exposes a webhook that performs a two-layer Notion search:
 *   1. Notion's native /v1/search API for page titles (fast, but misses DB row content).
 *   2. Per-database content-level search across a configured set of databases
 *      (covers DB rows that the native search doesn't index well).
 *
 * Results are merged, scored, and the top N are returned with a short snippet.
 *
 * Configure the list of databases to search via the env var NOTION_SEARCHABLE_DBS
 * as JSON. Example value (set in Pipedream project env):
 *
 *   [
 *     { "id": "<32-char-notion-db-id>", "titleProp": "Name",       "textProps": ["Summary"], "label": "diary" },
 *     { "id": "<32-char-notion-db-id>", "titleProp": "Task name",  "textProps": ["Description"], "label": "tasks" },
 *     { "id": "<32-char-notion-db-id>", "titleProp": "Meeting",    "textProps": ["Notes"], "label": "meetings" }
 *   ]
 *
 * If the env var is unset or invalid JSON, the workflow falls back to
 * Notion's native /v1/search only (which still works for most page-level queries).
 */

export default defineComponent({
  // Optional: remove props if using NOTION_TOKEN env var instead of OAuth
  props: {
    notion: {
      type: "app",
      app: "notion",
    },
  },
  async run({ steps, $ }) {
    // Auth: use env var token OR Pipedream OAuth (env var takes precedence)
    const token = process.env.NOTION_TOKEN || this.notion?.$auth?.oauth_access_token;

    const event = steps.trigger.event || {};
    
    // Handle Pipedream test event nesting (body can be nested as body.body)
    const rawBody = event.body || {};
    const body = rawBody.body || rawBody;
    const query = (typeof body.query === 'string' ? body.query : null) || 
                  event.query || 
                  (typeof rawBody.query === 'string' ? rawBody.query : "") || 
                  "";

    const headers = {
      Authorization: `Bearer ${token}`,
      "Notion-Version": "2022-06-28",
      "Content-Type": "application/json",
    };

    const SNIPPET_TIMEOUT_MS = 3000;
    const SEARCH_TIMEOUT_MS = 8000;
    const DB_QUERY_TIMEOUT_MS = 5000;
    const TOP_N = 10;

    // Load searchable databases from env. Expected: a JSON array of
    // { id, titleProp, textProps[], label } objects. See file header for example.
    let SEARCHABLE_DBS = [];
    try {
      const raw = process.env.NOTION_SEARCHABLE_DBS;
      if (raw) SEARCHABLE_DBS = JSON.parse(raw);
      if (!Array.isArray(SEARCHABLE_DBS)) SEARCHABLE_DBS = [];
    } catch (e) {
      SEARCHABLE_DBS = [];
    }

    // --- Helpers ---

    function extractBlockText(block) {
      const data = block[block.type];
      if (!data?.rich_text) return "";
      return data.rich_text.map((t) => t.plain_text).join("");
    }

    function escapeRegex(str) {
      return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    }

    function highlightMatches(text, keywords) {
      let highlighted = text;
      for (const kw of keywords) {
        if (kw.length > 2) {
          highlighted = highlighted.replace(
            new RegExp(`(${escapeRegex(kw)})`, "gi"),
            "**$1**"
          );
        }
      }
      return highlighted;
    }

    function findBestSnippet(blocks, keywords) {
      const textTypes = new Set([
        "paragraph",
        "heading_1",
        "heading_2",
        "heading_3",
        "bulleted_list_item",
        "numbered_list_item",
        "callout",
        "quote",
        "toggle",
      ]);
      const textBlocks = blocks.filter((b) => textTypes.has(b.type));

      let bestText = "";
      let bestMatchCount = -1;

      for (const block of textBlocks) {
        const text = extractBlockText(block).trim();
        if (text.length < 20) continue;

        const lower = text.toLowerCase();
        const matchCount = keywords.filter((kw) => lower.includes(kw)).length;

        if (
          matchCount > bestMatchCount ||
          (bestMatchCount <= 0 && !bestText && text.length > 40)
        ) {
          bestMatchCount = matchCount;
          bestText = text;
        }
      }

      if (bestText) {
        return bestMatchCount > 0
          ? highlightMatches(bestText, keywords).substring(0, 250)
          : bestText.substring(0, 250);
      }

      const combined = textBlocks
        .slice(0, 4)
        .map((b) => extractBlockText(b).trim())
        .filter((t) => t)
        .join(" | ");
      if (combined.length > 20) return combined.substring(0, 250);

      const childPages = blocks.filter((b) => b.type === "child_page");
      if (childPages.length > 0) {
        const titles = childPages
          .slice(0, 4)
          .map((cp) => cp.child_page?.title)
          .filter(Boolean);
        return `Contains: ${titles.join(", ")}${
          childPages.length > 4 ? "..." : ""
        }`;
      }

      return "";
    }

    async function fetchWithTimeout(url, options, timeoutMs) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        return await fetch(url, { ...options, signal: controller.signal });
      } finally {
        clearTimeout(timer);
      }
    }

    function getTitle(page) {
      if (page.object === "database") {
        return page.title?.[0]?.plain_text || "Untitled Database";
      }
      const props = page.properties || {};
      const titleProp = Object.values(props).find((p) => p.type === "title");
      return titleProp?.title?.[0]?.plain_text || "Untitled";
    }

    function getPropertySnippet(page) {
      const props = page.properties || {};
      for (const prop of Object.values(props)) {
        if (prop.type === "rich_text" && prop.rich_text?.[0]?.plain_text) {
          return prop.rich_text
            .map((t) => t.plain_text)
            .join("")
            .substring(0, 250);
        }
      }
      return "";
    }

    function buildDbFilter(db, keywords) {
      const conditions = [];
      for (const kw of keywords) {
        conditions.push({ property: db.titleProp, title: { contains: kw } });
        for (const textProp of db.textProps || []) {
          conditions.push({
            property: textProp,
            rich_text: { contains: kw },
          });
        }
      }
      return conditions.length === 1 ? conditions[0] : { or: conditions };
    }

    const keywords = query
      .toLowerCase()
      .split(/\s+/)
      .filter((w) => w.length > 2);

    // --- Step 1: Native search + parallel DB queries ---

    const searchPromise = fetchWithTimeout(
      "https://api.notion.com/v1/search",
      {
        method: "POST",
        headers,
        body: JSON.stringify({
          query,
          page_size: 20,
          filter: { property: "object", value: "page" },
        }),
      },
      SEARCH_TIMEOUT_MS
    )
      .then((r) => r.json())
      .catch(() => ({ results: [] }));

    const dbPromises = SEARCHABLE_DBS.map((db) => {
      if (keywords.length === 0)
        return Promise.resolve({ results: [], _label: db.label });
      return fetchWithTimeout(
        `https://api.notion.com/v1/databases/${db.id}/query`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({
            filter: buildDbFilter(db, keywords),
            page_size: 10,
            sorts: [
              { timestamp: "last_edited_time", direction: "descending" },
            ],
          }),
        },
        DB_QUERY_TIMEOUT_MS
      )
        .then((r) => r.json())
        .then((data) => ({ ...data, _label: db.label }))
        .catch(() => ({ results: [], _label: db.label }));
    });

    const [searchData, ...dbResults] = await Promise.all([
      searchPromise,
      ...dbPromises,
    ]);

    // --- Step 2: Merge & deduplicate ---

    const seenIds = new Set();
    const allPages = [];

    for (const page of searchData.results || []) {
      if (!seenIds.has(page.id)) {
        page._source = "search";
        allPages.push(page);
        seenIds.add(page.id);
      }
    }

    for (const dbData of dbResults) {
      for (const page of dbData.results || []) {
        if (!seenIds.has(page.id)) {
          page._source = dbData._label || "database";
          allPages.push(page);
          seenIds.add(page.id);
        }
      }
    }

    if (allPages.length === 0) {
      await $.respond({
        status: 200,
        headers: { "Content-Type": "application/json" },
        body: { results: [], message: "No results found.", query },
      });
      return;
    }

    // --- Step 3: Score & rank ---

    const scored = allPages.map((page) => {
      const title = getTitle(page);
      const titleLower = title.toLowerCase();
      const queryLower = query.toLowerCase();
      let score = 0;

      if (titleLower === queryLower) score = 100;
      else if (titleLower.includes(queryLower)) score = 90;
      else if (keywords.length > 0) {
        const titleMatches = keywords.filter((kw) => titleLower.includes(kw))
          .length;
        score = (titleMatches / keywords.length) * 80;
      }

      const propSnippet = getPropertySnippet(page)?.toLowerCase() || "";
      if (page._source !== "search" && score < 50) {
        const contentMatches = keywords.filter((kw) =>
          propSnippet.includes(kw)
        ).length;
        if (contentMatches > 0) {
          score = Math.max(score, (contentMatches / keywords.length) * 70);
        }
      }

      const daysSince =
        (Date.now() - new Date(page.last_edited_time).getTime()) /
        86_400_000;
      if (daysSince < 7) score += 5;
      else if (daysSince < 30) score += 2;

      let matchType = "content";
      if (titleLower === queryLower) matchType = "title_exact";
      else if (titleLower.includes(queryLower)) matchType = "title_partial";
      else if (page._source !== "search") matchType = "content_match";

      return { page, title, score, matchType };
    });

    scored.sort((a, b) => b.score - a.score);

    // --- Step 4: Fetch snippets for top N in parallel ---

    const topScored = scored.slice(0, TOP_N);

    const formatted = await Promise.all(
      topScored.map(async ({ page, title, score, matchType }) => {
        let snippet = "";
        const propertySnippet = getPropertySnippet(page);

        if (propertySnippet && propertySnippet.length > 50) {
          snippet =
            keywords.length > 0
              ? highlightMatches(propertySnippet, keywords).substring(0, 250)
              : propertySnippet.substring(0, 250);
        } else {
          try {
            const blockRes = await fetchWithTimeout(
              `https://api.notion.com/v1/blocks/${page.id}/children?page_size=15`,
              { headers },
              SNIPPET_TIMEOUT_MS
            );
            const blockData = await blockRes.json();

            if (blockData.results?.length > 0) {
              snippet = findBestSnippet(blockData.results, keywords);
            }

            if (!snippet) snippet = propertySnippet;
            if (!snippet) {
              if (page.parent?.type === "database_id")
                snippet = "[Database entry]";
              else if (blockData.results?.length > 0)
                snippet = "[Page with content]";
              else snippet = "[Empty page]";
            }
          } catch {
            snippet = propertySnippet || `[${title}]`;
          }
        }

        return {
          id: page.id,
          type: page.object,
          source: page._source || "search",
          title,
          snippet,
          url: page.url,
          last_edited: page.last_edited_time,
          match_type: matchType,
          relevance_score: Math.round(score) / 100,
        };
      })
    );

    await $.respond({
      status: 200,
      headers: { "Content-Type": "application/json" },
      body: {
        results: formatted,
        count: formatted.length,
        total_found: allPages.length,
        query,
      },
    });
  },
});
