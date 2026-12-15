"""Pydantic schemas for Distributed Systems Lab."""
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel


class CamelModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="forbid")


class EdgeNodeInput(CamelModel):
    id: str = Field(min_length=1, max_length=40)
    region: str = Field(min_length=1, max_length=40)
    cache_capacity: int = Field(default=15, ge=0, le=5000)
    base_rtt_ms: float = Field(default=12.0, ge=1.0, le=500.0)
    initial_status: Literal["healthy", "down"] = "healthy"


class EdgeFailureEventInput(CamelModel):
    at_request_index: int = Field(ge=0, le=20_000)
    edge_id: str = Field(min_length=1, max_length=40)
    new_status: Literal["healthy", "down"]


class DistributedSimRequest(CamelModel):
    edges: list[EdgeNodeInput] = Field(min_length=1, max_length=8)
    origin_rtt_ms: float = Field(default=85.0, ge=5.0, le=2000.0)
    ttl_ticks: int = Field(default=40, ge=1, le=5000)
    replication_mode: Literal["none", "invalidate_on_write", "async_replicate"] = "invalidate_on_write"
    replication_lag_ticks: int = Field(default=2, ge=0, le=200)
    num_requests: int = Field(default=400, ge=10, le=20_000)
    write_ratio: float = Field(default=0.12, ge=0.0, le=0.9)
    key_universe: int = Field(default=40, ge=2, le=1000)
    seed: int = 42
    failure_events: list[EdgeFailureEventInput] = Field(default_factory=list, max_length=20)
