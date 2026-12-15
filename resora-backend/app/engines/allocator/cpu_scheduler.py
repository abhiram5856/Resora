"""CPU process scheduling simulator (FCFS, SJF, PRIORITY, ROUND_ROBIN)."""
from dataclasses import dataclass
from typing import Any


@dataclass
class _CpuJob:
    id: str
    arrival: int
    burst: int
    priority: int
    order: int
    remaining: int
    first_start: int | None = None
    finish: int | None = None
    ready_since: int = 0


def _jains_fairness(values: list[float]) -> float:
    if not values:
        return 1.0
    s = sum(values)
    sq = sum(v * v for v in values)
    if sq == 0:
        return 1.0
    return (s * s) / (len(values) * sq)


def simulate_cpu_schedule(
    cpu_cores: int,
    algorithm: str,
    processes: list[dict[str, Any]],
    quantum: int = 2,
    aging_interval: int = 0,
) -> dict[str, Any]:
    algo = algorithm.upper()
    jobs = [
        _CpuJob(
            id=p["id"],
            arrival=int(p["arrivalTime"]),
            burst=int(p["burstTime"]),
            priority=int(p.get("priority", 1)),
            order=idx,
            remaining=int(p["burstTime"]),
            ready_since=int(p["arrivalTime"]),
        )
        for idx, p in enumerate(processes)
    ]
    pending = sorted(jobs, key=lambda j: (j.arrival, j.order))
    ready: list[_CpuJob] = []
    cores: list[dict[str, Any] | None] = [None] * cpu_cores
    gantt: list[dict[str, Any]] = []
    timeline: list[dict[str, Any]] = []
    decisions: list[dict[str, Any]] = []
    context_switches = 0
    completed = 0
    total = len(jobs)

    t = 0
    max_ticks = sum(j.burst for j in jobs) + max((j.arrival for j in jobs), default=0) + 50
    busy_core_ticks = 0

    while completed < total and t <= max_ticks:
        # 1. Admit newly arriving processes at tick t
        while pending and pending[0].arrival <= t:
            arrived = pending.pop(0)
            arrived.ready_since = t
            ready.append(arrived)

        # 2. Check running cores for completion or RR quantum expiry
        for cid in range(cpu_cores):
            slot = cores[cid]
            if slot is None:
                continue
            job: _CpuJob = slot["job"]
            if job.remaining == 0:
                job.finish = t
                completed += 1
                decisions.append(
                    {
                        "tick": t,
                        "action": "COMPLETE",
                        "targetId": job.id,
                        "reason": f"{job.id} completed execution on Core {cid} (turnaround={t - job.arrival} ticks).",
                    }
                )
                cores[cid] = None
            elif algo == "ROUND_ROBIN" and slot["slice"] >= quantum and ready:
                context_switches += 1
                job.ready_since = t
                ready.append(job)
                decisions.append(
                    {
                        "tick": t,
                        "action": "PREEMPT",
                        "targetId": job.id,
                        "reason": f"Quantum ({quantum}) expired for {job.id} on Core {cid}; rotated to tail of ready queue.",
                    }
                )
                cores[cid] = None

        if completed == total:
            break

        # 3. Dispatch idle cores
        for cid in range(cpu_cores):
            if cores[cid] is not None or not ready:
                continue
            if algo == "FCFS" or algo == "ROUND_ROBIN":
                chosen = ready.pop(0)
                why = (
                    f"Head of FIFO queue (arrived t={chosen.arrival})."
                    if algo == "FCFS"
                    else f"Next in Round-Robin queue (quantum={quantum})."
                )
            elif algo == "SJF":
                chosen = min(ready, key=lambda j: (j.remaining, j.arrival, j.order))
                ready.remove(chosen)
                why = f"Shortest burst ({chosen.burst} ticks) among {len(ready) + 1} ready jobs."
            elif algo == "PRIORITY":
                def eff_prio(j: _CpuJob) -> int:
                    if aging_interval <= 0:
                        return j.priority
                    return j.priority + ((t - j.ready_since) // aging_interval)

                chosen = max(ready, key=lambda j: (eff_prio(j), -j.arrival, -j.order))
                ready.remove(chosen)
                ep = eff_prio(chosen)
                aging_note = f" (aged from {chosen.priority} to {ep})" if ep != chosen.priority else ""
                why = f"Highest priority={ep}{aging_note} among waiting jobs."
            else:
                raise ValueError(f"Unsupported CPU scheduling algorithm '{algorithm}'")

            if chosen.first_start is None:
                chosen.first_start = t
            cores[cid] = {"job": chosen, "slice": 0}
            decisions.append(
                {
                    "tick": t,
                    "action": "DISPATCH",
                    "targetId": chosen.id,
                    "reason": f"Assigned {chosen.id} to Core {cid}: {why}",
                }
            )

        # 4. Execute 1 tick
        active_now = 0
        for cid in range(cpu_cores):
            slot = cores[cid]
            if slot is None:
                continue
            active_now += 1
            busy_core_ticks += 1
            job = slot["job"]
            job.remaining -= 1
            slot["slice"] += 1
            if gantt and gantt[-1]["coreId"] == cid and gantt[-1]["processId"] == job.id and gantt[-1]["endTick"] == t:
                gantt[-1]["endTick"] = t + 1
            else:
                gantt.append({"coreId": cid, "processId": job.id, "startTick": t, "endTick": t + 1})

        timeline.append(
            {
                "tick": t,
                "activeCores": active_now,
                "waitingCount": len(ready),
                "cpuUtilizationPct": (active_now / cpu_cores) * 100.0,
            }
        )
        t += 1

    makespan = max(1, t)
    per_process = []
    waits = []
    turnarounds = []
    responses = []
    service_rates = []
    starvation_warnings = []

    max_burst = max((j.burst for j in jobs), default=1)
    for j in jobs:
        finish = j.finish if j.finish is not None else t
        start = j.first_start if j.first_start is not None else finish
        tat = finish - j.arrival
        wait = tat - j.burst
        resp = start - j.arrival
        waits.append(wait)
        turnarounds.append(tat)
        responses.append(resp)
        service_rates.append(j.burst / max(1, tat))

        if wait >= max(10, 3 * max_burst):
            starvation_warnings.append(
                f"{j.id} waited {wait} ticks (>= 3x max burst {max_burst}) due to lower priority / longer burst."
            )

        per_process.append(
            {
                "id": j.id,
                "arrivalTime": j.arrival,
                "burstTime": j.burst,
                "priority": j.priority,
                "startTime": start,
                "finishTime": finish,
                "waitingTime": wait,
                "turnaroundTime": tat,
                "responseTime": resp,
            }
        )

    return {
        "mode": "cpu",
        "algorithm": algo,
        "makespan": t,
        "metrics": {
            "cpuUtilization": busy_core_ticks / (makespan * cpu_cores),
            "avgWaitingTime": sum(waits) / total if total else 0.0,
            "avgTurnaroundTime": sum(turnarounds) / total if total else 0.0,
            "avgResponseTime": sum(responses) / total if total else 0.0,
            "throughput": total / makespan if total else 0.0,
            "contextSwitches": context_switches,
            "completionRate": completed / total if total else 1.0,
            "jainsFairnessIndex": _jains_fairness(service_rates),
        },
        "starvationWarnings": starvation_warnings,
        "processes": per_process,
        "gantt": gantt,
        "timeline": timeline,
        "decisionLog": decisions[:200],
        "simulationAssumption": "Discrete 1-tick logical CPU scheduler model (higher integer priority wins; zero kernel syscall overhead).",
    }
