# compress_memory

(Optional, scheduled workflow — not a tool.)

Runs periodically to compress older session summaries into higher-level digests. Without this, `get_memory` eventually either returns too little context (only the most recent N) or exceeds model context (if you return everything).

## Trigger

Pipedream schedule, e.g. weekly.

## Approach

1. Query the memory DB for entries older than 30 days that have a `Compressed` checkbox unchecked.
2. Group them by week (or theme via the `Topics` multi-select).
3. Call an LLM (Claude Haiku / GPT-4o-mini are fine — cheap summary work) with the grouped summaries and ask for a single 3-5 sentence digest per group.
4. Write the digest as a new row with a `type = "digest"` marker and mark the source rows as `Compressed = true`.
5. Optionally prune very old raw summaries (> 6 months) after digesting.

## Why this matters

Raw session summaries accumulate linearly. Digests give `get_memory` a consistent context budget: "last 10 raw sessions + last 4 weekly digests + last 6 monthly digests" always fits in a few thousand tokens, regardless of how long the agent has been running.

## Status in this repo

Placeholder. The workflow is a stub; the production shape depends on how much you care about long-term memory vs. recency.
