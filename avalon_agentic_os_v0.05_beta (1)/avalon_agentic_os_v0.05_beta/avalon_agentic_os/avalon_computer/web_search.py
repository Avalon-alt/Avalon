"""
Self-hosted Web Search & Safe Page Reader for Avalon.
Priority order:
  1. Self-hosted SearXNG JSON API (configured via SEARXNG_URL, zero external API keys).
  2. Public fallback: DuckDuckGo HTML, DuckDuckGo Lite, then Wikipedia API.
Includes SSRF protection blocking localhost/private/cloud-metadata IP ranges.
"""
import html
import ipaddress
import os
import re
import socket
import urllib.parse
from html.parser import HTMLParser
from typing import Any

import urllib.request


USER_AGENT = "AvalonAgent/0.2 (+self-hosted research agent)"
DEFAULT_TIMEOUT = 10
MAX_FETCH_BYTES = 1_500_000


def _is_blocked_ip(ip_str: str) -> bool:
    ip = ipaddress.ip_address(ip_str)
    return (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    )


def validate_public_url(url: str, resolve_dns: bool = True) -> tuple[bool, str]:
    """Blocks non-HTTP(S) schemes and SSRF targets (localhost, RFC1918, 169.254.169.254, etc.)."""
    try:
        parsed = urllib.parse.urlparse(url.strip())
    except Exception:
        return False, "Malformed URL"

    if parsed.scheme not in {"http", "https"}:
        return False, f"Blocked URL scheme '{parsed.scheme}'"
    host = (parsed.hostname or "").strip().lower()
    if not host:
        return False, "Missing hostname"
    if host in {"localhost", "metadata.google.internal"} or host.endswith(".local"):
        return False, f"Blocked internal host '{host}'"

    # Check raw IP literal
    try:
        if _is_blocked_ip(host):
            return False, f"Blocked non-public IP '{host}'"
        return True, ""
    except ValueError:
        pass

    if resolve_dns:
        try:
            infos = socket.getaddrinfo(host, None)
            for info in infos:
                addr = info[4][0]
                if _is_blocked_ip(addr):
                    return False, f"Hostname '{host}' resolves to blocked IP '{addr}'"
        except socket.gaierror as exc:
            return False, f"DNS resolution failed for '{host}': {exc}"

    return True, ""


class _TextExtractor(HTMLParser):
    _SKIP_TAGS = {"script", "style", "noscript", "svg", "iframe", "template"}
    _BREAK_TAGS = {"p", "div", "br", "li", "tr", "h1", "h2", "h3", "h4", "h5", "h6", "section", "article"}

    def __init__(self):
        super().__init__()
        self._skip_depth = 0
        self.parts: list[str] = []
        self.title: str = ""
        self._in_title = False

    def handle_starttag(self, tag: str, attrs):
        t = tag.lower()
        if t in self._SKIP_TAGS:
            self._skip_depth += 1
        elif t == "title":
            self._in_title = True
        elif t in self._BREAK_TAGS and self._skip_depth == 0:
            self.parts.append("\n")

    def handle_endtag(self, tag: str):
        t = tag.lower()
        if t in self._SKIP_TAGS and self._skip_depth > 0:
            self._skip_depth -= 1
        elif t == "title":
            self._in_title = False
        elif t in self._BREAK_TAGS and self._skip_depth == 0:
            self.parts.append("\n")

    def handle_data(self, data: str):
        if self._skip_depth > 0:
            return
        if self._in_title:
            self.title += data
        else:
            self.parts.append(data)


def html_to_clean_text(raw_html: str, max_chars: int = 8000) -> dict[str, str]:
    parser = _TextExtractor()
    parser.feed(raw_html)
    text = html.unescape("".join(parser.parts))
    lines = [re.sub(r"\s+", " ", line).strip() for line in text.splitlines()]
    compact = "\n".join(line for line in lines if line)
    return {
        "title": re.sub(r"\s+", " ", html.unescape(parser.title)).strip(),
        "text": compact[:max_chars],
    }


def _http_get_bytes(url: str, timeout: int = DEFAULT_TIMEOUT, max_bytes: int = MAX_FETCH_BYTES) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "text/html,application/json;q=0.9,*/*;q=0.8"})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read(max_bytes)


def _parse_ddg_html(raw_html: str, max_results: int = 5) -> list[dict[str, str]]:
    results = []
    blocks = re.findall(
        r'<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>(.*?)</a>.*?'
        r'(?:<a[^>]*class="result__snippet"[^>]*>(.*?)</a>|<div[^>]*class="result__snippet"[^>]*>(.*?)</div>)?',
        raw_html,
        re.DOTALL | re.IGNORECASE,
    )
    for href, title_html, s1, s2 in blocks:
        url = html.unescape(href)
        if "uddg=" in url:
            qs = urllib.parse.parse_qs(urllib.parse.urlparse(url).query)
            if "uddg" in qs:
                url = qs["uddg"][0]
        title = re.sub(r"<[^>]+>", "", html.unescape(title_html)).strip()
        snippet = re.sub(r"<[^>]+>", "", html.unescape(s1 or s2 or "")).strip()
        if url.startswith("http"):
            results.append({"title": title, "url": url, "snippet": snippet, "engine": "duckduckgo_html"})
        if len(results) >= max_results:
            break
    return results


class _DDGLiteParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.results: list[dict[str, str]] = []
        self.in_title = False
        self.in_snippet = False

    def handle_starttag(self, tag, attrs):
        attr = dict(attrs)
        classes = set((attr.get("class") or "").split())
        if tag == "a" and "result-link" in classes and attr.get("href"):
            self.results.append({
                "title": "", "url": attr["href"], "snippet": "", "engine": "duckduckgo_lite"
            })
            self.in_title = True
        elif tag == "td" and "result-snippet" in classes and self.results:
            self.in_snippet = True

    def handle_endtag(self, tag):
        if tag == "a" and self.in_title:
            self.in_title = False
        elif tag == "td" and self.in_snippet:
            self.in_snippet = False

    def handle_data(self, data):
        if not self.results:
            return
        if self.in_title:
            self.results[-1]["title"] += data
        elif self.in_snippet:
            self.results[-1]["snippet"] += data


def _parse_ddg_lite_html(raw_html: str, max_results: int = 5) -> list[dict[str, str]]:
    parser = _DDGLiteParser()
    parser.feed(raw_html)
    results = []
    for row in parser.results:
        url = row["url"].strip()
        if url.startswith("//"):
            url = "https:" + url
        parsed = urllib.parse.urlparse(url)
        if parsed.hostname and parsed.hostname.endswith("duckduckgo.com"):
            target = urllib.parse.parse_qs(parsed.query).get("uddg")
            if target:
                url = target[0]
        row["url"] = url
        row["title"] = re.sub(r"\s+", " ", row["title"]).strip()
        row["snippet"] = re.sub(r"\s+", " ", row["snippet"]).strip()
        if url.startswith(("http://", "https://")) and row["title"]:
            results.append(row)
        if len(results) >= max_results:
            break
    return results


class WebSearchClient:
    def __init__(self, searxng_url: str | None = None, timeout: int = DEFAULT_TIMEOUT):
        self.searxng_url = (searxng_url if searxng_url is not None else os.environ.get("SEARXNG_URL", "")).rstrip("/")
        self.timeout = timeout

    def search_searxng(self, query: str, max_results: int = 5) -> list[dict[str, str]]:
        import json

        if not self.searxng_url:
            raise RuntimeError("SEARXNG_URL not configured")
        url = f"{self.searxng_url}/search?" + urllib.parse.urlencode({"q": query, "format": "json"})
        raw = _http_get_bytes(url, timeout=self.timeout)
        payload = json.loads(raw.decode("utf-8", errors="replace"))
        out = []
        for item in payload.get("results", [])[:max_results]:
            out.append({
                "title": str(item.get("title", "")).strip(),
                "url": str(item.get("url", "")).strip(),
                "snippet": str(item.get("content", "")).strip(),
                "engine": str(item.get("engine", "searxng")),
            })
        return out

    def search_wikipedia(self, query: str, max_results: int = 5) -> list[dict[str, str]]:
        import json

        url = "https://en.wikipedia.org/w/api.php?" + urllib.parse.urlencode({
            "action": "query",
            "list": "search",
            "srsearch": query,
            "srlimit": max_results,
            "format": "json",
        })
        raw = _http_get_bytes(url, timeout=self.timeout)
        payload = json.loads(raw.decode("utf-8", errors="replace"))
        out = []
        for item in payload.get("query", {}).get("search", [])[:max_results]:
            title = item.get("title", "")
            snippet = re.sub(r"<[^>]+>", "", html.unescape(item.get("snippet", ""))).strip()
            slug = urllib.parse.quote(title.replace(" ", "_"))
            out.append({
                "title": title,
                "url": f"https://en.wikipedia.org/wiki/{slug}",
                "snippet": snippet,
                "engine": "wikipedia_api",
            })
        return out

    def search(self, query: str, max_results: int = 5) -> dict[str, Any]:
        errors = []
        if self.searxng_url:
            try:
                return {"query": query, "source": "searxng", "results": self.search_searxng(query, max_results)}
            except Exception as exc:
                errors.append(f"searxng: {exc}")

        try:
            url = "https://html.duckduckgo.com/html/?" + urllib.parse.urlencode({"q": query})
            raw = _http_get_bytes(url, timeout=self.timeout).decode("utf-8", errors="replace")
            res = _parse_ddg_html(raw, max_results=max_results)
            if res:
                return {"query": query, "source": "duckduckgo_html", "results": res}
        except Exception as exc:
            errors.append(f"ddg: {exc}")

        try:
            url = "https://lite.duckduckgo.com/lite/?" + urllib.parse.urlencode({"q": query})
            raw = _http_get_bytes(url, timeout=self.timeout).decode("utf-8", errors="replace")
            res = _parse_ddg_lite_html(raw, max_results=max_results)
            if res:
                return {"query": query, "source": "duckduckgo_lite", "results": res}
        except Exception as exc:
            errors.append(f"ddg_lite: {exc}")

        try:
            res = self.search_wikipedia(query, max_results=max_results)
            return {"query": query, "source": "wikipedia_api", "results": res, "fallback_notes": errors}
        except Exception as exc:
            errors.append(f"wikipedia: {exc}")

        return {"query": query, "source": "none", "results": [], "errors": errors}

    def read_url(self, url: str, max_chars: int = 8000, resolve_dns: bool = True) -> dict[str, Any]:
        ok, reason = validate_public_url(url, resolve_dns=resolve_dns)
        if not ok:
            return {"url": url, "ok": False, "error": reason}
        try:
            raw = _http_get_bytes(url, timeout=self.timeout).decode("utf-8", errors="replace")
            parsed = html_to_clean_text(raw, max_chars=max_chars)
            return {"url": url, "ok": True, "title": parsed["title"], "text": parsed["text"]}
        except Exception as exc:
            return {"url": url, "ok": False, "error": str(exc)}
