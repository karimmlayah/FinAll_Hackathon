from __future__ import annotations

from typing import Dict, List, Tuple

from models.schemas import ConfirmedEquipmentInput, SearchPlanItem
from services.market_cache import canonical_market_signature

TIER_PRIORITY = {
    "industrial_machine": 1,
    "stationary_machine": 2,
    "power_tool": 3,
    "measuring_tool": 6,
    "workbench_fixture": 4,
    "manual_tool": 5,
}

ACCESSORY_KEYWORDS = (
    "tuyau",
    "hose",
    "raccord",
    "cable",
    "câble",
    "lame",
    "blade",
    "foret",
    "drill bit",
    "support",
    "socle",
)


def _is_probable_accessory(eq: ConfirmedEquipmentInput) -> bool:
    name_l = eq.name.lower()
    return any(k in name_l for k in ACCESSORY_KEYWORDS)


def build_search_plan(
    equipment_list: List[ConfirmedEquipmentInput],
    search_mode: str = "fast",
    include_fb: bool = False,
) -> List[SearchPlanItem]:
    """
    Plan searches intelligently:
    - Skip excluded items.
    - Prioritize major industrial/stationary/power equipment first.
    - Deduplicate identical/compatible market query signatures so we never run duplicate searches.
    - Suggest excluding accessories when a parent machine is present in the inventory.
    """
    has_major_machine = any(
        not e.exclude_from_valuation
        and e.equipment_tier in ("industrial_machine", "stationary_machine")
        for e in equipment_list
    )

    ordered = sorted(
        equipment_list,
        key=lambda e: (
            1 if e.exclude_from_valuation else 0,
            TIER_PRIORITY.get(e.equipment_tier, 5),
            0 if (e.brand or e.model) else 1,
            e.name.lower(),
        ),
    )

    seen_signatures: Dict[str, str] = {}
    plan: List[SearchPlanItem] = []

    for rank, eq in enumerate(ordered, start=1):
        sig = canonical_market_signature(
            eq, search_mode=search_mode, include_fb=include_fb
        )
        if eq.exclude_from_valuation:
            plan.append(
                SearchPlanItem(
                    equipment_id=eq.id,
                    name=eq.name,
                    priority_rank=rank,
                    canonical_signature=sig,
                    action="skip_excluded",
                )
            )
            continue

        suggestion = None
        if has_major_machine and _is_probable_accessory(eq):
            suggestion = (
                "Accessoire probable déjà inclus avec une machine principale — "
                "vous pouvez l'exclure de la valorisation."
            )

        if sig in seen_signatures:
            plan.append(
                SearchPlanItem(
                    equipment_id=eq.id,
                    name=eq.name,
                    priority_rank=rank,
                    canonical_signature=sig,
                    action="reuse_signature",
                    shared_with_id=seen_signatures[sig],
                    accessory_suggestion=suggestion,
                )
            )
        else:
            seen_signatures[sig] = eq.id
            plan.append(
                SearchPlanItem(
                    equipment_id=eq.id,
                    name=eq.name,
                    priority_rank=rank,
                    canonical_signature=sig,
                    action="search",
                    accessory_suggestion=suggestion,
                )
            )

    return plan
