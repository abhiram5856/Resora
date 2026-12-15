"""Module B router: Cache Engine simulation, comparison, workloads, capacity optimization & benchmarks."""
import json
import re

from fastapi import APIRouter, Query

from .. import config
from ..engines.java_bridge import ResoraEngineError, call_engine
from ..schemas.cache import (
    BenchmarkRequest,
    CompareRequest,
    OptimizeCapacityRequest,
    SimulateRequest,
    SimulateWorkloadRequest,
    WorkloadRequest,
)

router = APIRouter(prefix="/api/cache", tags=["Module B: Cache Engine"])

_SUITE_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")


@router.post("/simulate")
async def simulate(req: SimulateRequest):
    return await call_engine(req.to_engine("simulate"))


@router.post("/compare")
async def compare(req: CompareRequest):
    return await call_engine(req.to_engine("compare"))


@router.post("/workload")
async def workload(req: WorkloadRequest):
    return await call_engine(req.to_engine("workload"), timeout=config.WORKLOAD_TIMEOUT)


@router.post("/simulate-workload")
async def simulate_workload(req: SimulateWorkloadRequest):
    wl = await call_engine(req.workload_payload(), timeout=config.WORKLOAD_TIMEOUT)
    cmp = await call_engine(
        {
            "command": "compare",
            "capacity": req.capacity,
            "requests": wl["requests"],
            "algorithms": req.algorithms,
            "implementation": req.implementation,
            "includeSteps": False,
            "ttlTicks": req.ttl_ticks,
            "seed": req.seed or 42,
            "entrySizeBytes": req.entry_size_bytes,
        },
        timeout=config.WORKLOAD_TIMEOUT,
    )
    return {
        "ok": True,
        "workloadDescription": wl["description"],
        "numRequests": len(wl["requests"]),
        "capacity": req.capacity,
        "implementation": req.implementation,
        "results": cmp["results"],
    }


@router.post("/optimize-capacity")
async def optimize_capacity(req: OptimizeCapacityRequest):
    workload_description = None
    if req.workload is not None:
        wl = await call_engine(req.workload.to_engine("workload"), timeout=config.WORKLOAD_TIMEOUT)
        requests = wl["requests"]
        workload_description = wl["description"]
    else:
        requests = req.requests or []

    payload = {
        "command": "optimize_capacity",
        "requests": requests,
        "capacities": req.capacities,
        "algorithms": req.algorithms,
        "implementation": req.implementation,
        "entrySizeBytes": req.entry_size_bytes,
        "objective": req.objective,
        "targetHitRatio": req.target_hit_ratio,
        "ttlTicks": req.ttl_ticks,
        "seed": req.seed,
    }
    if req.max_memory_bytes is not None:
        payload["maxMemoryBytes"] = req.max_memory_bytes

    res = await call_engine(payload, timeout=config.WORKLOAD_TIMEOUT)
    if workload_description:
        res["workloadDescription"] = workload_description
    return res


@router.post("/benchmark")
async def benchmark(req: BenchmarkRequest):
    return await call_engine(req.to_engine("benchmark"), timeout=config.BENCHMARK_TIMEOUT)


def _suite_file(suite: str):
    if not _SUITE_RE.fullmatch(suite):
        raise ResoraEngineError("Invalid suite name (use letters, digits, '-' or '_').", 400)
    path = (config.RESULTS_DIR / suite / "benchmark.json").resolve()
    if config.RESULTS_DIR.resolve() not in path.parents:
        raise ResoraEngineError("Invalid suite name.", 400)
    if not path.is_file():
        raise ResoraEngineError(f"Unknown suite '{suite}'.", 404)
    return path


@router.get("/benchmarks/suites")
async def list_suites():
    suites = sorted(
        p.parent.name for p in config.RESULTS_DIR.glob("*/benchmark.json")
    ) if config.RESULTS_DIR.is_dir() else []
    return {"ok": True, "suites": suites}


@router.get("/benchmarks/saved")
async def saved_benchmark(suite: str = Query("e1-cap100")):
    data = json.loads(_suite_file(suite).read_text(encoding="utf-8"))
    return {"ok": True, "suite": suite, **data}
