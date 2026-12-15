"""Multi-resource cluster workload allocator (FCFS, PRIORITY, WEIGHTED_FAIR)."""
from dataclasses import dataclass
from typing import Any


@dataclass
class _WorkloadItem:
    id: str
    cpu_demand: float
    memory_demand: float
    priority: int
    weight: float
    arrival: int
    duration: int
    order: int
    start: int | None = None
    finish: int | None = None
    weighted_service: float = 0.0


def simulate_workload_allocation(
    cpu_capacity: float,
    memory_capacity_mb: float,
    algorithm: str,
    workloads: list[dict[str, Any]],
) -> dict[str, Any]:
    algo = algorithm.upper()
    if algo not in ("FCFS", "PRIORITY", "WEIGHTED_FAIR"):
        raise ValueError(f"Unsupported workload allocation algorithm '{algorithm}'")

    items = [
        _WorkloadItem(
            id=w["id"],
            cpu_demand=float(w["cpuDemand"]),
            memory_demand=float(w["memoryDemand"]),
            priority=int(w.get("priority", 1)),
            weight=max(0.1, float(w.get("weight", 1.0))),
            arrival=int(w["arrivalTick"]),
            duration=int(w["durationTicks"]),
            order=idx,
        )
        for idx, w in enumerate(workloads)
    ]

    unschedulable: list[dict[str, Any]] = []
    schedulable: list[_WorkloadItem] = []
    for item in items:
        if item.cpu_demand > cpu_capacity or item.memory_demand > memory_capacity_mb:
            unschedulable.append(
                {
                    "id": item.id,
                    "reason": (
                        f"Exceeds cluster limits: requests ({item.cpu_demand} CPU, {item.memory_demand} MB) "
                        f"> capacity ({cpu_capacity} CPU, {memory_capacity_mb} MB)."
                    ),
                }
            )
        else:
            schedulable.append(item)

    pending = sorted(schedulable, key=lambda x: (x.arrival, x.order))
    waiting: list[_WorkloadItem] = []
    running: list[_WorkloadItem] = []
    decisions: list[dict[str, Any]] = []
    timeline: list[dict[str, Any]] = []
    completed = 0
    total = len(schedulable)
    contention_ticks = 0
    underutilized_ticks = 0
    overutilized_ticks = 0

    t = 0
    max_ticks = sum(w.duration for w in schedulable) + max((w.arrival for w in schedulable), default=0) + 50

    while completed < total and t <= max_ticks:
        # 1. Complete workloads finishing at tick t
        still_running = []
        for w in running:
            if w.finish is not None and w.finish <= t:
                completed += 1
                decisions.append(
                    {
                        "tick": t,
                        "action": "COMPLETE",
                        "targetId": w.id,
                        "reason": f"{w.id} finished, releasing {w.cpu_demand} CPU & {w.memory_demand} MB RAM.",
                    }
                )
            else:
                still_running.append(w)
        running = still_running

        if completed == total:
            break

        # 2. Enqueue arrivals
        while pending and pending[0].arrival <= t:
            arrived = pending.pop(0)
            waiting.append(arrived)

        used_cpu = sum(r.cpu_demand for r in running)
        used_mem = sum(r.memory_demand for r in running)

        # 3. Admit waiting workloads according to allocation strategy
        if algo == "FCFS":
            while waiting:
                head = waiting[0]
                if used_cpu + head.cpu_demand <= cpu_capacity + 1e-9 and used_mem + head.memory_demand <= memory_capacity_mb + 1e-9:
                    waiting.pop(0)
                    head.start = t
                    head.finish = t + head.duration
                    running.append(head)
                    used_cpu += head.cpu_demand
                    used_mem += head.memory_demand
                    decisions.append(
                        {
                            "tick": t,
                            "action": "ADMIT",
                            "targetId": head.id,
                            "reason": f"FCFS admitted {head.id} (CPU={head.cpu_demand}, RAM={head.memory_demand} MB).",
                        }
                    )
                else:
                    decisions.append(
                        {
                            "tick": t,
                            "action": "CONTENTION",
                            "targetId": head.id,
                            "reason": (
                                f"Head-of-line {head.id} blocked (needs {head.cpu_demand} CPU / {head.memory_demand} MB; "
                                f"free {cpu_capacity - used_cpu:.1f} CPU / {memory_capacity_mb - used_mem:.0f} MB)."
                            ),
                        }
                    )
                    break
        else:
            if algo == "PRIORITY":
                waiting.sort(key=lambda w: (-w.priority, w.arrival, w.order))
            else:  # WEIGHTED_FAIR: lowest (wait-adjusted weighted share) / weight priority
                waiting.sort(
                    key=lambda w: (
                        -((t - w.arrival + 1) * w.weight),
                        w.arrival,
                        w.order,
                    )
                )

            admitted_ids = set()
            for candidate in list(waiting):
                if (
                    used_cpu + candidate.cpu_demand <= cpu_capacity + 1e-9
                    and used_mem + candidate.memory_demand <= memory_capacity_mb + 1e-9
                ):
                    admitted_ids.add(candidate.id)
                    candidate.start = t
                    candidate.finish = t + candidate.duration
                    running.append(candidate)
                    used_cpu += candidate.cpu_demand
                    used_mem += candidate.memory_demand
                    why = (
                        f"Priority={candidate.priority}"
                        if algo == "PRIORITY"
                        else f"Weighted Fair score={(t - candidate.arrival + 1) * candidate.weight:.1f} (weight={candidate.weight})"
                    )
                    decisions.append(
                        {
                            "tick": t,
                            "action": "ADMIT",
                            "targetId": candidate.id,
                            "reason": f"{algo} admitted {candidate.id} ({why}).",
                        }
                    )
            waiting = [w for w in waiting if w.id not in admitted_ids]

        cpu_pct = (used_cpu / cpu_capacity) * 100.0
        mem_pct = (used_mem / memory_capacity_mb) * 100.0
        if waiting:
            contention_ticks += 1
        if cpu_pct < 30.0 and mem_pct < 30.0 and (running or waiting):
            underutilized_ticks += 1
        if cpu_pct >= 85.0 or mem_pct >= 85.0:
            overutilized_ticks += 1

        timeline.append(
            {
                "tick": t,
                "cpuUsed": used_cpu,
                "memoryUsedMb": used_mem,
                "cpuUtilizationPct": cpu_pct,
                "memoryUtilizationPct": mem_pct,
                "runningCount": len(running),
                "waitingCount": len(waiting),
            }
        )
        t += 1

    makespan = max(1, t)
    avg_cpu = sum(x["cpuUtilizationPct"] for x in timeline) / len(timeline) if timeline else 0.0
    avg_mem = sum(x["memoryUtilizationPct"] for x in timeline) / len(timeline) if timeline else 0.0
    waits = [(w.start - w.arrival) for w in schedulable if w.start is not None]
    tats = [(w.finish - w.arrival) for w in schedulable if w.finish is not None]
    rates = [(w.duration / max(1, (w.finish or t) - w.arrival)) / w.weight for w in schedulable if w.finish is not None]
    s_rates = sum(rates)
    sq_rates = sum(r * r for r in rates)
    fairness = (s_rates * s_rates) / (len(rates) * sq_rates) if sq_rates > 0 else 1.0

    starvation_warnings = [
        f"{w.id} waited {w.start - w.arrival} ticks in queue due to resource contention."
        for w in schedulable
        if w.start is not None and (w.start - w.arrival) >= 10
    ]

    return {
        "mode": "cluster",
        "algorithm": algo,
        "makespan": t,
        "metrics": {
            "avgCpuUtilization": avg_cpu / 100.0,
            "avgMemoryUtilization": avg_mem / 100.0,
            "allocationEfficiency": ((avg_cpu + avg_mem) / 2.0) / 100.0,
            "avgWaitingTime": sum(waits) / len(waits) if waits else 0.0,
            "avgTurnaroundTime": sum(tats) / len(tats) if tats else 0.0,
            "throughput": completed / makespan,
            "completionRate": completed / len(items) if items else 1.0,
            "contentionTicks": contention_ticks,
            "underutilizedTicks": underutilized_ticks,
            "overutilizedTicks": overutilized_ticks,
            "jainsFairnessIndex": fairness,
        },
        "unschedulable": unschedulable,
        "starvationWarnings": starvation_warnings,
        "workloads": [
            {
                "id": w.id,
                "cpuDemand": w.cpu_demand,
                "memoryDemand": w.memory_demand,
                "priority": w.priority,
                "weight": w.weight,
                "arrivalTime": w.arrival,
                "startTime": w.start,
                "finishTime": w.finish,
                "waitingTime": (w.start - w.arrival) if w.start is not None else None,
            }
            for w in schedulable
        ],
        "timeline": timeline,
        "decisionLog": decisions[:200],
        "simulationAssumption": "Discrete-tick multi-resource admission model enforcing strict CPU and RAM ceilings simultaneously without preemption.",
    }
