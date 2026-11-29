# backend/app/main.py
import asyncio
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes_admin_jobs import router as admin_jobs_router
from app.api.routes_admin_quotas import router as admin_quotas_router
from app.api.routes_admin_registration_requests import router as admin_registration_requests_router
from app.api.routes_admin_security import router as admin_security_router
from app.api.routes_admin_users import router as admin_users_router
from app.api.routes_admin_usage import router as admin_usage_router
from app.api.routes_auth import router as auth_router
from app.api.routes_health import router as health_router
from app.api.routes_jobs import router as jobs_router
from app.core.config import settings
from app.core.logging import setup_logging
from app.infrastructure.db import ensure_db_initialized
from app.services.job_manager import get_job_manager
from app.services.worker import Worker
from app.api.routes_usage import router as usage_router
from app.services.cleanup import OutputsCleaner
from app.services.startup_reconciliation import reconcile_active_jobs_on_startup

setup_logging()



@asynccontextmanager
async def lifespan(app: FastAPI):
    settings.validate_for_runtime()
    ensure_db_initialized()
    reconcile_active_jobs_on_startup()
    os.makedirs(settings.outputs_dir, exist_ok=True)

    manager = get_job_manager()
    app.state.manager = manager
    worker_task = asyncio.create_task(Worker(manager).run_forever())
    cleanup_task = asyncio.create_task(OutputsCleaner().run_forever())
    try:
        yield
    finally:
        for task in (worker_task, cleanup_task):
            task.cancel()
        await asyncio.gather(worker_task, cleanup_task, return_exceptions=True)


app = FastAPI(title=settings.app_name, lifespan=lifespan)

# CORS for frontend dev (configurable via env)
allowed_origins = [o.strip() for o in (settings.cors_origins or "").split(",") if o.strip()]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["Content-Disposition", "X-Total-Count"],
)

# Routers
app.include_router(health_router)
app.include_router(auth_router)
app.include_router(admin_users_router)
app.include_router(admin_jobs_router)
app.include_router(admin_registration_requests_router)
app.include_router(admin_quotas_router)
app.include_router(admin_usage_router)
app.include_router(admin_security_router)
app.include_router(jobs_router)
app.include_router(usage_router)
