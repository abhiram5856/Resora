"""RESORA FastAPI Modular Monolith Application."""
from fastapi import FastAPI, HTTPException
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from . import config
from .engines.java_bridge import ResoraEngineError, jar_present, java_found, java_major_version
from .routers import allocator as allocator_router
from .routers import cache as cache_router
from .routers import capacity as capacity_router
from .routers import distributed as distributed_router
from .routers import history as history_router
from .routers import load_balancer as lb_router
from .routers import redis_lab as redis_router
from .routers import trace as trace_router
from .storage.sqlite_store import SqliteStore

app = FastAPI(
    title="RESORA API",
    version="1.0.0",
    description="Intelligent Resource Management & Systems Optimization Platform.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=config.CORS_ORIGINS,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(GZipMiddleware, minimum_size=1000)


@app.exception_handler(ResoraEngineError)
async def resora_error_handler(_, exc: ResoraEngineError):
    return JSONResponse(status_code=exc.status_code, content={"ok": False, "error": exc.message})


@app.exception_handler(RequestValidationError)
async def validation_error_handler(_, exc: RequestValidationError):
    details = [
        {"field": ".".join(str(p) for p in e["loc"][1:]) or "body", "message": e["msg"]}
        for e in exc.errors()
    ]
    summary = "; ".join(f"{d['field']}: {d['message']}" for d in details[:3])
    return JSONResponse(
        status_code=422,
        content=jsonable_encoder({"ok": False, "error": f"Invalid request: {summary}", "details": details[:20]}),
    )


@app.get("/health")
async def health():
    jar, java = jar_present(), java_found()
    version = java_major_version() if java else None
    java_ok = java and (version is None or version >= 17)
    sqlite_ok = True
    try:
        SqliteStore(config.DB_PATH)
    except Exception:
        sqlite_ok = False

    body = {
        "ok": jar and java_ok and sqlite_ok,
        "platform": "RESORA",
        "jarPresent": jar,
        "javaFound": java,
        "javaVersion": version,
        "javaOk": java_ok,
        "sqliteOk": sqlite_ok,
        "modules": {
            "cacheEngine": "active" if (jar and java_ok) else "degraded",
            "resourceAllocator": "active",
            "traceAnalyzer": "active",
            "loadBalancer": "active",
            "capacityPlanner": "active" if (jar and java_ok) else "degraded",
            "distributedLab": "active",
            "redisLab": "active",
        },
    }
    return JSONResponse(status_code=200 if body["ok"] else 503, content=body)


app.include_router(allocator_router.router)
app.include_router(cache_router.router)
app.include_router(capacity_router.router)
app.include_router(distributed_router.router)
app.include_router(lb_router.router)
app.include_router(redis_router.router)
app.include_router(trace_router.router)
app.include_router(history_router.router)

_dist_dir = config.FRONTEND_DIST.resolve()
_index_html = _dist_dir / "index.html"
if _dist_dir.is_dir() and _index_html.is_file():
    _assets_dir = _dist_dir / "assets"
    if _assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=str(_assets_dir)), name="frontend-assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    async def serve_spa(full_path: str):
        if full_path == "api" or full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="API endpoint not found.")
        if full_path:
            candidate = (_dist_dir / full_path).resolve()
            if candidate.is_relative_to(_dist_dir) and candidate.is_file():
                return FileResponse(candidate)
        return FileResponse(_index_html)
