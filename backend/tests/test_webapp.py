"""빌드된 화면 서빙: 화면 주소는 문서를, API는 그대로, 폴더 밖은 못 읽는다."""

from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app

PAGE = {"Accept": "text/html,application/xhtml+xml"}


def _app(settings: Settings) -> TestClient:
    web = settings.web_path
    (web / "assets").mkdir(parents=True)
    (web / "index.html").write_text("<!doctype html><title>HoverPaper</title>")
    (web / "assets" / "app.js").write_text("console.log(1)")
    (web / "manifest.webmanifest").write_text("{}")
    (web.parent / "secret.txt").write_text("secret")
    client = TestClient(create_app(settings), client=("127.0.0.1", 5000))
    client.headers["host"] = "localhost"
    return client


def test_pages_files_and_api_share_one_address(settings: Settings) -> None:
    client = _app(settings)
    for path in ("/", "/vocab", "/review", "/papers/abc"):
        response = client.get(path, headers=PAGE)
        assert "<title>HoverPaper</title>" in response.text, path
        assert response.headers["cache-control"] == "no-cache"
    assert client.get("/assets/app.js").text == "console.log(1)"
    manifest = client.get("/manifest.webmanifest")
    assert manifest.headers["content-type"].startswith("application/manifest+json")
    # 화면이 부르는 API는 문서를 달라고 하지 않으므로 그대로 JSON이다.
    assert client.get("/papers/abc").json()["detail"]["code"] == "NOT_FOUND"
    assert client.get("/papers").json() == []
    assert client.get("/health").json()["status"] == "ok"
    # 다른 내려받기 주소는 브라우저로 직접 열어도 화면으로 바뀌지 않는다.
    assert "<title>" not in client.get("/updates/latest.json", headers=PAGE).text


def test_nothing_outside_the_build_folder(settings: Settings) -> None:
    client = _app(settings)
    for path in ("/../secret.txt", "/%2e%2e/secret.txt", "/assets/..%2f..%2fsecret.txt", "/%00"):
        assert "secret" not in client.get(path).text, path


def test_screen_is_hidden_from_other_devices_until_allowed(settings: Settings) -> None:
    _app(settings)
    outside = TestClient(create_app(settings), client=("192.168.0.9", 5000))
    response = outside.get("/", headers=PAGE)
    assert response.status_code == 403
    assert response.json()["detail"]["code"] == "REMOTE_OFF"
