"""
research.py - how Avalon learns from the outside world.

Uses Wikipedia's free public API (a website, not an AI) and can read any public
web page. Everything it reads is added to its own knowledge base, so it
only needs to look a thing up once.

Pass `fetch=` to Researcher to use your own data source (or a fake one in tests).
"""

from __future__ import annotations

import ipaddress
import json
import re
import socket
import urllib.parse
import urllib.request

UA = "AvalonBrain/1.0 (custom AI project)"


def _is_public_host(host: str) -> bool:
    try:
        for info in socket.getaddrinfo(host, None):
            ip = ipaddress.ip_address(info[4][0])
            if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved:
                return False
        return True
    except Exception:
        return False


def http_get(url: str, limit: int = 600_000) -> str:
    p = urllib.parse.urlparse(url)
    if p.scheme not in ("http", "https") or not p.hostname:
        raise ValueError("only http(s) URLs are allowed")
    if not _is_public_host(p.hostname):
        raise ValueError("refusing to open a private or local address")
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=15) as resp:
        return resp.read(limit).decode("utf-8", errors="replace")


def html_to_text(html: str) -> str:
    html = re.sub(r"(?is)<(script|style|noscript|nav|footer|header).*?>.*?</\1>", " ", html)
    text = re.sub(r"(?s)<[^>]+>", " ", html)
    for a, b in (("&nbsp;", " "), ("&amp;", "&"), ("&lt;", "<"), ("&gt;", ">"), ("&quot;", '"'), ("&#39;", "'")):
        text = text.replace(a, b)
    return re.sub(r"\s+", " ", text).strip()


class Researcher:
    def __init__(self, fetch=None):
        self.fetch = fetch or http_get

    def wikipedia(self, topic: str, limit: int = 2) -> list[tuple[str, str, str]]:
        """Returns [(title, summary_text, url)] for the best matches."""
        q = urllib.parse.quote(topic)
        data = json.loads(self.fetch(
            f"https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch={q}&srlimit={limit}&format=json"))
        out = []
        for hit in data.get("query", {}).get("search", [])[:limit]:
            title = hit["title"]
            summ = json.loads(self.fetch(
                "https://en.wikipedia.org/api/rest_v1/page/summary/" + urllib.parse.quote(title.replace(" ", "_"))))
            extract = summ.get("extract", "").strip()
            url = summ.get("content_urls", {}).get("desktop", {}).get("page") or \
                "https://en.wikipedia.org/wiki/" + urllib.parse.quote(title.replace(" ", "_"))
            if extract:
                out.append((title, extract, url))
        return out

    def read_page(self, url: str) -> str:
        return html_to_text(self.fetch(url))[:20_000]
