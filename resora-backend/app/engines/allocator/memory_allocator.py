"""Contiguous memory allocation simulator (FIRST_FIT, BEST_FIT) with coalescing & fragmentation."""
from typing import Any


def _coalesce(free_blocks: list[tuple[int, int]]) -> list[tuple[int, int]]:
    if not free_blocks:
        return []
    ordered = sorted(free_blocks, key=lambda b: b[0])
    merged = [ordered[0]]
    for start, size in ordered[1:]:
        prev_start, prev_size = merged[-1]
        if prev_start + prev_size == start:
            merged[-1] = (prev_start, prev_size + size)
        else:
            merged.append((start, size))
    return merged


def simulate_memory_allocation(
    total_memory_mb: int,
    algorithm: str,
    requests: list[dict[str, Any]],
) -> dict[str, Any]:
    algo = algorithm.upper()
    if algo not in ("FIRST_FIT", "BEST_FIT"):
        raise ValueError(f"Unsupported memory allocation algorithm '{algorithm}'")

    ordered_reqs = sorted(enumerate(requests), key=lambda x: (int(x[1]["arrivalTick"]), x[0]))
    free_blocks: list[tuple[int, int]] = [(0, total_memory_mb)]
    active: list[dict[str, Any]] = []  # { id, startMb, sizeMb, endTick }
    decisions: list[dict[str, Any]] = []
    timeline: list[dict[str, Any]] = []
    snapshots: list[dict[str, Any]] = []
    rejected: list[dict[str, Any]] = []

    max_tick = max(
        (int(r["arrivalTick"]) + int(r["durationTicks"]) for r in requests),
        default=1,
    )
    allocated_count = 0

    def snapshot_segments(tick_val: int) -> None:
        segs: list[dict[str, Any]] = [
            {"startMb": a["startMb"], "sizeMb": a["sizeMb"], "status": "allocated", "id": a["id"]}
            for a in active
        ]
        segs.extend(
            {"startMb": s, "sizeMb": sz, "status": "free", "id": "FREE"}
            for s, sz in free_blocks
        )
        segs.sort(key=lambda x: x["startMb"])
        snapshots.append({"tick": tick_val, "segments": segs})

    req_idx = 0
    for t in range(max_tick + 1):
        changed = False

        # 1. Release blocks expiring at tick t
        still_active = []
        for blk in active:
            if blk["endTick"] <= t:
                free_blocks.append((blk["startMb"], blk["sizeMb"]))
                decisions.append(
                    {
                        "tick": t,
                        "action": "FREE",
                        "targetId": blk["id"],
                        "reason": f"Released {blk['sizeMb']} MB at [{blk['startMb']}–{blk['startMb'] + blk['sizeMb']} MB] and coalesced adjacent holes.",
                    }
                )
                changed = True
            else:
                still_active.append(blk)
        if changed:
            active = still_active
            free_blocks = _coalesce(free_blocks)

        # 2. Allocate incoming requests at tick t
        while req_idx < len(ordered_reqs) and int(ordered_reqs[req_idx][1]["arrivalTick"]) <= t:
            _, req = ordered_reqs[req_idx]
            req_idx += 1
            size_need = int(req["sizeMb"])
            dur = int(req["durationTicks"])

            candidates = [(i, b) for i, b in enumerate(free_blocks) if b[1] >= size_need]
            if candidates:
                if algo == "FIRST_FIT":
                    chosen_idx, (hole_start, hole_size) = candidates[0]
                    why = f"First Fit chose lowest-address hole [{hole_start}–{hole_start + hole_size} MB] ({hole_size} MB)."
                else:
                    chosen_idx, (hole_start, hole_size) = min(
                        candidates, key=lambda c: (c[1][1], c[1][0])
                    )
                    why = (
                        f"Best Fit chose tightest hole [{hole_start}–{hole_start + hole_size} MB] "
                        f"({hole_size} MB, leftover slack {hole_size - size_need} MB)."
                    )

                free_blocks.pop(chosen_idx)
                leftover = hole_size - size_need
                if leftover > 0:
                    free_blocks.append((hole_start + size_need, leftover))
                    free_blocks = _coalesce(free_blocks)

                active.append(
                    {
                        "id": req["id"],
                        "startMb": hole_start,
                        "sizeMb": size_need,
                        "endTick": t + dur,
                    }
                )
                allocated_count += 1
                changed = True
                decisions.append(
                    {
                        "tick": t,
                        "action": "ALLOCATE",
                        "targetId": req["id"],
                        "reason": f"Allocated {req['id']} ({size_need} MB): {why}",
                    }
                )
            else:
                total_free = sum(sz for _, sz in free_blocks)
                largest_free = max((sz for _, sz in free_blocks), default=0)
                cause = "external_fragmentation" if total_free >= size_need else "insufficient_memory"
                reason = (
                    f"Rejected {req['id']} ({size_need} MB): total free RAM is {total_free} MB, "
                    f"but largest contiguous block is only {largest_free} MB (external fragmentation)."
                    if cause == "external_fragmentation"
                    else f"Rejected {req['id']} ({size_need} MB): only {total_free} MB free."
                )
                rejected.append({"id": req["id"], "tick": t, "sizeMb": size_need, "cause": cause, "reason": reason})
                decisions.append({"tick": t, "action": "REJECT", "targetId": req["id"], "reason": reason})

        used_mb = sum(a["sizeMb"] for a in active)
        free_mb = total_memory_mb - used_mb
        largest_free = max((sz for _, sz in free_blocks), default=0)
        ext_frag = (1.0 - (largest_free / free_mb)) if free_mb > 0 else 0.0

        timeline.append(
            {
                "tick": t,
                "allocatedMb": used_mb,
                "freeMb": free_mb,
                "utilizationPct": (used_mb / total_memory_mb) * 100.0,
                "externalFragmentationPct": ext_frag * 100.0,
                "freeHoleCount": len(free_blocks),
            }
        )
        if changed and len(snapshots) < 30:
            snapshot_segments(t)

    total_reqs = len(requests)
    avg_util = sum(x["utilizationPct"] for x in timeline) / len(timeline) if timeline else 0.0
    peak_util = max((x["utilizationPct"] for x in timeline), default=0.0)
    avg_frag = sum(x["externalFragmentationPct"] for x in timeline) / len(timeline) if timeline else 0.0

    return {
        "mode": "memory",
        "algorithm": algo,
        "totalMemoryMb": total_memory_mb,
        "metrics": {
            "avgMemoryUtilization": avg_util / 100.0,
            "peakMemoryUtilization": peak_util / 100.0,
            "avgExternalFragmentation": avg_frag / 100.0,
            "allocationSuccessRate": allocated_count / total_reqs if total_reqs else 1.0,
            "allocatedCount": allocated_count,
            "rejectedCount": len(rejected),
        },
        "rejectedRequests": rejected,
        "snapshots": snapshots,
        "timeline": timeline,
        "decisionLog": decisions[:200],
        "simulationAssumption": "Contiguous variable-partition memory model with immediate adjacent free-hole coalescing on release.",
    }
