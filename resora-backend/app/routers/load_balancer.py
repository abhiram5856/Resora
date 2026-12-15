"""Module D router: Load Balancing & Traffic Distribution Lab."""
from fastapi import APIRouter

from ..engines.load_balancer.simulator import (
    build_request_stream,
    compare_load_balancers,
    simulate_load_balancer,
)
from ..schemas.load_balancer import LbCompareRequest, LbSimulateRequest

router = APIRouter(prefix="/api/lb", tags=["Module D: Load Balancing Lab"])


@router.post("/simulate")
async def lb_simulate(req: LbSimulateRequest):
    stream = build_request_stream(
        num_requests=req.num_requests,
        rps_per_tick=req.rps_per_tick,
        base_duration_ticks=req.base_duration_ticks,
        duration_jitter=req.duration_jitter,
        client_pool_size=req.client_pool_size,
        seed=req.seed,
        custom_client_ips=req.custom_client_ips,
    )
    servers = [s.model_dump(by_alias=True) for s in req.servers]
    events = [e.model_dump(by_alias=True) for e in req.failure_events]
    res = simulate_load_balancer(req.algorithm, servers, stream, events, req.seed)
    return {"ok": True, **res}


@router.post("/compare")
async def lb_compare(req: LbCompareRequest):
    stream = build_request_stream(
        num_requests=req.num_requests,
        rps_per_tick=req.rps_per_tick,
        base_duration_ticks=req.base_duration_ticks,
        duration_jitter=req.duration_jitter,
        client_pool_size=req.client_pool_size,
        seed=req.seed,
        custom_client_ips=req.custom_client_ips,
    )
    servers = [s.model_dump(by_alias=True) for s in req.servers]
    events = [e.model_dump(by_alias=True) for e in req.failure_events]
    res = compare_load_balancers(req.algorithm_a, req.algorithm_b, servers, stream, events, req.seed)
    return {"ok": True, **res}
