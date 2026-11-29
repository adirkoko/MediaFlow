import tempfile
import unittest
from pathlib import Path

from fastapi import Response

from app.api.routes_admin_security import audit_logs, login_attempts
from app.api.routes_admin_users import list_admin_users
from app.api.routes_jobs import list_jobs
from app.core.config import settings
from app.core.security import hash_password
from app.core.users import USER_ROLE_ADMIN, USER_ROLE_USER
from app.infrastructure.audit_logs_repository import AuditLogsRepository
from app.infrastructure.db import ensure_db_initialized
from app.infrastructure.jobs_store import JobsStore
from app.infrastructure.security_repository import SecurityRepository
from app.infrastructure.users_repository import UsersRepository


class PaginationTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.old_db_path = settings.db_path
        settings.db_path = str(Path(self.tmp.name) / "app.sqlite")
        ensure_db_initialized()
        users = UsersRepository()
        self.admin = users.create_user(username="admin", password_hash=hash_password("x"), role=USER_ROLE_ADMIN)
        self.user = users.create_user(username="koko", password_hash=hash_password("x"), role=USER_ROLE_USER)

    def tearDown(self):
        settings.db_path = self.old_db_path
        self.tmp.cleanup()

    def test_user_jobs_page_and_total(self):
        store = JobsStore()
        for i in range(7):
            store.create_job(
                job_id=f"job{i}", user="koko", url=f"https://youtu.be/{i}", mode="audio",
                quality="best", status="succeeded", created_at=f"2026-11-29T10:0{i}:00+00:00",
            )
        store.create_job(
            job_id="other", user="admin", url="https://youtu.be/x", mode="audio",
            quality="best", status="succeeded", created_at="2026-11-29T11:00:00+00:00",
        )

        response = Response()
        page = list_jobs(current_user=self.user, limit=3, offset=3, response=response)

        self.assertEqual(response.headers["X-Total-Count"], "7")
        self.assertEqual([j.job_id for j in page], ["job3", "job2", "job1"])

    def test_admin_users_total_respects_filters(self):
        response = Response()
        page = list_admin_users(
            status=None, role="admin", search=None, include_deleted=False,
            limit=10, offset=0, response=response, admin_user=self.admin,
        )
        self.assertEqual(response.headers["X-Total-Count"], "1")
        self.assertEqual([u.username for u in page], ["admin"])

    def test_failed_only_sign_ins_are_filtered_on_the_server(self):
        repo = SecurityRepository()
        for success in (True, False, False):
            repo.record_login_attempt(
                username="koko", user_id=None, ip_hash="h", user_agent=None,
                success=success, failure_reason=None if success else "invalid_credentials",
            )
        response = Response()
        data = login_attempts(limit=1, offset=0, failed_only=True, response=response, admin_user=self.admin)
        self.assertEqual(response.headers["X-Total-Count"], "2")
        self.assertEqual(len(data["attempts"]), 1)
        self.assertFalse(data["attempts"][0]["success"])

    def test_admin_activity_hides_system_events(self):
        repo = AuditLogsRepository()
        repo.add_event(actor_user_id="system", action="JOB_RATE_LIMITED", target_type="user", target_id="u", metadata={})
        repo.add_event(actor_user_id=self.admin.id, action="USER_CREATED", target_type="user", target_id="u", metadata={})
        response = Response()
        data = audit_logs(limit=50, offset=0, admins_only=True, response=response, admin_user=self.admin)
        self.assertEqual(response.headers["X-Total-Count"], "1")
        self.assertEqual([e["action"] for e in data["events"]], ["USER_CREATED"])


if __name__ == "__main__":
    unittest.main()
