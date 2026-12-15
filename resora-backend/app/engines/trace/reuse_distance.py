"""Exact O(N log N) reuse-distance (Mattson stack distance) via Fenwick tree."""
from typing import Any


class FenwickTree:
    __slots__ = ("_n", "_tree")

    def __init__(self, n: int):
        self._n = n
        self._tree = [0] * (n + 1)

    def add(self, idx: int, delta: int) -> None:
        n = self._n
        tree = self._tree
        while idx <= n:
            tree[idx] += delta
            idx += idx & -idx

    def query(self, idx: int) -> int:
        s = 0
        tree = self._tree
        while idx > 0:
            s += tree[idx]
            idx -= idx & -idx
        return s


_BUCKETS: list[tuple[str, int, int | None]] = [
    ("0", 0, 0),
    ("1-2", 1, 2),
    ("3-5", 3, 5),
    ("6-10", 6, 10),
    ("11-25", 11, 25),
    ("26-50", 26, 50),
    ("51-100", 51, 100),
    ("101-500", 101, 500),
    ("500+", 501, None),
]


def compute_reuse_distances(keys: list[str]) -> list[int | None]:
    """Return exact stack distance (distinct intervening keys) for each access, or None on cold miss."""
    n = len(keys)
    bit = FenwickTree(n)
    last_seen: dict[str, int] = {}
    out: list[int | None] = [None] * n

    for idx, key in enumerate(keys, start=1):
        prev = last_seen.get(key)
        if prev is None:
            out[idx - 1] = None
        else:
            out[idx - 1] = bit.query(idx - 1) - bit.query(prev)
            bit.add(prev, -1)
        bit.add(idx, 1)
        last_seen[key] = idx

    return out


def summarize_reuse_distances(
    distances: list[int | None],
    capacities: list[int] | None = None,
) -> dict[str, Any]:
    """Compute histogram, percentiles, and exact Mattson LRU hit-ratio curve."""
    if capacities is None:
        capacities = [5, 10, 25, 50, 100, 250, 500]

    total = len(distances)
    warm: list[int] = []
    cold_count = 0
    counts = [0] * len(_BUCKETS)

    for d in distances:
        if d is None:
            cold_count += 1
        else:
            warm.append(d)
            for bi, (_, lo, hi) in enumerate(_BUCKETS):
                if d >= lo and (hi is None or d <= hi):
                    counts[bi] += 1
                    break

    warm.sort()
    median_dist = None
    p90_dist = None
    if warm:
        mid = len(warm) // 2
        median_dist = warm[mid] if len(warm) % 2 == 1 else (warm[mid - 1] + warm[mid]) / 2.0
        p90_idx = min(len(warm) - 1, int(0.9 * (len(warm) - 1)))
        p90_dist = float(warm[p90_idx])

    histogram = [
        {"bucket": label, "count": counts[i]}
        for i, (label, _, _) in enumerate(_BUCKETS)
    ]
    histogram.append({"bucket": "Cold (First Seen)", "count": cold_count})

    # Mattson stack theorem: under unit-sized LRU of capacity C, hit iff reuse_distance < C
    lru_curve = []
    for cap in capacities:
        hits = sum(1 for d in warm if d < cap)
        lru_curve.append(
            {
                "capacity": cap,
                "estimatedHitRatio": (hits / total) if total > 0 else 0.0,
                "estimatedHits": hits,
            }
        )

    return {
        "warmAccesses": len(warm),
        "coldMisses": cold_count,
        "medianReuseDistance": median_dist,
        "p90ReuseDistance": p90_dist,
        "histogram": histogram,
        "lruEffectivenessCurve": lru_curve,
        "effectivenessAssumption": "Mattson stack distance assumes cache-aside unit-sized entries under LRU eviction.",
    }
