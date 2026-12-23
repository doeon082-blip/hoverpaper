"""서버 실행기: '다른 기기 연결' 설정에 따라 127.0.0.1 또는 전체 주소에서 듣는다.

실행: cd backend && uv run python -m app.serve [--port 8000]
"""

import argparse
import logging
import socket
import threading
from collections.abc import Callable
from functools import partial

import uvicorn

from app.auth import local
from app.config import get_settings
from app.main import create_app
from app.repo.sqlite_repo import SqliteRepository

logger = logging.getLogger(__name__)


def listen_host(configured: str, remote_enabled: bool) -> str:
    """HOST를 직접 지정하지 않았으면 연결이 켜진 동안만 네트워크에 연다."""
    if configured != "127.0.0.1":
        return configured
    return "0.0.0.0" if remote_enabled else "127.0.0.1"


def listen_addresses(configured: str, remote_enabled: bool) -> list[str]:
    """자동으로 전체에 열 때 공인 IP가 있으면, 인터넷 쪽은 빼고 사설 주소에서만 듣는다."""
    host = listen_host(configured, remote_enabled)
    if configured == "127.0.0.1" and host == "0.0.0.0" and local.has_public_address():
        return ["127.0.0.1", *local.lan_addresses()]
    return [host]


def bind(addresses: list[str], port: int) -> list[socket.socket]:
    sockets = []
    for address in addresses:
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        sock.bind((address, port))
        sockets.append(sock)
    return sockets


def watch(
    listening: list[str],
    current: Callable[[], list[str]],
    changed: Callable[[], None],
    stop: threading.Event,
    interval: float = 30,
) -> None:
    """듣는 주소가 달라지면(Tailscale이 늦게 켜짐, 와이파이 변경) 다시 열게 알린다."""
    while not stop.wait(interval):
        if set(current()) != set(listening):
            changed()
            return


def main() -> None:
    logging.basicConfig(level=logging.INFO)
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=8000)
    port = parser.parse_args().port
    settings = get_settings()
    while True:
        enabled = False
        if settings.app_mode == "local":
            repo = SqliteRepository(settings.database_path)
            enabled = local.remote_access_enabled(repo)
            repo.close()
        app = create_app(settings)
        addresses = listen_addresses(settings.host, enabled)
        server = uvicorn.Server(uvicorn.Config(app, host=addresses[0], port=port))
        restart = threading.Event()

        def request_restart(
            server: uvicorn.Server = server, flag: threading.Event = restart
        ) -> None:
            flag.set()
            # 응답을 보낼 시간을 준 뒤 서버를 내린다.
            threading.Timer(0.5, lambda: setattr(server, "should_exit", True)).start()

        app.state.restart_server = request_restart
        stop = threading.Event()
        threading.Thread(
            target=watch,
            args=(
                addresses,
                partial(listen_addresses, settings.host, enabled),
                request_restart,
                stop,
            ),
            daemon=True,
        ).start()
        for address in addresses:
            logger.info("http://%s:%d 에서 시작", address, port)
        server.run(sockets=bind(addresses, port) if len(addresses) > 1 else None)
        stop.set()
        if not restart.is_set():
            return


if __name__ == "__main__":
    main()
