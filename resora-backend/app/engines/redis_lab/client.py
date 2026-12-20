"""Async Redis client wrapper for Module F (Redis Integration Lab)."""
import time
from typing import Any

import redis.asyncio as aioredis
from redis.exceptions import RedisError, ResponseError

from ... import config
from ..java_bridge import ResoraEngineError


def get_redis_client() -> aioredis.Redis:
    return aioredis.from_url(
        config.REDIS_URL,
        decode_responses=True,
        socket_connect_timeout=1.5,
        socket_timeout=3.0,
    )


def _ensure_safe_key(key: str) -> str:
    k = key.strip()
    if not k:
        raise ResoraEngineError("Redis key must not be empty.", 400)
    return k


async def check_redis_health() -> dict[str, Any]:
    client = get_redis_client()
    try:
        t0 = time.perf_counter()
        pong = await client.ping()
        rtt_ms = (time.perf_counter() - t0) * 1000.0
        server = await client.info("server")
        memory = await client.info("memory")
        stats = await client.info("stats")
        cfg: dict[str, Any] = {}
        try:
            cfg = await client.config_get("maxmemory")
            cfg.update(await client.config_get("maxmemory-policy"))
            cfg.update(await client.config_get("maxmemory-samples"))
        except ResponseError:
            cfg = {"note": "CONFIG commands disabled on this Redis instance"}

        hits = int(stats.get("keyspace_hits", 0))
        misses = int(stats.get("keyspace_misses", 0))
        return {
            "connected": bool(pong),
            "redisUrl": config.REDIS_URL,
            "pingRttMs": round(rtt_ms, 3),
            "redisVersion": server.get("redis_version"),
            "uptimeSeconds": server.get("uptime_in_seconds"),
            "memory": {
                "usedMemoryBytes": memory.get("used_memory"),
                "usedMemoryHuman": memory.get("used_memory_human"),
                "usedMemoryPeakHuman": memory.get("used_memory_peak_human"),
                "maxmemoryBytes": memory.get("maxmemory"),
                "maxmemoryHuman": memory.get("maxmemory_human"),
                "maxmemoryPolicy": memory.get("maxmemory_policy"),
                "memFragmentationRatio": memory.get("mem_fragmentation_ratio"),
            },
            "stats": {
                "keyspaceHits": hits,
                "keyspaceMisses": misses,
                "hitRatio": hits / (hits + misses) if (hits + misses) > 0 else 0.0,
                "evictedKeys": stats.get("evicted_keys", 0),
                "expiredKeys": stats.get("expired_keys", 0),
                "totalCommandsProcessed": stats.get("total_commands_processed", 0),
            },
            "config": cfg,
        }
    except RedisError as exc:
        return {
            "connected": False,
            "redisUrl": config.REDIS_URL,
            "error": str(exc),
            "setupHint": "Start the local Redis lab with 'docker compose up -d redis' (or run Redis on port 6379).",
        }
    finally:
        await client.aclose()


async def redis_get(key: str) -> dict[str, Any]:
    k = _ensure_safe_key(key)
    client = get_redis_client()
    try:
        t0 = time.perf_counter()
        pipe = client.pipeline()
        pipe.get(k)
        pipe.ttl(k)
        val, ttl = await pipe.execute()
        rtt_ms = (time.perf_counter() - t0) * 1000.0
        return {"key": k, "found": val is not None, "value": val, "ttlSeconds": ttl, "rttMs": round(rtt_ms, 3)}
    except RedisError as exc:
        raise ResoraEngineError(f"Redis unreachable: {exc}", 503) from exc
    finally:
        await client.aclose()


async def redis_set(key: str, value: str, ttl_seconds: int | None = None) -> dict[str, Any]:
    k = _ensure_safe_key(key)
    client = get_redis_client()
    try:
        t0 = time.perf_counter()
        await client.set(k, value, ex=ttl_seconds)
        rtt_ms = (time.perf_counter() - t0) * 1000.0
        return {"key": k, "value": value, "ttlSeconds": ttl_seconds, "rttMs": round(rtt_ms, 3)}
    except RedisError as exc:
        raise ResoraEngineError(f"Redis error during SET: {exc}", 503) from exc
    finally:
        await client.aclose()


async def redis_delete(key: str) -> dict[str, Any]:
    k = _ensure_safe_key(key)
    client = get_redis_client()
    try:
        t0 = time.perf_counter()
        deleted = await client.delete(k)
        rtt_ms = (time.perf_counter() - t0) * 1000.0
        return {"key": k, "deletedCount": deleted, "rttMs": round(rtt_ms, 3)}
    except RedisError as exc:
        raise ResoraEngineError(f"Redis error during DEL: {exc}", 503) from exc
    finally:
        await client.aclose()


async def redis_scan_keys(pattern: str = "*", limit: int = 100) -> dict[str, Any]:
    limit = max(1, min(limit, 200))
    client = get_redis_client()
    try:
        keys: list[str] = []
        cursor = 0
        while True:
            cursor, batch = await client.scan(cursor=cursor, match=pattern, count=100)
            for k in batch:
                keys.append(k)
                if len(keys) >= limit:
                    break
            if cursor == 0 or len(keys) >= limit:
                break

        items: list[dict[str, Any]] = []
        if keys:
            pipe = client.pipeline()
            for k in keys:
                pipe.ttl(k)
                pipe.type(k)
            meta = await pipe.execute()
            for idx, k in enumerate(keys):
                items.append(
                    {
                        "key": k,
                        "ttlSeconds": meta[idx * 2],
                        "type": meta[idx * 2 + 1],
                    }
                )
        return {"pattern": pattern, "limit": limit, "truncated": cursor != 0, "keys": items}
    except RedisError as exc:
        raise ResoraEngineError(f"Redis error during SCAN: {exc}", 503) from exc
    finally:
        await client.aclose()


async def redis_configure(maxmemory_mb: int | None, policy: str | None) -> dict[str, Any]:
    client = get_redis_client()
    try:
        if maxmemory_mb is not None:
            effective_mb = maxmemory_mb
            if config.REDIS_MAX_MB > 0:
                effective_mb = config.REDIS_MAX_MB if effective_mb == 0 else min(effective_mb, config.REDIS_MAX_MB)
            await client.config_set("maxmemory", f"{effective_mb}mb" if effective_mb > 0 else "0")
        if policy is not None:
            await client.config_set("maxmemory-policy", policy)
        cfg = await client.config_get("maxmemory")
        cfg.update(await client.config_get("maxmemory-policy"))
        return {"updatedConfig": cfg}
    except ResponseError as exc:
        raise ResoraEngineError(f"Redis rejected CONFIG SET: {exc}", 400) from exc
    except RedisError as exc:
        raise ResoraEngineError(f"Redis unreachable: {exc}", 503) from exc
    finally:
        await client.aclose()
