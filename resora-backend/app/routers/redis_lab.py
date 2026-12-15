"""Module F router: Redis Integration Lab."""
from fastapi import APIRouter, Query

from ..engines.redis_lab.client import (
    check_redis_health,
    redis_configure,
    redis_delete,
    redis_get,
    redis_scan_keys,
    redis_set,
)
from ..engines.redis_lab.experiments import (
    APPROXIMATION_NOTES,
    compare_redis_vs_java,
    run_redis_experiment,
)
from ..schemas.redis_lab import (
    RedisCompareRequest,
    RedisConfigRequest,
    RedisExperimentRequest,
    RedisSetRequest,
)

router = APIRouter(prefix="/api/redis", tags=["Module F: Redis Integration Lab"])


@router.get("/health")
async def redis_health():
    info = await check_redis_health()
    return {"ok": True, **info, "approximationNotes": APPROXIMATION_NOTES}


@router.get("/keys")
async def list_keys(pattern: str = Query("*", max_length=100), limit: int = Query(100, ge=1, le=200)):
    res = await redis_scan_keys(pattern=pattern, limit=limit)
    return {"ok": True, **res}


@router.get("/key")
async def get_key(key: str = Query(..., min_length=1, max_length=200)):
    res = await redis_get(key)
    return {"ok": True, **res}


@router.post("/key")
async def set_key(req: RedisSetRequest):
    res = await redis_set(req.key, req.value, req.ttl_seconds)
    return {"ok": True, **res}


@router.delete("/key")
async def delete_key(key: str = Query(..., min_length=1, max_length=200)):
    res = await redis_delete(key)
    return {"ok": True, **res}


@router.post("/config")
async def update_config(req: RedisConfigRequest):
    res = await redis_configure(req.maxmemory_mb, req.policy)
    return {"ok": True, **res}


@router.post("/experiment")
async def run_experiment(req: RedisExperimentRequest):
    res = await run_redis_experiment(req.experiment, req.policy, req.ttl_seconds)
    return {"ok": True, **res}


@router.post("/compare-java")
async def compare_with_java(req: RedisCompareRequest):
    res = await compare_redis_vs_java(
        requests=req.requests,
        java_algorithm=req.java_algorithm,
        java_capacity=req.java_capacity,
        redis_policy=req.redis_policy,
    )
    return {"ok": True, **res}
