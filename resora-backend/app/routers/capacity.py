"""Module E router: Integrated Capacity Planning & Optimization."""
from fastapi import APIRouter

from ..engines.capacity.planner import SCENARIO_PROFILES, plan_capacity
from ..schemas.capacity import CapacityPlanRequest

router = APIRouter(prefix="/api/capacity", tags=["Module E: Capacity Planning"])


@router.get("/scenarios")
async def list_scenarios():
    return {
        "ok": True,
        "scenarios": [
            {"id": k, "label": v["label"], "description": v["description"]}
            for k, v in SCENARIO_PROFILES.items()
        ],
    }


@router.post("/plan")
async def run_capacity_plan(req: CapacityPlanRequest):
    payload = req.model_dump(by_alias=True)
    res = await plan_capacity(payload)
    return {"ok": True, **res}
