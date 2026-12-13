# Search provider notes

Avalon's `web_search` tool runs several keyless sources and merges the relevant results. These
observations come from testing the live endpoints from a Manus sandbox (December 2026); they may
differ in other networks.

| Provider | Status observed | Notes |
| --- | --- | --- |
| DuckDuckGo (Lite + HTML) | Blocked (HTTP 202 challenge) | Kept as an opportunistic provider; works on some networks |
| Bing HTML / RSS | Reachable but geo-polluted | Returned unrelated regional results from this IP; not used |
| Startpage | Anubis bot challenge | Not usable |
| SearX public instances | Bot challenges / 429 | Not usable |
| Jina Reader search | Requires an API key | Not used |
| Wikipedia API | Works | Primary general-knowledge source; queries are simplified before search |
| Google News RSS | Works | Primary source for current events; links are Google News redirects |
| MDN search API | Works | Used for web-platform/JavaScript questions |
| GitHub repository search | Works (rate limited) | Used for code/project questions |

Design choices:

- Queries are tokenized; results whose titles/snippets share no token with the query are dropped
  when at least one relevant result exists.
- Provider priority depends on intent: news queries rank Google News first, technical queries rank
  MDN/GitHub first, everything else ranks Wikipedia first.
- Google News article links are opaque Google redirects; the source panel shows the publisher's
  domain from the RSS `<source>` tag instead of `news.google.com`.
