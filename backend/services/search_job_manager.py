from __future__ import annotations

import asyncio
import time
import uuid
from dataclasses import dataclass, field
from typing import Dict, List, Optional

from config import Settings
from models.schemas import (
    AssetEstimateRequest,
    AssetSearchResponse,
    AssetValuation,
    ConfirmedEquipmentInput,
    SearchJobCreateRequest,
    SearchJobCreateResponse,
    SearchJobItemState,
    SearchJobStatusResponse,
    SearchPlanItem,
)
from services.market_planner import build_search_plan
from services.market_search import run_market_search_for_asset
from services.valuation_engine import estimate_single_asset


@dataclass
class _SearchJob:
    job_id: str
    settings: Settings
    search_mode: str
    include_fb: bool
    demo_mode: bool
    equipment_by_id: Dict[str, ConfirmedEquipmentInput]
    plan: List[SearchPlanItem]
    status: str = "running"
    created_monotonic: float = field(default_factory=time.monotonic)
    time_to_first_result_ms: Optional[int] = None
    current_asset_name: Optional[str] = None
    current_stage: str = "Planification des recherches..."
    item_states: Dict[str, SearchJobItemState] = field(default_factory=dict)
    results_by_asset_id: Dict[str, AssetSearchResponse] = field(default_factory=dict)
    valuations_by_asset_id: Dict[str, AssetValuation] = field(default_factory=dict)
    warnings: List[str] = field(default_factory=list)
    cancelled: bool = False
    task_handle: Optional[asyncio.Task] = None


class SearchJobManager:
    def __init__(self) -> None:
        self._jobs: Dict[str, _SearchJob] = {}

    def create_job(
        self, req: SearchJobCreateRequest, settings: Settings
    ) -> SearchJobCreateResponse:
        job_id = f"sjob_{uuid.uuid4().hex[:12]}"
        plan = build_search_plan(
            req.equipment,
            search_mode=req.search_mode,
            include_fb=req.include_facebook_marketplace,
        )
        eq_by_id = {e.id: e for e in req.equipment}
        item_states: Dict[str, SearchJobItemState] = {}
        planned_searches = 0
        skipped_assets = 0

        for p in plan:
            if p.action == "skip_excluded":
                skipped_assets += 1
                item_states[p.equipment_id] = SearchJobItemState(
                    equipment_id=p.equipment_id,
                    name=p.name,
                    status="skipped",
                    stage="Exclu de la valorisation",
                )
            else:
                if p.action == "search":
                    planned_searches += 1
                item_states[p.equipment_id] = SearchJobItemState(
                    equipment_id=p.equipment_id,
                    name=p.name,
                    status="pending",
                    stage="En file d'attente",
                )

        job = _SearchJob(
            job_id=job_id,
            settings=settings,
            search_mode=req.search_mode,
            include_fb=req.include_facebook_marketplace,
            demo_mode=req.demo_mode,
            equipment_by_id=eq_by_id,
            plan=plan,
            item_states=item_states,
        )
        for p in plan:
            if p.accessory_suggestion:
                job.warnings.append(f"{p.name} : {p.accessory_suggestion}")

        self._jobs[job_id] = job
        job.task_handle = asyncio.create_task(self._run_job(job))

        return SearchJobCreateResponse(
            job_id=job_id,
            total_assets=len(req.equipment),
            planned_searches=planned_searches,
            skipped_assets=skipped_assets,
            plan=plan,
        )

    async def _run_single_item(
        self,
        job: _SearchJob,
        eq: ConfirmedEquipmentInput,
        sem: asyncio.Semaphore,
    ) -> None:
        if job.cancelled:
            job.item_states[eq.id].status = "cancelled"
            job.item_states[eq.id].stage = "Annulé"
            return

        async with sem:
            if job.cancelled:
                job.item_states[eq.id].status = "cancelled"
                job.item_states[eq.id].stage = "Annulé"
                return

            st = job.item_states[eq.id]
            st.status = "running"
            st.stage = "Recherche Tavily + SerpAPI..."
            job.current_asset_name = eq.name
            job.current_stage = f"Recherche : {eq.name}"

            try:
                res = await run_market_search_for_asset(
                    equipment=eq,
                    settings=job.settings,
                    include_facebook_marketplace=job.include_fb,
                    broaden_search=(job.search_mode == "deep"),
                    demo_mode=job.demo_mode,
                    search_mode=job.search_mode,
                )
                val = estimate_single_asset(
                    AssetEstimateRequest(equipment=eq, offers=res.offers)
                )
                job.results_by_asset_id[eq.id] = res
                job.valuations_by_asset_id[eq.id] = val
                st.status = "completed"
                st.stage = "Terminé (cache)" if res.cache_hit else "Terminé"
                st.offers_count = len(res.offers)
                st.cache_hit = res.cache_hit
                st.cached_at = res.cached_at
                st.valuation_status = val.status
                if job.time_to_first_result_ms is None:
                    job.time_to_first_result_ms = int(
                        (time.monotonic() - job.created_monotonic) * 1000
                    )
            except Exception as exc:
                st.status = "failed"
                st.stage = "Erreur / quota"
                st.error = str(exc)[:180]

    async def _run_job(self, job: _SearchJob) -> None:
        sem = asyncio.Semaphore(4)
        primary_items = [
            p for p in job.plan if p.action == "search"
        ]
        reused_items = [
            p for p in job.plan if p.action == "reuse_signature" and p.shared_with_id
        ]

        await asyncio.gather(
            *[
                self._run_single_item(job, job.equipment_by_id[p.equipment_id], sem)
                for p in primary_items
            ],
            return_exceptions=True,
        )

        # Propagate compatible cached/shared market results to identical signatures
        for p in reused_items:
            st = job.item_states[p.equipment_id]
            eq = job.equipment_by_id[p.equipment_id]
            src_res = job.results_by_asset_id.get(p.shared_with_id or "")
            if src_res is not None:
                cloned = src_res.model_copy(
                    update={"equipment_id": eq.id, "cache_hit": True}
                )
                val = estimate_single_asset(
                    AssetEstimateRequest(equipment=eq, offers=cloned.offers)
                )
                job.results_by_asset_id[eq.id] = cloned
                job.valuations_by_asset_id[eq.id] = val
                st.status = "completed"
                st.stage = "Réutilisé (signature compatible)"
                st.offers_count = len(cloned.offers)
                st.cache_hit = True
                st.cached_at = cloned.cached_at
                st.valuation_status = val.status
            elif job.cancelled:
                st.status = "cancelled"
                st.stage = "Annulé"
            else:
                await self._run_single_item(job, eq, sem)

        if job.cancelled:
            job.status = "cancelled"
            job.current_stage = "Recherche annulée (résultats partiels conservés)"
        else:
            failed = sum(1 for s in job.item_states.values() if s.status == "failed")
            job.status = "partial" if failed > 0 else "completed"
            job.current_stage = "Terminé"
            job.current_asset_name = None

    def get_status(self, job_id: str) -> SearchJobStatusResponse:
        job = self._jobs.get(job_id)
        if not job:
            raise KeyError(f"Job '{job_id}' introuvable.")

        items = [job.item_states[p.equipment_id] for p in job.plan]
        active_items = [s for s in items if s.status != "skipped"]
        completed_count = sum(1 for s in active_items if s.status == "completed")
        failed_count = sum(1 for s in active_items if s.status == "failed")

        tot_queries = sum(
            len(r.queries_executed) for r in job.results_by_asset_id.values()
        )
        tot_det = sum(
            r.deterministic_offers_count for r in job.results_by_asset_id.values()
        )
        tot_llm = sum(
            r.llm_offers_count for r in job.results_by_asset_id.values()
        )

        return SearchJobStatusResponse(
            job_id=job.job_id,
            status=job.status,  # type: ignore[arg-type]
            search_mode=job.search_mode,  # type: ignore[arg-type]
            total_count=len(active_items),
            completed_count=completed_count,
            failed_count=failed_count,
            current_asset_name=job.current_asset_name,
            current_stage=job.current_stage,
            elapsed_ms=int((time.monotonic() - job.created_monotonic) * 1000),
            time_to_first_result_ms=job.time_to_first_result_ms,
            items=items,
            results_by_asset_id=job.results_by_asset_id,
            valuations_by_asset_id=job.valuations_by_asset_id,
            warnings=job.warnings,
            metrics={
                "queries_executed": tot_queries,
                "deterministic_offers": tot_det,
                "llm_offers": tot_llm,
            },
        )

    def cancel_job(self, job_id: str) -> SearchJobStatusResponse:
        job = self._jobs.get(job_id)
        if not job:
            raise KeyError(f"Job '{job_id}' introuvable.")
        job.cancelled = True
        for st in job.item_states.values():
            if st.status == "pending":
                st.status = "cancelled"
                st.stage = "Annulé"
        job.status = "cancelled"
        job.current_stage = "Recherche annulée (résultats disponibles conservés)"
        return self.get_status(job_id)

    async def retry_asset(
        self, job_id: str, asset_id: str
    ) -> SearchJobStatusResponse:
        job = self._jobs.get(job_id)
        if not job:
            raise KeyError(f"Job '{job_id}' introuvable.")
        eq = job.equipment_by_id.get(asset_id)
        if not eq:
            raise KeyError(f"Équipement '{asset_id}' introuvable dans ce job.")
        job.cancelled = False
        sem = asyncio.Semaphore(1)
        await self._run_single_item(job, eq, sem)
        failed = sum(1 for s in job.item_states.values() if s.status == "failed")
        job.status = "partial" if failed > 0 else "completed"
        return self.get_status(job_id)


shared_search_job_manager = SearchJobManager()
