"""Lightweight SQLite store for RESORA experiment runs across modules."""
import json
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


class SqliteStore:
    def __init__(self, db_path: Path):
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_schema()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.db_path, timeout=10.0)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA busy_timeout=5000")
        return conn

    def _init_schema(self) -> None:
        with self._connect() as conn:
            conn.execute("PRAGMA journal_mode=WAL")
            conn.execute("PRAGMA synchronous=NORMAL")
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS experiment_runs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    module TEXT NOT NULL,
                    title TEXT NOT NULL,
                    summary_json TEXT NOT NULL,
                    payload_json TEXT NOT NULL,
                    created_at TEXT NOT NULL
                )
                """
            )
            conn.commit()

    def save_run(self, module: str, title: str, summary: dict[str, Any], payload: dict[str, Any]) -> dict[str, Any]:
        created_at = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO experiment_runs (module, title, summary_json, payload_json, created_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                (module, title, json.dumps(summary), json.dumps(payload), created_at),
            )
            conn.commit()
            run_id = cur.lastrowid
        return {
            "id": run_id,
            "module": module,
            "title": title,
            "summary": summary,
            "createdAt": created_at,
        }

    def list_runs(self, module: str | None = None, limit: int = 50) -> list[dict[str, Any]]:
        limit = max(1, min(limit, 200))
        with self._connect() as conn:
            if module:
                rows = conn.execute(
                    "SELECT id, module, title, summary_json, created_at FROM experiment_runs WHERE module = ? ORDER BY id DESC LIMIT ?",
                    (module, limit),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT id, module, title, summary_json, created_at FROM experiment_runs ORDER BY id DESC LIMIT ?",
                    (limit,),
                ).fetchall()
        return [
            {
                "id": r["id"],
                "module": r["module"],
                "title": r["title"],
                "summary": json.loads(r["summary_json"]),
                "createdAt": r["created_at"],
            }
            for r in rows
        ]

    def get_run(self, run_id: int) -> dict[str, Any] | None:
        with self._connect() as conn:
            r = conn.execute(
                "SELECT id, module, title, summary_json, payload_json, created_at FROM experiment_runs WHERE id = ?",
                (run_id,),
            ).fetchone()
        if not r:
            return None
        return {
            "id": r["id"],
            "module": r["module"],
            "title": r["title"],
            "summary": json.loads(r["summary_json"]),
            "payload": json.loads(r["payload_json"]),
            "createdAt": r["created_at"],
        }

    def delete_run(self, run_id: int) -> bool:
        with self._connect() as conn:
            cur = conn.execute("DELETE FROM experiment_runs WHERE id = ?", (run_id,))
            conn.commit()
            return cur.rowcount > 0

    def clear_runs(self) -> int:
        with self._connect() as conn:
            cur = conn.execute("DELETE FROM experiment_runs")
            conn.commit()
            return cur.rowcount
