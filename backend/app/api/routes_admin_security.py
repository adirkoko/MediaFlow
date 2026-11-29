from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Response

from app.core.config import settings
from app.core.deps import require_admin
from app.infrastructure.audit_logs_repository import AuditLogsRepository
from app.infrastructure.security_repository import SecurityRepository
from app.infrastructure.users_repository import UserRecord

router = APIRouter(prefix="/admin/security", tags=["admin-security"])


@router.get("/login-attempts")
def login_attempts(
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    failed_only: bool = False,
    response: Response = None,
    admin_user: UserRecord = Depends(require_admin),
):
    _ = admin_user
    repo = SecurityRepository()
    if response is not None:
        response.headers["X-Total-Count"] = str(repo.count_login_attempts(failed_only=failed_only))
    return {"attempts": repo.list_login_attempts(limit, offset, failed_only=failed_only)}


@router.get("/blocked-logins")
def blocked_logins(admin_user: UserRecord = Depends(require_admin)):
    _ = admin_user
    return {
        "blocked": SecurityRepository().blocked_logins(
            window_minutes=settings.login_window_minutes,
            threshold=settings.login_max_failed_per_username,
        )
    }


@router.get("/audit-logs")
def audit_logs(
    limit: int = Query(default=100, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    admins_only: bool = False,
    response: Response = None,
    admin_user: UserRecord = Depends(require_admin),
):
    _ = admin_user
    repo = AuditLogsRepository()
    if response is not None:
        response.headers["X-Total-Count"] = str(repo.count_events(admins_only=admins_only))
    return {"events": repo.list_events(limit, offset, admins_only=admins_only)}
