"""Trace analytics engine (Module C): frequency, locality, working-set, reuse-distance & classification."""
from collections import Counter, deque
from typing import Any

from .csv_validator import ParsedCsvResult, TraceRecord
from .reuse_distance import compute_reuse_distances, summarize_reuse_distances

MAX_REPLAY_KEYS = 50_000


def _temporal_locality(keys: list[str], window: int = 10) -> float:
    if len(keys) <= 1:
        return 0.0
    recent: deque[str] = deque(maxlen=window)
    hits = 0
    for k in keys:
        if k in recent:
            hits += 1
        recent.append(k)
    return hits / len(keys)


def _working_set_curve(keys: list[str], points: int = 20) -> list[dict[str, int]]:
    n = len(keys)
    if n == 0:
        return []
    step = max(1, n // points)
    seen: set[str] = set()
    curve: list[dict[str, int]] = []
    for i, k in enumerate(keys, start=1):
        seen.add(k)
        if i % step == 0 or i == n:
            curve.append({"requestsProcessed": i, "uniqueWorkingSet": len(seen)})
    return curve


def _activity_timeline(records: list[TraceRecord], buckets: int = 20) -> list[dict[str, Any]]:
    if not records:
        return []
    ordered = sorted(records, key=lambda r: r.timestamp)
    t_min = ordered[0].timestamp
    t_max = ordered[-1].timestamp
    span = t_max - t_min

    if span <= 0:
        return [
            {
                "bucket": "t=0",
                "requests": len(ordered),
                "uniqueKeys": len({r.key for r in ordered}),
            }
        ]

    bucket_counts = [0] * buckets
    bucket_keys: list[set[str]] = [set() for _ in range(buckets)]
    for r in ordered:
        bi = min(buckets - 1, int(((r.timestamp - t_min) / span) * buckets))
        bucket_counts[bi] += 1
        bucket_keys[bi].add(r.key)

    return [
        {
            "bucket": f"+{((i / buckets) * span):.1f}s",
            "requests": bucket_counts[i],
            "uniqueKeys": len(bucket_keys[i]),
        }
        for i in range(buckets)
    ]


def _classify_workload(
    total: int,
    unique: int,
    top_10_pct_share: float,
    repeat_ratio: float,
    temporal_locality_w10: float,
    median_reuse_dist: float | None,
) -> dict[str, str]:
    if total == 0:
        return {
            "label": "Empty",
            "rationale": "No requests present.",
            "recommendedCachePolicy": "LRU",
        }

    if repeat_ratio < 0.15:
        return {
            "label": "Sequential / Scan-Heavy",
            "rationale": (
                f"Repeat access ratio is only {repeat_ratio * 100:.1f}% ({unique:,} unique keys out of {total:,} requests); "
                "most accesses are first-time scans with minimal cache reuse."
            ),
            "recommendedCachePolicy": "MRU (for bounded cyclic scans) or small FIFO buffer",
        }

    if top_10_pct_share >= 0.45:
        return {
            "label": "Skewed / Zipfian-Like",
            "rationale": (
                f"Top 10% of distinct keys generate {top_10_pct_share * 100:.1f}% of all requests; "
                "strong power-law popularity favors retaining long-term hot keys."
            ),
            "recommendedCachePolicy": "LFU",
        }

    if temporal_locality_w10 >= 0.35 or (median_reuse_dist is not None and median_reuse_dist <= 15):
        return {
            "label": "Recency / Bursty Locality",
            "rationale": (
                f"Window-10 repeat rate is {temporal_locality_w10 * 100:.1f}% with median reuse distance "
                f"{median_reuse_dist if median_reuse_dist is not None else 'N/A'}; working set shifts rapidly in bursts."
            ),
            "recommendedCachePolicy": "LRU",
        }

    return {
        "label": "Uniform / Mixed Moderate Locality",
        "rationale": (
            f"Top 10% keys capture {top_10_pct_share * 100:.1f}% of traffic and window-10 repeat rate is "
            f"{temporal_locality_w10 * 100:.1f}%—lacking extreme Zipf skew or tight burst locality."
        ),
        "recommendedCachePolicy": "LRU (general-purpose default)",
    }


def analyze_trace(parsed: ParsedCsvResult) -> dict[str, Any]:
    ordered_records = sorted(parsed.records, key=lambda r: r.timestamp)
    keys = [r.key for r in ordered_records]
    total = len(keys)
    freq = Counter(keys)
    unique = len(freq)

    sorted_freq = freq.most_common()
    top_keys = [
        {"key": k, "count": cnt, "sharePercent": (cnt / total) * 100.0}
        for k, cnt in sorted_freq[:15]
    ]

    top_10_pct_k = max(1, (unique + 9) // 10) if unique > 0 else 0
    top_10_pct_hits = sum(cnt for _, cnt in sorted_freq[:top_10_pct_k])
    top_10_pct_share = (top_10_pct_hits / total) if total > 0 else 0.0

    popularity_curve = [
        {"rank": i + 1, "key": k, "count": cnt}
        for i, (k, cnt) in enumerate(sorted_freq[:25])
    ]

    repeat_ratio = ((total - unique) / total) if total > 0 else 0.0
    temp_loc_10 = _temporal_locality(keys, window=10)
    working_set = _working_set_curve(keys)
    timeline = _activity_timeline(ordered_records)

    reuse_dists = compute_reuse_distances(keys)
    reuse_summary = summarize_reuse_distances(reuse_dists)

    classification = _classify_workload(
        total=total,
        unique=unique,
        top_10_pct_share=top_10_pct_share,
        repeat_ratio=repeat_ratio,
        temporal_locality_w10=temp_loc_10,
        median_reuse_dist=reuse_summary["medianReuseDistance"],
    )

    op_counts = dict(Counter(r.operation for r in ordered_records))
    sized = [r.size_bytes for r in ordered_records if r.size_bytes is not None]
    client_ids = [r.client_id for r in ordered_records if r.client_id is not None]

    return {
        "summary": {
            "totalRequests": total,
            "uniqueKeys": unique,
            "repeatAccessRatio": repeat_ratio,
            "top10PercentKeyShare": top_10_pct_share,
            "temporalLocalityWindow10": temp_loc_10,
            "totalPayloadBytes": sum(sized) if sized else None,
            "avgPayloadBytes": (sum(sized) / len(sized)) if sized else None,
            "distinctClients": len(set(client_ids)) if client_ids else 0,
            "operationCounts": op_counts,
        },
        "topKeys": top_keys,
        "popularityDistribution": popularity_curve,
        "workingSetCurve": working_set,
        "activityTimeline": timeline,
        "reuseDistance": reuse_summary,
        "classification": classification,
        "metricDefinitions": {
            "repeatAccessRatio": "Fraction of requests targeting a key already seen earlier in the trace: (Total - Unique) / Total.",
            "temporalLocalityWindow10": "Fraction of accesses whose key appeared within the preceding 10 requests.",
            "reuseDistance": "Exact number of distinct intervening keys accessed between consecutive requests to the same key.",
            "top10PercentKeyShare": "Share of total request volume generated by the hottest 10% of unique keys.",
            "workingSet": "Cumulative unique keys encountered over trace progression.",
        },
        "replay": {
            "keys": keys[:MAX_REPLAY_KEYS],
            "truncated": total > MAX_REPLAY_KEYS,
            "clientIds": [r.client_id or "anonymous" for r in ordered_records[:MAX_REPLAY_KEYS]],
        },
    }
