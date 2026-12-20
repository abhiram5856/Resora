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
                    workspace_id TEXT NOT NULL DEFAULT 'default',
                    module TEXT NOT NULL,
                    title TEXT NOT NULL,
                    summary_json TEXT NOT NULL,
                    payload_json TEXT NOT NULL,
                    created_at TEXT NOT NULL
                )
                """
            )
            cols = {row["name"] for row in conn.execute("PRAGMA table_info(experiment_runs)").fetchall()}
            if "workspace_id" not in cols:
                conn.execute("ALTER TABLE experiment_runs ADD COLUMN workspace_id TEXT NOT NULL DEFAULT 'default'")
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_experiment_runs_workspace ON experiment_runs (workspace_id, id DESC)"
            )
            conn.commit()

    def save_run(
        self,
        module: str,
        title: str,
        summary: dict[str, Any],
        payload: dict[str, Any],
        workspace_id: str = "default",
    ) -> dict[str, Any]:
        created_at = datetime.now(timezone.utc).isoformat()
        with self._connect() as conn:
            cur = conn.execute(
                """
                INSERT INTO experiment_runs (workspace_id, module, title, summary_json, payload_json, created_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (workspace_id, module, title, json.dumps(summary), json.dumps(payload), created_at),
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

    def list_runs(
        self,
        module: str | None = None,
        limit: int = 50,
        workspace_id: str = "default",
    ) -> list[dict[str, Any]]:
        limit = max(1, min(limit, 200))
        with self._connect() as conn:
            if module:
                rows = conn.execute(
                    "SELECT id, module, title, summary_json, created_at FROM experiment_runs WHERE workspace_id = ? AND module = ? ORDER BY id DESC LIMIT ?",
                    (workspace_id, module, limit),
                ).fetchall()
            else:
                rows = conn.execute(
                    "SELECT id, module, title, summary_json, created_at FROM experiment_runs WHERE workspace_id = ? ORDER BY id DESC LIMIT ?",
                    (workspace_id, limit),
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

    def get_run(self, run_id: int, workspace_id: str = "default") -> dict[str, Any] | None:
        with self._connect() as conn:
            r = conn.execute(
                "SELECT id, module, title, summary_json, payload_json, created_at FROM experiment_runs WHERE id = ? AND workspace_id = ?",
                (run_id, workspace_id),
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

    def delete_run(self, run_id: int, workspace_id: str = "default") -> bool:
        with self._connect() as conn:
            cur = conn.execute(
                "DELETE FROM experiment_runs WHERE id = ? AND workspace_id = ?",
                (run_id, workspace_id),
            )
            conn.commit()
            return cur.rowcount > 0

    def clear_runs(self, workspace_id: str = "default") -> int:
        with self._connect() as conn:
            cur = conn.execute("DELETE FROM experiment_runs WHERE workspace_id = ?", (workspace_id,))
            conn.commit()
            return cur.rowcount
