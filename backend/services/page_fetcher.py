from __future__ import annotations

import asyncio
import html
import json
import re
from typing import Any, Dict, List, Optional
from urllib.parse import urljoin, urlparse
import httpx

from models.schemas import RawSearchResult
from services.spec_comparator import is_generic_catalogue_or_search_url

SKIP_DOMAINS = ("facebook.com", "instagram.com", "youtube.com", "tiktok.com")

_JSONLD_RE = re.compile(
    r'<script[^>]+type=["\']application/ld\+json["\'][^>]*>(.*?)</script>',
    re.DOTALL | re.IGNORECASE,
)
_META_RE = re.compile(
    r'<meta[^>]+(?:property|name|itemprop)=["\']([^"\']+)["\'][^>]+content=["\']([^"\']*)["\']',
    re.IGNORECASE,
)
_HREF_RE = re.compile(r'<a[^>]+href=["\']([^"\'#]+)["\'][^>]*>(.*?)</a>', re.IGNORECASE | re.DOTALL)


def _discover_product_links(raw_html: str, base_url: str, limit: int = 3, query: str = '') -> List[tuple[str, str]]:
    """From generic category/search pages, discover individual product listing URLs."""
    base_netloc = urlparse(base_url).netloc.lower()
    seen = set()
    found = []
    for m in _HREF_RE.finditer(raw_html[:150000]):
        href = html.unescape(m.group(1)).strip()
        full = urljoin(base_url, href)
        p = urlparse(full)
        if p.scheme not in ("http", "https") or p.netloc.lower() != base_netloc:
            continue
        if full in seen or full == base_url:
            continue
        is_gen, _ = is_generic_catalogue_or_search_url(full)
        if is_gen:
            continue
        path_l = p.path.lower()
        if any(tok in path_l for tok in ("/item/", "/produit/", "/product/", "/p/", "/annonce/", ".html")) or len(path_l.strip("/").split("/")) >= 2:
            seen.add(full)
            title = _html_to_clean_text(m.group(2))
            words = set(re.findall(r"\\w{3,}", query.lower()))
            score = len(words.intersection(re.findall(r"\\w{3,}", (title + " " + path_l).lower())))
            found.append((score, full, title))
    return [(url, title) for _, url, title in sorted(found, key=lambda x: -x[0])[:limit]]


def _html_to_clean_text(raw_html: str) -> str:
    no_scripts = re.sub(
        r"<(script|style|noscript)[^>]*>.*?</\1>",
        " ",
        raw_html,
        flags=re.DOTALL | re.IGNORECASE,
    )
    text = re.sub(r"<[^>]+>", " ", no_scripts)
    text = html.unescape(text)
    return re.sub(r"\s+", " ", text).strip()


def _extract_structured_metadata(raw_html: str) -> Optional[Dict[str, Any]]:
    """Extract Schema.org Product/Offer JSON-LD and price meta tags deterministically."""
    meta: Dict[str, Any] = {}

    for m in _JSONLD_RE.finditer(raw_html[:150000]):
        raw_json = html.unescape(m.group(1)).strip()
        if not raw_json:
            continue
        try:
            parsed = json.loads(raw_json)
        except Exception:
            continue
        nodes = parsed if isinstance(parsed, list) else [parsed]
        for node in nodes:
            if not isinstance(node, dict):
                continue
            graph = node.get("@graph")
            candidates = graph if isinstance(graph, list) else [node]
            for cand in candidates:
                if not isinstance(cand, dict):
                    continue
                t = str(cand.get("@type") or "").lower()
                if t == "product":
                    if meta.get("jsonld_name"):
                        return {"multiple_products": True}
                    offers = cand.get("offers")
                    if isinstance(offers, list) and offers:
                        offers = offers[0]
                    if isinstance(offers, dict):
                        if offers.get("price") is not None:
                            meta["jsonld_price"] = str(offers.get("price"))
                        if offers.get("priceCurrency"):
                            meta["jsonld_currency"] = str(offers.get("priceCurrency"))
                        if offers.get("itemCondition"):
                            meta["jsonld_condition"] = str(offers.get("itemCondition"))
                    elif cand.get("price") is not None:
                        meta["jsonld_price"] = str(cand.get("price"))
                        if cand.get("priceCurrency"):
                            meta["jsonld_currency"] = str(cand.get("priceCurrency"))
                    if cand.get("name"):
                        meta["jsonld_name"] = str(cand.get("name"))[:180]
                    if isinstance(cand.get("description"), str):
                        meta["product_description"] = _html_to_clean_text(cand["description"])[:360]
                    brand = cand.get("brand")
                    if isinstance(brand, dict) and brand.get("name"):
                        meta["jsonld_brand"] = str(brand.get("name"))[:60]
                    elif isinstance(brand, str):
                        meta["jsonld_brand"] = brand[:60]

    for m in _META_RE.finditer(raw_html[:80000]):
        k = m.group(1).lower().strip()
        v = html.unescape(m.group(2)).strip()
        if not v:
            continue
        if k in ("product:price:amount", "og:price:amount", "price"):
            meta.setdefault("meta_price", v)
        elif k in ("product:price:currency", "og:price:currency", "pricecurrency"):
            meta.setdefault("meta_currency", v)
        elif k == "product:condition":
            meta.setdefault("meta_condition", v)

    return meta or None


async def enrich_accessible_pages(
    results: List[RawSearchResult],
    max_pages: int = 3,
    timeout_seconds: float = 3.0,
    concurrency: int = 6,
) -> List[RawSearchResult]:
    """Respectfully fetch public HTML pages to extract JSON-LD, meta tags, and page prices."""
    candidates = [
        r
        for r in results
        if r.url.startswith("http")
        and not any(d in r.domain.lower() for d in SKIP_DOMAINS)
    ][:max_pages]

    if not candidates:
        return results

    sem = asyncio.Semaphore(max(1, concurrency))
    discovered_results: List[RawSearchResult] = []
    async with httpx.AsyncClient(
        timeout=timeout_seconds,
        follow_redirects=True,
        headers={
            "User-Agent": "MizenMarketResearch/1.0",
            "Accept-Language": "fr-TN,fr;q=0.9,ar-TN;q=0.8",
        },
    ) as client:
        async def _fetch_one(res: RawSearchResult, allow_discover: bool = True) -> None:
            async with sem:
                try:
                    resp = await client.get(res.url)
                    if resp.status_code != 200:
                        return
                    ctype = resp.headers.get("content-type", "").lower()
                    if "text/html" not in ctype and "text/plain" not in ctype:
                        return
                    raw_html = resp.text[:150000]
                    is_gen, _ = is_generic_catalogue_or_search_url(res.url, res.title)
                    if is_gen and allow_discover and len(discovered_results) < 4:
                        for link, title in _discover_product_links(raw_html, res.url, limit=2, query=res.query_used):
                            discovered_results.append(
                                RawSearchResult(
                                    title=title,
                                    snippet="",
                                    url=link,
                                    source_provider=res.source_provider,
                                    domain=res.domain,
                                    query_used=res.query_used,
                                )
                            )
                        return

                    s_meta = _extract_structured_metadata(raw_html)
                    if s_meta:
                        res.structured_metadata = s_meta
                    heading = re.search(r"<h1\\b[^>]*>(.*?)</h1>", raw_html, re.I | re.S)
                    if heading:
                        res.title = _html_to_clean_text(heading.group(1)) or res.title
                    clean = _html_to_clean_text(raw_html)
                    pos = clean.casefold().find(res.title.casefold())
                    if pos >= 0:
                        clean = clean[pos:]
                    if len(clean) >= 80:
                        res.page_excerpt = clean[:900]
                        res.price_source_type = "page_content"
                except Exception:
                    return

        await asyncio.gather(*[_fetch_one(r, allow_discover=True) for r in candidates])
        if discovered_results:
            await asyncio.gather(*[_fetch_one(r, allow_discover=False) for r in discovered_results[:4]])
            results.extend(r for r in discovered_results[:4] if r.structured_metadata or r.page_excerpt)

    return results
