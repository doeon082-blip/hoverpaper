"""서버 실행기: '다른 기기 연결' 설정에 따라 127.0.0.1 또는 전체 주소에서 듣는다.

실행: cd backend && uv run python -m app.serve [--port 8000]
"""

import argparse
import logging
import threading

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
        host = listen_host(settings.host, enabled)
        server = uvicorn.Server(uvicorn.Config(app, host=host, port=port))
        restart = threading.Event()

        def request_restart(
            server: uvicorn.Server = server, flag: threading.Event = restart
        ) -> None:
            flag.set()
            # 응답을 보낼 시간을 준 뒤 서버를 내린다.
            threading.Timer(0.5, lambda: setattr(server, "should_exit", True)).start()

        app.state.restart_server = request_restart
        logger.info("http://%s:%d 에서 시작", host, port)
        server.run()
        if not restart.is_set():
            return


if __name__ == "__main__":
    main()
