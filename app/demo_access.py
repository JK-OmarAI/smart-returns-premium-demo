"""Request boundary for the isolated, time-limited hosted demo."""
from __future__ import annotations

import base64
import binascii
from datetime import datetime, timedelta, timezone
import hmac
import os
import re

from starlette.responses import JSONResponse


READ_PATHS = {
    "/", "/health", "/static/style.css", "/static/locale.js", "/static/app.js",
    "/api/dashboard", "/api/orders", "/api/cases", "/api/policy",
}
CASE_PATH = r"/api/cases/[a-zA-Z0-9_-]{1,40}"


def hosted_mode() -> bool:
    return os.getenv("SMART_RETURNS_HOSTED") == "1" or bool(os.getenv("RENDER_SERVICE_ID"))


def access_password() -> str | None:
    password = os.getenv("DEMO_ACCESS_PASSWORD", "")
    if os.getenv("DEMO_ACCESS_ENABLED") != "true" or not re.fullmatch(r"[A-Za-z0-9_-]{43,128}", password):
        return None
    try:
        start = datetime.fromisoformat(os.getenv("DEMO_ACCESS_START_UTC", ""))
        if start.utcoffset() != timedelta(0):
            return None
        if start <= datetime.now(timezone.utc) < start + timedelta(hours=48):
            return password
    except (ValueError, OverflowError):
        pass
    return None


def credentials_match(header: str, password: str) -> bool:
    scheme, _, encoded = header.partition(" ")
    if scheme.lower() != "basic" or len(encoded) > 256:
        return False
    try:
        supplied = base64.b64decode(encoded, validate=True)
    except (ValueError, binascii.Error):
        return False
    return hmac.compare_digest(supplied, f"demo:{password}".encode("ascii"))


async def hosted_boundary(request, call_next):
    if not hosted_mode():
        return await call_next(request)

    method, path = request.method, request.url.path
    password = access_password()
    if password is None:
        response = JSONResponse({"detail": "Demo access is closed."}, status_code=403)
    elif not credentials_match(request.headers.get("authorization", ""), password):
        response = JSONResponse(
            {"detail": "Demo credentials required."}, status_code=401,
            headers={"WWW-Authenticate": 'Basic realm="Smart Returns Demo"'},
        )
    elif method in {"GET", "HEAD"} and (path in READ_PATHS or re.fullmatch(CASE_PATH, path)):
        response = await call_next(request)
    elif method == "POST" and (
        path in {"/api/cases", "/api/simulate", "/api/simulate-policy"}
        or re.fullmatch(CASE_PATH + "/review", path)
    ):
        length = request.headers.get("content-length", "")
        if (request.headers.get("x-demo-write") != "1"
                or request.headers.get("sec-fetch-site") not in {None, "same-origin"}
                or request.headers.get("content-type", "").split(";")[0] != "application/json"):
            response = JSONResponse({"detail": "Same-origin demo request required."}, status_code=403)
        elif not re.fullmatch(r"[0-9]{1,4}", length) or int(length) > 4096:
            response = JSONResponse({"detail": "Demo request is too large."}, status_code=413)
        else:
            response = await call_next(request)
    else:
        response = JSONResponse({"detail": "Not found."}, status_code=404)

    response.headers.update({
        "Cache-Control": "no-store",
        "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self'; "
                                   "connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
        "Referrer-Policy": "no-referrer",
        "X-Content-Type-Options": "nosniff",
        "X-Robots-Tag": "noindex, nofollow",
    })
    return response
