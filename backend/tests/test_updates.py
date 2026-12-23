"""앱 업데이트 안내: 버전 비교, latest.json 형식, 파일 내주기."""

from collections.abc import Callable
from pathlib import Path

from fastapi.testclient import TestClient

from app.config import Settings
from app.services.updates import parse_version, update_file


def _put(root: Path, relative: str, text: str = "x") -> None:
    path = root / relative
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def test_version_compare_is_numeric() -> None:
    assert parse_version("0.10.0") > parse_version("0.9.9")  # type: ignore[operator]
    assert parse_version("v1.2.3") == (1, 2, 3)
    assert parse_version("latest") is None


def test_nothing_to_offer_is_204(make_client: Callable[..., TestClient]) -> None:
    client = make_client()
    assert client.get("/updates/latest.json").status_code == 204
    assert client.get("/updates/android.json").status_code == 204


def test_latest_json_has_highest_signed_version(
    make_client: Callable[..., TestClient], settings: Settings
) -> None:
    root = settings.updates_path
    for version in ("0.9.0", "0.10.0"):
        _put(root, f"desktop/{version}/darwin-aarch64/HoverPaper.app.tar.gz")
        _put(
            root, f"desktop/{version}/darwin-aarch64/HoverPaper.app.tar.gz.sig", f"sig-{version}\n"
        )
    # 서명이 없는 더 새 버전은 내지 않는다.
    _put(root, "desktop/0.11.0/darwin-aarch64/HoverPaper.app.tar.gz")

    client = make_client()
    body = client.get("/updates/latest.json").json()
    assert body["version"] == "0.10.0"
    assert body["pub_date"].endswith("+00:00")
    platform = body["platforms"]["darwin-aarch64"]
    assert platform["signature"] == "sig-0.10.0"
    assert platform["url"].endswith(
        "/updates/files/desktop/0.10.0/darwin-aarch64/HoverPaper.app.tar.gz"
    )
    assert client.get(platform["url"]).text == "x"


def test_android_manifest_and_download(
    make_client: Callable[..., TestClient], settings: Settings
) -> None:
    _put(settings.updates_path, "android/HoverPaper-0.2.0.apk", "apk")
    _put(settings.updates_path, "android/HoverPaper-0.1.0.apk", "old")
    client = make_client()
    body = client.get("/updates/android.json").json()
    assert body["version"] == "0.2.0"
    assert client.get(body["url"]).text == "apk"


def test_files_outside_the_updates_folder_are_refused(
    make_client: Callable[..., TestClient], settings: Settings
) -> None:
    _put(settings.updates_path.parent, "secret.txt")
    settings.updates_path.mkdir(parents=True, exist_ok=True)
    assert update_file(settings.updates_path, "../secret.txt") is None
    assert make_client().get("/updates/files/%2e%2e/secret.txt").status_code == 404
