"""
py_harness.py — Arranca el bot FastAPI ORIGINAL (main.py) contra el servidor simulado para poder
compararlo con el port Node. No modifica el código del bot: solo redirige sus llamadas HTTP
(acuityscheduling.com, api.airtable.com, api.telegram.org) al mock, acorta la espera de "visita
modificada", apaga el monitor de IP y apunta los ficheros de estado/usuarios a una carpeta temporal.
"""
import asyncio
import os
import sys
from pathlib import Path

import httpx

SRC = os.environ["PY_SRC"]
sys.path.insert(0, SRC)
os.chdir(SRC)

MOCK = os.environ["MOCK_BASE"]  # http://127.0.0.1:PUERTO/p
HOSTS = {"acuityscheduling.com": "/acuity", "api.airtable.com": "/airtable", "api.telegram.org": "/telegram"}


class Rewrite(httpx.AsyncBaseTransport):
    def __init__(self):
        self._t = httpx.AsyncHTTPTransport()

    async def handle_async_request(self, request):
        prefix = HOSTS.get(request.url.host)
        if prefix:
            new = httpx.URL(MOCK + prefix + request.url.raw_path.decode("ascii"))
            request.url = new
            request.headers["Host"] = new.netloc.decode("ascii")
        return await self._t.handle_async_request(request)

    async def aclose(self):
        await self._t.aclose()


_orig_init = httpx.AsyncClient.__init__


def _init(self, *a, **kw):
    kw.setdefault("transport", Rewrite())
    _orig_init(self, *a, **kw)


httpx.AsyncClient.__init__ = _init

import main  # noqa: E402
import state  # noqa: E402
from handlers import visita_modificada  # noqa: E402


async def _no_ip_loop():
    await asyncio.sleep(3600)


main._ip_monitor_loop = _no_ip_loop
visita_modificada._DELAY_SECONDS = float(os.environ.get("DELAY", "0.3"))
state._STATE_FILE = Path(os.environ["PY_STATE"])
main._AUTH_USERS_FILE = Path(os.environ["USERS_FILE"])
main._BOT_SSO_SECRET = os.environ.get("SSO_SECRET", "")

import uvicorn  # noqa: E402

uvicorn.run(main.app, host="127.0.0.1", port=int(os.environ["PORT"]), log_level="warning")
