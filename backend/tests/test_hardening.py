import asyncio
import tempfile
import unittest
from pathlib import Path

from fastapi import HTTPException

from app.api.routes_auth import login
from app.api.routes_jobs import create_job, list_jobs
from app.core.config import Settings, settings
from app.core.security import hash_password
from app.core.users import USER_ROLE_ADMIN, USER_ROLE_USER
from app.infrastructure.db import ensure_db_initialized
from app.infrastructure.security_repository import SecurityRepository
from app.infrastructure.users_repository import UsersRepository
from app.models.schemas import CreateJobRequest, LoginRequest, MediaMode
from app.services import job_manager as job_manager_module
from app.services.job_manager import JobManager
from app.services.rate_limiter import rate_limiter


def _job_request(url: str) -> CreateJobRequest:
    return CreateJobRequest(url=url, mode=MediaMode.audio, quality="best")


class HardeningTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.saved = {
            name: getattr(settings, name)
            for name in (
                "db_path",
                "job_create_rate_limit_per_minute",
                "login_max_failed_per_username",
                "queue_max_size",
                "max_active_jobs_per_user",
            )
        }
        settings.db_path = str(Path(self.tmp.name) / "app.sqlite")
        settings.job_create_rate_limit_per_minute = 100
        settings.max_active_jobs_per_user = 2
        settings.queue_max_size = 50
        rate_limiter.clear()
        ensure_db_initialized()
        self.saved_manager = job_manager_module._manager
        job_manager_module._manager = JobManager()

        self.users = UsersRepository()
        self.admin = self.users.create_user(
            username="admin",
            password_hash=hash_password("AdminPass123!"),
            role=USER_ROLE_ADMIN,
        )
        self.user = self.users.create_user(
            username="koko",
            password_hash=hash_password("UserPass123!"),
            role=USER_ROLE_USER,
        )

    def tearDown(self):
        for name, value in self.saved.items():
            setattr(settings, name, value)
        job_manager_module._manager = self.saved_manager
        rate_limiter.clear()
        self.tmp.cleanup()

    def test_duplicate_request_is_reused_even_at_active_jobs_limit(self):
        first = asyncio.run(create_job(_job_request("https://youtu.be/aaa"), current_user=self.user))
        # Fill the user's active-job allowance with other requests.
        for i in range(10):
            try:
                asyncio.run(create_job(_job_request(f"https://youtu.be/x{i}"), current_user=self.user))
            except HTTPException as exc:
                self.assertEqual(exc.status_code, 429)
                break
        else:
            self.fail("expected the active-jobs limit to be reached")

        again = asyncio.run(create_job(_job_request("https://youtu.be/aaa"), current_user=self.user))
        self.assertTrue(again.reused)
        self.assertEqual(again.job_id, first.job_id)

    def test_full_queue_returns_503_without_creating_job(self):
        settings.queue_max_size = 1
        job_manager_module._manager = JobManager()
        asyncio.run(create_job(_job_request("https://youtu.be/one"), current_user=self.user))

        with self.assertRaises(HTTPException) as ctx:
            asyncio.run(create_job(_job_request("https://youtu.be/two"), current_user=self.user))
        self.assertEqual(ctx.exception.status_code, 503)
        self.assertEqual(len(list_jobs(current_user=self.user)), 1)

    def test_rename_carries_jobs_to_new_username(self):
        job = asyncio.run(create_job(_job_request("https://youtu.be/mine"), current_user=self.user))
        renamed = self.users.update_user(self.user.id, {"username": "koko2"})

        jobs = list_jobs(current_user=renamed)
        self.assertEqual([j.job_id for j in jobs], [job.job_id])

        newcomer = self.users.create_user(
            username="koko",
            password_hash=hash_password("Other123!"),
            role=USER_ROLE_USER,
        )
        self.assertEqual(list_jobs(current_user=newcomer), [])

    def test_blocked_attempts_do_not_extend_the_block(self):
        settings.login_max_failed_per_username = 2
        for _ in range(2):
            with self.assertRaises(HTTPException):
                login(LoginRequest(username="koko", password="wrong"))
        for _ in range(3):
            with self.assertRaises(HTTPException) as ctx:
                login(LoginRequest(username="koko", password="wrong"))
            self.assertEqual(ctx.exception.status_code, 429)

        counted = SecurityRepository().count_failed_attempts(since_minutes=60, username="koko")
        self.assertEqual(counted, 2)


class RuntimeConfigTests(unittest.TestCase):
    def test_dev_allows_placeholder_secret(self):
        Settings(env="dev", jwt_secret="CHANGE_ME").validate_for_runtime()

    def test_prod_rejects_placeholder_and_short_secrets(self):
        for secret in ("CHANGE_ME", "CHANGE_ME_TO_A_LONG_RANDOM_SECRET", "short", ""):
            with self.assertRaises(RuntimeError):
                Settings(env="prod", jwt_secret=secret).validate_for_runtime()

    def test_prod_accepts_strong_secret(self):
        Settings(env="prod", jwt_secret="x" * 48).validate_for_runtime()


if __name__ == "__main__":
    unittest.main()
