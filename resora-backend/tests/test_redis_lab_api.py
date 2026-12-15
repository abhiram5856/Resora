"""Tests for Module F (Redis Integration Lab): real offline handling + Redis-vs-Java contract tests."""
import fnmatch

from app import config


class _FakePipeline:
    def __init__(self, store):
        self._store = store
        self._ops = []

    def get(self, k):
        self._ops.append(("get", k))

    def ttl(self, k):
        self._ops.append(("ttl", k))

    def type(self, k):
        self._ops.append(("type", k))

    async def execute(self):
        out = []
        for op, k in self._ops:
            if op == "get":
                out.append(self._store._data.get(k))
            elif op == "ttl":
                out.append(self._store._ttls.get(k, -1 if k in self._store._data else -2))
            elif op == "type":
                out.append("string" if k in self._store._data else "none")
        self._ops.clear()
        return out


class _FakeAsyncRedis:
    def __init__(self):
        self._data: dict[str, str] = {}
        self._ttls: dict[str, int] = {}
        self._cfg = {"maxmemory": "0", "maxmemory-policy": "allkeys-lru", "maxmemory-samples": "5"}
        self._evicted = 0
        self._hits = 0
        self._misses = 0

    async def ping(self):
        return True

    async def info(self, section=None):
        if section == "server":
            return {"redis_version": "7.2.0-mock", "uptime_in_seconds": 42}
        if section == "memory":
            used = 1_000_000 + sum(len(v) for v in self._data.values())
            return {
                "used_memory": used,
                "used_memory_human": f"{used / 1024:.1f}K",
                "used_memory_peak_human": f"{used / 1024:.1f}K",
                "maxmemory": int(self._cfg["maxmemory"]),
                "maxmemory_human": self._cfg["maxmemory"],
                "maxmemory_policy": self._cfg["maxmemory-policy"],
                "mem_fragmentation_ratio": 1.05,
            }
        if section == "stats":
            return {
                "keyspace_hits": self._hits,
                "keyspace_misses": self._misses,
                "evicted_keys": self._evicted,
                "expired_keys": 0,
                "total_commands_processed": self._hits + self._misses,
            }
        return {}

    async def config_get(self, key):
        return {key: self._cfg.get(key, "")}

    async def config_set(self, key, value):
        self._cfg[key] = str(value)
        return True

    async def get(self, key):
        if key in self._data:
            self._hits += 1
            return self._data[key]
        self._misses += 1
        return None

    async def set(self, key, value, ex=None):
        maxm = int(self._cfg["maxmemory"]) if str(self._cfg["maxmemory"]).isdigit() else 0
        if maxm > 0 and len(self._data) >= 8 and key not in self._data:
            # Simulate bounded capacity eviction
            victim = next(iter(self._data))
            del self._data[victim]
            self._evicted += 1
        self._data[key] = value
        if ex is not None:
            self._ttls[key] = int(ex)
        return True

    async def delete(self, *keys):
        removed = 0
        for k in keys:
            if k in self._data:
                del self._data[k]
                self._ttls.pop(k, None)
                removed += 1
        return removed

    async def exists(self, key):
        return 1 if key in self._data else 0

    async def ttl(self, key):
        return self._ttls.get(key, -1 if key in self._data else -2)

    async def scan(self, cursor=0, match="*", count=100):
        matched = [k for k in list(self._data.keys()) if fnmatch.fnmatch(k, match)]
        return 0, matched[:count]

    async def execute_command(self, *args):
        if args[:2] == ("OBJECT", "FREQ"):
            return 5
        return None

    def pipeline(self):
        return _FakePipeline(self)

    async def aclose(self):
        return None


def test_redis_offline_reports_honest_disconnected_state(client, monkeypatch):
    monkeypatch.setattr(config, "REDIS_URL", "redis://127.0.0.1:6399/0")
    h = client.get("/api/redis/health")
    assert h.status_code == 200
    body = h.json()
    assert body["connected"] is False
    assert "docker compose up -d redis" in body["setupHint"]
    assert len(body["approximationNotes"]) >= 3

    op = client.get("/api/redis/key?key=foo")
    assert op.status_code == 503
    assert op.json()["ok"] is False


def test_redis_crud_experiments_and_java_comparison_with_fake_client(client, monkeypatch):
    fake = _FakeAsyncRedis()
    import app.engines.redis_lab.client as r_client
    import app.engines.redis_lab.experiments as r_exp

    monkeypatch.setattr(r_client, "get_redis_client", lambda: fake)
    monkeypatch.setattr(r_exp, "get_redis_client", lambda: fake)

    h = client.get("/api/redis/health")
    assert h.status_code == 200
    assert h.json()["connected"] is True

    assert client.post("/api/redis/key", json={"key": "resora:test:k1", "value": "v1", "ttlSeconds": 60}).status_code == 200
    g = client.get("/api/redis/key?key=resora:test:k1")
    assert g.status_code == 200 and g.json()["value"] == "v1"

    scan = client.get("/api/redis/keys?pattern=resora:test:*")
    assert scan.status_code == 200 and len(scan.json()["keys"]) == 1

    exp = client.post("/api/redis/experiment", json={"experiment": "cache_aside", "policy": "allkeys-lru"})
    assert exp.status_code == 200 and len(exp.json()["steps"]) == 2

    ev = client.post("/api/redis/experiment", json={"experiment": "eviction", "policy": "allkeys-lru"})
    assert ev.status_code == 200 and ev.json()["metrics"]["redisEvictedKeysDelta"] > 0

    cmp_res = client.post(
        "/api/redis/compare-java",
        json={"requests": ["A", "B", "A", "C", "A", "D"], "javaAlgorithm": "LRU", "javaCapacity": 2},
    )
    assert cmp_res.status_code == 200
    assert cmp_res.json()["javaEngine"]["algorithm"] == "LRU"
    assert len(cmp_res.json()["approximationNotes"]) >= 3
