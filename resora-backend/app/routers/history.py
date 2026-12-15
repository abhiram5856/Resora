"""Experiment run persistence & anonymous CSV report export router (zero auth by design)."""
import csv
import io
import json
from typing import Any, Optional

from fastapi import APIRouter, Query
from fastapi.responses import Response
from pydantic import BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel

from .. import config
from ..engines.java_bridge import ResoraEngineError
from ..storage.sqlite_store import SqliteStore

router = APIRouter(prefix="/api/history", tags=["Experiment History"])


class SaveRunRequest(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, extra="forbid")

    module: str = Field(min_length=1, max_length=64)
    title: str = Field(min_length=1, max_length=160)
    summary: dict[str, Any] = Field(default_factory=dict)
    payload: dict[str, Any] = Field(default_factory=dict)


def _store() -> SqliteStore:
    return SqliteStore(config.DB_PATH)


@router.get("")
async def list_runs(module: Optional[str] = Query(None), limit: int = Query(50, ge=1, le=200)):
    return {"ok": True, "runs": _store().list_runs(module=module, limit=limit)}


@router.post("")
async def save_run(req: SaveRunRequest):
    saved = _store().save_run(req.module, req.title, req.summary, req.payload)
    return {"ok": True, "run": saved}


@router.get("/export.csv")
async def export_runs_csv(module: Optional[str] = Query(None), limit: int = Query(200, ge=1, le=200)):
    runs = _store().list_runs(module=module, limit=limit)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["id", "created_at", "module", "title", "summary_json"])
    for r in runs:
        writer.writerow([r["id"], r["createdAt"], r["module"], r["title"], json.dumps(r["summary"])])
    return Response(
        content=buf.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="resora-run-log.csv"'},
    )


@router.delete("")
async def clear_runs():
    removed = _store().clear_runs()
    return {"ok": True, "deletedCount": removed}


@router.get("/{run_id}")
async def get_run(run_id: int):
    run = _store().get_run(run_id)
    if run is None:
        raise ResoraEngineError(f"Experiment run {run_id} not found.", 404)
    return {"ok": True, "run": run}


@router.delete("/{run_id}")
async def delete_run(run_id: int):
    deleted = _store().delete_run(run_id)
    if not deleted:
        raise ResoraEngineError(f"Experiment run {run_id} not found.", 404)
    return {"ok": True, "deletedId": run_id}
