"""Guided live Redis experiments & Redis vs Java Cache Engine comparison (Module F)."""
import asyncio
import time
from typing import Any

from redis.exceptions import RedisError, ResponseError

from ..java_bridge import ResoraEngineError, call_engine
from .client import get_redis_client

_redis_lab_lock = asyncio.Lock()

APPROXIMATION_NOTES = [
    "Redis does NOT maintain a global exact doubly-linked list across all keys for LRU/LFU. Instead, it samples a small pool (`maxmemory-samples`, default 5) using a 24-bit LRU clock or an 8-bit logarithmic Morris LFU counter to avoid pointer overhead.",
    "Java Cache Engine (`resora-engine`) executes exact O(1) linked-list / LinkedHashSet eviction in-process with deterministic tie-breaking and zero network round-trip.",
    "Redis enforces memory limits in bytes (`maxmemory` including dict/object/jemalloc overhead), whereas slot-capacity cache simulators bound entry count.",
]


async def _cleanup_prefix(client, prefix: str) -> int:
    deleted = 0
    cursor = 0
    while True:
        cursor, batch = await client.scan(cursor=cursor, match=f"{prefix}*", count=200)
        if batch:
            deleted += await client.delete(*batch)
        if cursor == 0:
            break
    return deleted


async def run_redis_experiment(experiment: str, policy: str = "allkeys-lru", ttl_seconds: int = 2) -> dict[str, Any]:
    async with _redis_lab_lock:
        return await _run_redis_experiment_locked(experiment, policy, ttl_seconds)


async def _run_redis_experiment_locked(experiment: str, policy: str = "allkeys-lru", ttl_seconds: int = 2) -> dict[str, Any]:
    exp = experiment.lower()
    client = get_redis_client()
    prefix = "resora:exp:"
    try:
        await client.ping()
        await _cleanup_prefix(client, prefix)

        if exp == "cache_aside":
            key = f"{prefix}product:SKU-42"
            # 1. Cold read -> miss -> simulated 20ms origin DB query -> SET
            t0 = time.perf_counter()
            val = await client.get(key)
            if val is None:
                await asyncio.sleep(0.020)
                val = '{"sku":"SKU-42","price":49.99}'
                await client.set(key, val, ex=30)
                miss_ms = (time.perf_counter() - t0) * 1000.0
            else:
                miss_ms = 0.0

            # 2. Warm read -> Redis HIT
            t1 = time.perf_counter()
            warm_val = await client.get(key)
            hit_ms = (time.perf_counter() - t1) * 1000.0
            return {
                "experiment": "cache_aside",
                "steps": [
                    f"GET {key} -> MISS (simulated 20 ms origin fetch + SET ex=30): {miss_ms:.2f} ms",
                    f"GET {key} -> HIT (served directly from Redis): {hit_ms:.3f} ms",
                ],
                "metrics": {"missWithOriginMs": round(miss_ms, 2), "redisHitMs": round(hit_ms, 3), "value": warm_val},
            }

        if exp == "ttl_expiration":
            key = f"{prefix}session:user-7"
            ttl = max(1, min(ttl_seconds, 3))
            await client.set(key, "active-token", ex=ttl)
            immediate_ttl = await client.ttl(key)
            immediate_val = await client.get(key)
            await asyncio.sleep(ttl + 0.15)
            after_val = await client.get(key)
            after_ttl = await client.ttl(key)
            return {
                "experiment": "ttl_expiration",
                "steps": [
                    f"SET {key} ex={ttl}s -> GET='{immediate_val}', TTL={immediate_ttl}s",
                    f"After {ttl + 0.15:.2f}s -> GET={after_val}, TTL={after_ttl} (-2 means expired & removed)",
                ],
                "metrics": {"configuredTtlSeconds": ttl, "expired": after_val is None},
            }

        if exp == "cache_invalidation":
            key = f"{prefix}inventory:SKU-99"
            await client.set(key, "stock=12", ex=60)
            before = await client.get(key)
            await client.delete(key)
            after_del = await client.get(key)
            await client.set(key, "stock=11", ex=60)
            reloaded = await client.get(key)
            return {
                "experiment": "cache_invalidation",
                "steps": [
                    f"Initial cached state: {key} -> '{before}'",
                    f"Write updated DB stock=11 and DEL {key} -> GET={after_del} (cache invalidated)",
                    f"Next request reloads cache: {key} -> '{reloaded}'",
                ],
                "metrics": {"before": before, "afterInvalidation": after_del, "reloaded": reloaded},
            }

        if exp == "hot_key":
            hot = f"{prefix}hotkey:P0"
            cold = f"{prefix}cold:P99"
            await client.set(hot, "hot-payload")
            await client.set(cold, "cold-payload")
            t0 = time.perf_counter()
            for _ in range(50):
                await client.get(hot)
            await client.get(cold)
            elapsed_ms = (time.perf_counter() - t0) * 1000.0
            freq_note = "Switch maxmemory-policy to allkeys-lfu to inspect OBJECT FREQ Morris counter."
            try:
                cur_pol = (await client.config_get("maxmemory-policy")).get("maxmemory-policy")
                if cur_pol and "lfu" in cur_pol:
                    f_hot = await client.execute_command("OBJECT", "FREQ", hot)
                    f_cold = await client.execute_command("OBJECT", "FREQ", cold)
                    freq_note = f"OBJECT FREQ under {cur_pol}: {hot}={f_hot}, {cold}={f_cold}"
            except ResponseError:
                pass
            return {
                "experiment": "hot_key",
                "steps": [
                    f"Executed 50 GET hits on {hot} vs 1 GET on {cold} in {elapsed_ms:.2f} ms.",
                    freq_note,
                ],
                "metrics": {"hotGets": 50, "coldGets": 1, "elapsedMs": round(elapsed_ms, 2)},
            }

        if exp == "cache_miss":
            miss_keys = [f"{prefix}missing:{i}" for i in range(5)]
            misses = 0
            for k in miss_keys:
                if await client.get(k) is None:
                    misses += 1
            return {
                "experiment": "cache_miss",
                "steps": [f"Probed {len(miss_keys)} uncached keys; Redis returned nil ({misses} misses)."],
                "metrics": {"probed": len(miss_keys), "misses": misses},
            }

        if exp in ("eviction", "memory_constraints"):
            orig_cfg = await client.config_get("maxmemory")
            orig_pol = await client.config_get("maxmemory-policy")
            orig_maxmem = orig_cfg.get("maxmemory", "0")
            orig_policy_val = orig_pol.get("maxmemory-policy", "noeviction")
            stats_before = await client.info("stats")
            evicted_before = int(stats_before.get("evicted_keys", 0))
            mem_info = await client.info("memory")
            base_used = int(mem_info.get("used_memory", 1_000_000))
            # Cap just 512 KB above baseline so ~30 x 32KB keys trigger real Redis eviction cleanly
            lab_cap = base_used + 512 * 1024
            payload = "X" * 32_768
            survived = 0
            rejected = 0
            try:
                await client.config_set("maxmemory-policy", policy)
                await client.config_set("maxmemory", str(lab_cap))
                for i in range(32):
                    try:
                        await client.set(f"{prefix}evict:{i}", payload)
                    except ResponseError:
                        rejected += 1
                for i in range(32):
                    if await client.exists(f"{prefix}evict:{i}"):
                        survived += 1
                stats_after = await client.info("stats")
                mem_after = await client.info("memory")
                evicted_delta = int(stats_after.get("evicted_keys", 0)) - evicted_before
            finally:
                await _cleanup_prefix(client, prefix)
                await client.config_set("maxmemory", str(orig_maxmem))
                await client.config_set("maxmemory-policy", str(orig_policy_val))

            return {
                "experiment": exp,
                "steps": [
                    f"Set lab maxmemory={lab_cap // 1024} KB (512 KB headroom above baseline) and policy='{policy}'.",
                    f"Wrote 32 x 32KB entries: {survived} survived, {rejected} OOM errors, {evicted_delta} keys evicted by Redis.",
                    "Restored original Redis maxmemory and policy safely.",
                ],
                "metrics": {
                    "policy": policy,
                    "writesAttempted": 32,
                    "keysSurvived": survived,
                    "oomRejected": rejected,
                    "redisEvictedKeysDelta": evicted_delta,
                    "peakUsedMemoryHuman": mem_after.get("used_memory_peak_human"),
                },
            }

        raise ResoraEngineError(f"Unknown Redis experiment '{experiment}'.", 400)
    except RedisError as exc:
        raise ResoraEngineError(f"Redis unreachable: {exc}", 503) from exc
    finally:
        await client.aclose()


async def compare_redis_vs_java(
    requests: list[str],
    java_algorithm: str = "LRU",
    java_capacity: int = 10,
    redis_policy: str = "allkeys-lru",
) -> dict[str, Any]:
    async with _redis_lab_lock:
        return await _compare_redis_vs_java_locked(requests, java_algorithm, java_capacity, redis_policy)


async def _compare_redis_vs_java_locked(
    requests: list[str],
    java_algorithm: str = "LRU",
    java_capacity: int = 10,
    redis_policy: str = "allkeys-lru",
) -> dict[str, Any]:
    java_res = await call_engine(
        {
            "command": "compare",
            "capacity": java_capacity,
            "requests": requests,
            "algorithms": [java_algorithm],
            "implementation": "optimized",
            "includeSteps": False,
        }
    )
    java_item = java_res["results"][0]

    client = get_redis_client()
    prefix = "resora:cmp:"
    try:
        await client.ping()
        await _cleanup_prefix(client, prefix)
        orig_cfg = await client.config_get("maxmemory")
        orig_pol = await client.config_get("maxmemory-policy")
        orig_maxmem = orig_cfg.get("maxmemory", "0")
        orig_policy_val = orig_pol.get("maxmemory-policy", "noeviction")

        mem_base = int((await client.info("memory")).get("used_memory", 1_000_000))
        stats_before = await client.info("stats")
        ev_before = int(stats_before.get("evicted_keys", 0))

        # Give tight byte cap (~java_capacity * ~16KB padded value) so Redis also evicts under real memory constraint
        payload_pad = "R" * 16_384
        lab_cap = mem_base + max(1, java_capacity) * 20_480
        hits = 0
        misses = 0
        t0 = time.perf_counter()
        try:
            await client.config_set("maxmemory-policy", redis_policy)
            await client.config_set("maxmemory", str(lab_cap))
            for key in requests:
                rk = f"{prefix}{key}"
                if await client.get(rk) is not None:
                    hits += 1
                else:
                    misses += 1
                    try:
                        await client.set(rk, payload_pad)
                    except ResponseError:
                        pass
            elapsed_ms = (time.perf_counter() - t0) * 1000.0
            ev_after = int((await client.info("stats")).get("evicted_keys", 0))
            redis_evictions = ev_after - ev_before
        finally:
            await _cleanup_prefix(client, prefix)
            await client.config_set("maxmemory", str(orig_maxmem))
            await client.config_set("maxmemory-policy", str(orig_policy_val))

        total = len(requests)
        return {
            "totalRequests": total,
            "javaEngine": {
                "algorithm": java_item["algorithm"],
                "capacitySlots": java_capacity,
                "hits": java_item["stats"]["hits"],
                "misses": java_item["stats"]["misses"],
                "hitRatio": java_item["stats"]["hitRatio"],
                "evictions": java_item["stats"]["evictions"],
                "avgLatencyNs": java_item["avgLatencyNs"],
            },
            "redisLab": {
                "policy": redis_policy,
                "byteBudgetBytes": lab_cap - mem_base,
                "hits": hits,
                "misses": misses,
                "hitRatio": hits / total if total > 0 else 0.0,
                "evictions": redis_evictions,
                "avgLatencyMs": elapsed_ms / total if total > 0 else 0.0,
                "totalTimeMs": round(elapsed_ms, 2),
            },
            "approximationNotes": APPROXIMATION_NOTES,
        }
    except RedisError as exc:
        raise ResoraEngineError(f"Redis unreachable: {exc}", 503) from exc
    finally:
        await client.aclose()
