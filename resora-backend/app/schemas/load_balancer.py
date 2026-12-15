"""Pydantic schemas for Module D: Load Balancing & Traffic Distribution Lab."""
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

LbAlgorithm = Literal[
    "ROUND_ROBIN",
    "WEIGHTED_ROUND_ROBIN",
    "LEAST_CONNECTIONS",
    "RANDOM",
    "LEAST_RESPONSE_TIME",
    "IP_HASH",
]


class CamelModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="forbid")


class ServerConfigInput(CamelModel):
    id: str = Field(min_length=1, max_length=40)
    capacity: int = Field(default=10, ge=1, le=10_000)
    weight: int = Field(default=1, ge=1, le=100)
    base_latency_ms: float = Field(default=20.0, ge=1.0, le=5000.0)
    latency_penalty_per_conn_ms: float = Field(default=5.0, ge=0.0, le=500.0)
    initial_status: Literal["healthy", "down"] = "healthy"


class FailureEventInput(CamelModel):
    at_request_index: int = Field(ge=0, le=50_000)
    server_id: str = Field(min_length=1, max_length=40)
    new_status: Literal["healthy", "down"]


class LbSimulateRequest(CamelModel):
    algorithm: LbAlgorithm = "ROUND_ROBIN"
    servers: list[ServerConfigInput] = Field(min_length=1, max_length=20)
    num_requests: int = Field(default=300, ge=1, le=50_000)
    rps_per_tick: int = Field(default=10, ge=1, le=5000)
    base_duration_ticks: int = Field(default=2, ge=1, le=500)
    duration_jitter: int = Field(default=2, ge=0, le=100)
    client_pool_size: int = Field(default=40, ge=1, le=10_000)
    seed: int = 42
    custom_client_ips: Optional[list[str]] = Field(default=None, max_length=50_000)
    failure_events: list[FailureEventInput] = Field(default_factory=list, max_length=50)


class LbCompareRequest(CamelModel):
    algorithm_a: LbAlgorithm = "ROUND_ROBIN"
    algorithm_b: LbAlgorithm = "LEAST_CONNECTIONS"
    servers: list[ServerConfigInput] = Field(min_length=1, max_length=20)
    num_requests: int = Field(default=300, ge=1, le=50_000)
    rps_per_tick: int = Field(default=10, ge=1, le=5000)
    base_duration_ticks: int = Field(default=2, ge=1, le=500)
    duration_jitter: int = Field(default=2, ge=0, le=100)
    client_pool_size: int = Field(default=40, ge=1, le=10_000)
    seed: int = 42
    custom_client_ips: Optional[list[str]] = Field(default=None, max_length=50_000)
    failure_events: list[FailureEventInput] = Field(default_factory=list, max_length=50)
