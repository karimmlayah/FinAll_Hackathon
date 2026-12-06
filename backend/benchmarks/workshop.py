"""Run from backend with python -m benchmarks.workshop [--settings-file PATH] [--history-db PATH]."""
import argparse
import asyncio
from collections import Counter
import json
from pathlib import Path
import sqlite3
import time
from urllib.parse import urlsplit
from unittest.mock import patch

import httpx
import requests

from config import Settings
from models.schemas import AssetEstimateRequest, ConfirmedEquipmentInput
from services.market_search import run_market_search_for_asset
from services.market_planner import build_search_plan
from services.valuation_engine import estimate_single_asset

ITEMS = [
    ("Air compressor", "Hyundai", "pneumatique", "stationary_machine"),
    ("Random orbital sander", "Makita", "outillage", "power_tool"),
    ("Jigsaw", "Makita", "outillage", "power_tool"),
    ("Cordless drill", "Bosch", "outillage", "power_tool"),
    ("Miter saw", "Makita", "menuiserie", "stationary_machine"),
    ("Woodworking dust collector", None, "menuiserie", "stationary_machine"),
    ("Sliding table saw", "JET", "menuiserie", "industrial_machine"),
    ("Drill press", None, "outillage", "stationary_machine"),
    ("Bandsaw", "JET", "menuiserie", "stationary_machine"),
    ("Woodworking square", None, "outillage", "measuring_tool"),
    ("Measuring tape", None, "outillage", "measuring_tool"),
]


async def run(settings, history, photograph=None):
    previous = {}
    if history:
        with sqlite3.connect(Path(history).as_uri() + "?mode=ro", uri=True) as conn:
            for name, stamp, payload in conn.execute("SELECT signature_desc,created_at,payload_json FROM market_cache ORDER BY created_at DESC"):
                d = json.loads(payload)
                if "|" in name:
                    # Local asset IDs restart with each scan. Keep the matching workshop identity.
                    expected = {f"asset_{i:03}": n.casefold().replace("woodworking dust collector","dust collector") for i,(n,*_) in enumerate(ITEMS,1)}
                    if name.split("|")[0].strip().casefold() != expected.get(d["equipment_id"]):
                        continue
                    if name.split("|")[-1].strip():
                        continue
                    previous.setdefault(d["equipment_id"], {"name": name, "retrieved": stamp, "response": d})
    eqs = [ConfirmedEquipmentInput(id=f"asset_{i:03}", name=n, brand=b, category=c, equipment_tier=t)
           for i, (n,b,c,t) in enumerate(ITEMS, 1)]
    for eq in eqs:
        old = previous.get(eq.id)
        if old and (eq.name.casefold() not in old["name"].casefold() and not (
                eq.name == "Woodworking dust collector" and "dust collector" in old["name"].casefold())):
            previous.pop(eq.id)
    eq_by_id = {eq.id: eq for eq in eqs}
    sem = asyncio.Semaphore(4)
    start = time.monotonic()
    rows = []
    calls = Counter()
    original_async = httpx.AsyncClient.send
    original_sync = requests.Session.send

    async def async_count(client, request, *args, **kwargs):
        calls[request.url.host] += 1
        return await original_async(client, request, *args, **kwargs)

    def sync_count(client, request, *args, **kwargs):
        calls[urlsplit(request.url).hostname] += 1
        return original_sync(client, request, *args, **kwargs)

    async def process(eq):
        async with sem:
            result = await run_market_search_for_asset(eq, settings)
            val = estimate_single_asset(AssetEstimateRequest(equipment=eq, offers=result.offers))
            current = val.median_used_price_tnd if val.valid_used_offers_count and not val.price_discrepancy_warning else None
            rows.append(dict(name=eq.name, completed_s=round(time.monotonic()-start,2),
                             current_tnd=str(current) if current is not None else None,
                             contributes=current is not None, reference=bool(result.offers),
                             valuation=val.model_dump(mode="json"), search=result.model_dump(mode="json"),
                             previous=previous.get(eq.id)))
    vision = None
    with patch.object(httpx.AsyncClient, "send", async_count), patch.object(requests.Session, "send", sync_count):
        if photograph:
            import base64
            from models.schemas import ImagePayload
            from services.vision_service import detect_equipment_from_images
            path = Path(photograph)
            image = ImagePayload(image_id="workshop", filename="workshop.jpg",
                                 base64_data=base64.b64encode(path.read_bytes()).decode())
            try:
                detection = await detect_equipment_from_images([image], settings)
                vision = dict(elapsed_s=round(time.monotonic()-start, 2), provider=detection.provider_used,
                              items=[e.model_dump(mode="json", include={"name","brand","model","equipment_tier","specifications"}) for e in detection.equipment])
                for eq in eqs:
                    matches = [d for d in detection.equipment if d.name.casefold() == eq.name.casefold()
                               and (d.brand or "").casefold() == (eq.brand or "").casefold()]
                    if len(matches) == 1:
                        eq.cropped_thumbnail_url = matches[0].cropped_thumbnail_url
                        eq.name_tn = matches[0].name_tn
                        eq.specifications = matches[0].specifications
            except Exception as exc:
                vision = dict(error=type(exc).__name__, elapsed_s=round(time.monotonic()-start,2))

        await asyncio.gather(*(process(eq_by_id[p.equipment_id]) for p in build_search_plan(eqs)))
    stats = dict(current_coverage_pct=round(100*sum(r["contributes"] for r in rows)/len(rows),1), reference_coverage_pct=round(100*sum(r["reference"] for r in rows)/len(rows),1), current_count=sum(r["contributes"] for r in rows), reference_count=sum(r["reference"] for r in rows),
                 items=len(rows), first_result_s=rows[0]["completed_s"], elapsed_s=round(time.monotonic()-start,2),
                 provider_http_attempts={h:n for h,n in calls.items() if h in
                  ("generativelanguage.googleapis.com","api.groq.com","api.tavily.com","serpapi.com","open.er-api.com")},
                 reviewed_precision=None, current_total_tnd=sum(float(r["current_tnd"]) for r in rows if r["contributes"]) if any(r["contributes"] for r in rows) else None)
    folder = Path(__file__).parent
    report = dict(scope="Fixed 11-item pricing benchmark using supplied workshop identities. Unspecified models and conditions remain unknown.",
                  vision_replay=vision, metrics=stats, items=rows)
    (folder/"workshop.json").write_text(json.dumps(report,ensure_ascii=False,indent=2), encoding="utf8")
    lines = ["# Woodworking workshop pricing replay",report["scope"],"## Vision replay",json.dumps(vision,ensure_ascii=False,indent=2),"## Measurements",json.dumps(stats,ensure_ascii=False,indent=2)]
    for row in rows:
        s = row["search"]
        lines.extend(["## "+row["name"], "Identity: "+json.dumps(s["identity"], ensure_ascii=False),
                      "Current value (TND): "+str(row["current_tnd"]), "Confidence: "+row["valuation"]["confidence"],
                      "Included in current total: "+str(row["contributes"]), "Diagnostics: "+", ".join(s["diagnostic_reasons"])])
        for step in s["search_trace"]:
            lines.append("- "+json.dumps(step, ensure_ascii=False))
        for label, key in [("Accepted","offers"),("Rejected","rejected_offers")]:
            lines.append("### "+label)
            lines.extend("- "+json.dumps(o,ensure_ascii=False) for o in s[key])
            if not s[key]:
                lines.append("None.")
    (folder/"workshop.md").write_text("\n\n".join(lines), encoding="utf8")
    print(json.dumps(stats),flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--settings-file")
    parser.add_argument("--history-db")
    parser.add_argument("--photograph")
    args = parser.parse_args()
    asyncio.run(run(Settings(_env_file=args.settings_file) if args.settings_file else Settings(), args.history_db, args.photograph))
