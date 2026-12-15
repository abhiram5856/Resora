"""Pydantic schemas for Module F: Redis Integration Lab."""
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

RedisEvictionPolicy = Literal[
    "noeviction",
    "allkeys-lru",
    "allkeys-lfu",
    "volatile-lru",
    "volatile-lfu",
    "volatile-ttl",
    "allkeys-random",
]


class CamelModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="forbid")


class RedisSetRequest(CamelModel):
    key: str = Field(min_length=1, max_length=200)
    value: str = Field(max_length=10_000)
    ttl_seconds: Optional[int] = Field(default=None, ge=1, le=86_400)


class RedisConfigRequest(CamelModel):
    maxmemory_mb: Optional[int] = Field(default=None, ge=0, le=1024)
    policy: Optional[RedisEvictionPolicy] = None


class RedisExperimentRequest(CamelModel):
    experiment: Literal[
        "cache_aside",
        "ttl_expiration",
        "cache_invalidation",
        "hot_key",
        "cache_miss",
        "eviction",
        "memory_constraints",
    ]
    policy: RedisEvictionPolicy = "allkeys-lru"
    ttl_seconds: int = Field(default=2, ge=1, le=3)


class RedisCompareRequest(CamelModel):
    requests: list[str] = Field(min_length=1, max_length=500)
    java_algorithm: Literal["FIFO", "LRU", "LFU"] = "LRU"
    java_capacity: int = Field(default=10, ge=1, le=200)
    redis_policy: RedisEvictionPolicy = "allkeys-lru"
