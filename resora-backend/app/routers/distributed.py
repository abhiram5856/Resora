"""Distributed Systems Lab router: Edge PoPs, replication, TTL & failover."""
from fastapi import APIRouter

from ..engines.distributed.simulator import simulate_distributed_topology
from ..schemas.distributed import DistributedSimRequest

router = APIRouter(prefix="/api/distributed", tags=["Distributed Systems Lab"])


@router.post("/simulate")
async def distributed_simulate(req: DistributedSimRequest):
    res = simulate_distributed_topology(req.model_dump(by_alias=True))
    return {"ok": True, **res}
