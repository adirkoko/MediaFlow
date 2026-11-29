from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any

from app.infrastructure.db import get_conn


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


class AuditLogsRepository:
    def add_event(
        self,
        actor_user_id: str,
        action: str,
        target_type: str,
        target_id: str,
        metadata: dict[str, Any] | None = None,
    ) -> None:
        metadata_json = json.dumps(metadata or {}, sort_keys=True)
        with get_conn() as conn:
            conn.execute(
                """
                INSERT INTO audit_logs (
                    actor_user_id, action, target_type, target_id,
                    metadata_json, created_at
                )
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    str(actor_user_id),
                    action,
                    target_type,
                    str(target_id),
                    metadata_json,
                    _utc_now(),
                ),
            )
            conn.commit()

    def list_events(self, limit: int = 100, offset: int = 0, admins_only: bool = False) -> list[dict[str, Any]]:
        """Newest first. admins_only hides automatic 'system' events (rate limits, quota blocks)."""
        where = "WHERE actor_user_id != 'system'" if admins_only else ""
        with get_conn() as conn:
            rows = conn.execute(
                f"""
                SELECT id, actor_user_id, action, target_type, target_id,
                       metadata_json, created_at
                FROM audit_logs
                {where}
                ORDER BY created_at DESC
                LIMIT ? OFFSET ?
                """,
                (max(1, min(int(limit), 500)), max(0, int(offset))),
            ).fetchall()
            return [dict(row) for row in rows]

    def count_events(self, admins_only: bool = False) -> int:
        where = "WHERE actor_user_id != 'system'" if admins_only else ""
        with get_conn() as conn:
            row = conn.execute(f"SELECT COUNT(*) AS c FROM audit_logs {where}").fetchone()
            return int(row["c"])
