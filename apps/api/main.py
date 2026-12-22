import json
import logging
import time
from collections import Counter
from uuid import uuid4

import psycopg
from fastapi import APIRouter, Depends, FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException as WebError

from . import integrations
from .database import connect
from .dependencies import manager
from .routers import (
    auth,
    records,
    equipment,
    sessions,
    monitoring,
    reports,
    geolocation,
    admin,
)

app = FastAPI(title="SmartTrack RFID", version="1.0")
app.state.oidc = integrations.register_oidc(app)
api = APIRouter(prefix="/api/v1")
metrics = Counter()
rates = Counter()
rate_minute = -1


def retry_after(address, method, path, now):
    """Fixed windows for the single Uvicorn process, before any database work."""
    global rate_minute
    minute = int(now // 60)
    if minute != rate_minute:
        rates.clear()
        rate_minute = minute
    rates[address] += 1
    if rates[address] > 600:
        return 60 - int(now % 60)
    if method == "POST" and path.rstrip("/") == "/api/v1/auth/login":
        rates[address, "login"] += 1
        if rates[address, "login"] > 10:
            return 60 - int(now % 60)
    return 0


def problem(request, status, detail):
    return JSONResponse(
        dict(
            type="about:blank",
            title="Falha na solicitação",
            detail=detail,
            status=status,
            instance=request.url.path,
            request_id=request.state.rid,
        ),
        status,
        media_type="application/problem+json",
    )


@app.exception_handler(WebError)
async def http_error(request, exc):
    return problem(request, exc.status_code, exc.detail)


@app.exception_handler(RequestValidationError)
async def invalid(request, exc):
    return problem(
        request,
        422,
        "Revise os dados enviados. "
        + ", ".join(".".join(map(str, e["loc"])) for e in exc.errors()[:3]),
    )


@app.exception_handler(psycopg.IntegrityError)
@app.exception_handler(psycopg.DataError)
async def conflict(request, exc):
    return problem(
        request,
        409,
        "Valor inválido, duplicado ou incompatível com os vínculos existentes.",
    )


@app.middleware("http")
async def logging_request(request: Request, call_next):
    start = time.monotonic()
    request.state.rid = str(uuid4())
    wait = retry_after(request.client.host if request.client else "", request.method,
                       request.url.path, start)
    if wait:
        response = problem(request, 429, "Aguarde um minuto.")
        response.headers["Retry-After"] = str(wait)
    else:
        try:
            response = await call_next(request)
        except psycopg.OperationalError:
            response = problem(request, 503, "Banco indisponível.")
    response.headers["X-Request-ID"] = request.state.rid
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    metrics[str(response.status_code)] += 1
    logging.getLogger("uvicorn.error").info(
        json.dumps(
            dict(
                request_id=request.state.rid,
                path=request.url.path,
                status=response.status_code,
                ms=round(1000 * (time.monotonic() - start)),
            )
        )
    )
    return response


@api.get("/health")
def health():
    try:
        with connect() as db:
            db.execute("SELECT 1 FROM rfid.scan_session LIMIT 1")
        return {"status": "ok"}
    except psycopg.Error:
        raise HTTPException(503, "Banco indisponível.")


@api.get("/metrics")
def stats(u=Depends(manager)):
    return dict(requests=metrics)


api.include_router(auth.router)
api.include_router(records.router)
api.include_router(equipment.router)
api.include_router(sessions.router)
api.include_router(monitoring.router)
api.include_router(reports.router)
api.include_router(geolocation.router)
api.include_router(admin.router)
app.include_router(api)
app.mount("/field", StaticFiles(directory="apps/field", html=True))
app.mount("/auth-ui", StaticFiles(directory="apps/web/auth"))


@app.get("/index.html", include_in_schema=False)
@app.get("/", include_in_schema=False)
@app.get("/inventory/{page}", include_in_schema=False)
@app.get("/operations/{page}", include_in_schema=False)
@app.get("/monitoring/{page}", include_in_schema=False)
@app.get("/history/{page}", include_in_schema=False)
@app.get("/reports/{page}", include_in_schema=False)
@app.get("/master-data/{page}", include_in_schema=False)
@app.get("/system/{page}", include_in_schema=False)
def management():
    return FileResponse("frontend/dist/index.html")


app.mount("/assets", StaticFiles(directory="frontend/dist/assets", check_dir=False))
# Keep the offline shell URLs stable without exposing the management source.
@app.get("/common.js", include_in_schema=False)
def common_script():
    return FileResponse("apps/web/common.js", media_type="text/javascript")


@app.get("/style.css", include_in_schema=False)
def field_style():
    return FileResponse("apps/web/style.css", media_type="text/css")


@app.get("/logo.png", include_in_schema=False)
def logo():
    return FileResponse("apps/web/logo.png", media_type="image/png")
