"""Module A router: CPU Scheduling, Contiguous Memory Allocation & Cluster Workload Allocation."""
from fastapi import APIRouter

from ..engines.allocator.cpu_scheduler import simulate_cpu_schedule
from ..engines.allocator.memory_allocator import simulate_memory_allocation
from ..engines.allocator.workload_allocator import simulate_workload_allocation
from ..schemas.allocator import (
    ClusterAllocRequest,
    ClusterCompareRequest,
    CpuCompareRequest,
    CpuScheduleRequest,
    MemoryAllocRequest,
    MemoryCompareRequest,
)

router = APIRouter(prefix="/api/allocator", tags=["Module A: Resource Allocation Engine"])


@router.post("/cpu/simulate")
async def cpu_simulate(req: CpuScheduleRequest):
    procs = [p.model_dump(by_alias=True) for p in req.processes]
    res = simulate_cpu_schedule(req.cpu_cores, req.algorithm, procs, req.quantum, req.aging_interval)
    return {"ok": True, **res}


@router.post("/cpu/compare")
async def cpu_compare(req: CpuCompareRequest):
    procs = [p.model_dump(by_alias=True) for p in req.processes]
    results = [
        simulate_cpu_schedule(req.cpu_cores, algo, procs, req.quantum, req.aging_interval)
        for algo in req.algorithms
    ]
    return {"ok": True, "mode": "cpu", "results": results}


@router.post("/memory/simulate")
async def memory_simulate(req: MemoryAllocRequest):
    reqs = [r.model_dump(by_alias=True) for r in req.requests]
    res = simulate_memory_allocation(req.total_memory_mb, req.algorithm, reqs)
    return {"ok": True, **res}


@router.post("/memory/compare")
async def memory_compare(req: MemoryCompareRequest):
    reqs = [r.model_dump(by_alias=True) for r in req.requests]
    results = [
        simulate_memory_allocation(req.total_memory_mb, algo, reqs)
        for algo in ("FIRST_FIT", "BEST_FIT")
    ]
    return {"ok": True, "mode": "memory", "results": results}


@router.post("/cluster/simulate")
async def cluster_simulate(req: ClusterAllocRequest):
    items = [w.model_dump(by_alias=True) for w in req.workloads]
    res = simulate_workload_allocation(req.cpu_capacity, req.memory_capacity_mb, req.algorithm, items)
    return {"ok": True, **res}


@router.post("/cluster/compare")
async def cluster_compare(req: ClusterCompareRequest):
    items = [w.model_dump(by_alias=True) for w in req.workloads]
    results = [
        simulate_workload_allocation(req.cpu_capacity, req.memory_capacity_mb, algo, items)
        for algo in ("FCFS", "PRIORITY", "WEIGHTED_FAIR")
    ]
    return {"ok": True, "mode": "cluster", "results": results}
