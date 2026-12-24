"""다른 기기 접속 보안(docs/spec/19 테스트 7개)과 '토큰 없이는 이 컴퓨터만' 규칙."""

import threading
from collections.abc import Callable
from datetime import UTC, datetime, timedelta

import pytest
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient

from app.auth import local
from app.deps import get_user_id
from app.repo.base import Repository
from app.repo.sqlite_repo import SqliteRepository
from app.serve import listen_addresses, listen_host, watch

Clients = Callable[..., TestClient]
LAN = "192.168.0.20"
LAN_URL = "http://192.168.0.10:8000"


@pytest.fixture
def lan(app: FastAPI, make_client: Clients, repo: Repository) -> TestClient:
    local.set_remote_access(repo, True)

    # 로그인이 필요한 임시 라우트: 어떤 라우트든 같은 get_user_id를 쓴다.
    @app.get("/probe")
    def probe(user_id: str = Depends(get_user_id)) -> str:
        return user_id

    return make_client(LAN, LAN_URL)


def _pair(repo: Repository, client: TestClient, name: str = "아이패드") -> str:
    code, _ = local.create_pairing_code(repo)
    response = client.post("/pair", json={"code": code, "name": name})
    assert response.status_code == 200, response.text
    return str(response.json()["token"])


def _bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_loopback_needs_no_token(client: TestClient) -> None:
    assert client.get("/devices").status_code == 200


def test_1_no_token_from_network_is_401(lan: TestClient) -> None:
    assert lan.get("/probe").status_code == 401
    assert lan.get("/probe", headers=_bearer("wrong")).status_code == 401


def test_2_revoked_device_token_is_401(
    lan: TestClient, client: TestClient, repo: Repository
) -> None:
    token = _pair(repo, lan)
    assert lan.get("/probe", headers=_bearer(token)).status_code == 200
    device_id = client.get("/devices").json()[0]["id"]
    assert client.delete(f"/devices/{device_id}").status_code == 200
    assert lan.get("/probe", headers=_bearer(token)).status_code == 401


def test_3_expired_and_used_codes_are_rejected(lan: TestClient, repo: Repository) -> None:
    code, _ = local.create_pairing_code(repo)
    assert lan.post("/pair", json={"code": code}).status_code == 200
    assert lan.post("/pair", json={"code": code}).status_code == 403

    old, _ = local.create_pairing_code(repo)
    past = (datetime.now(UTC) - timedelta(seconds=1)).isoformat()
    repo.update("pairing_codes", {"code_hash": local.hash_token(old)}, {"expires_at": past})
    assert lan.post("/pair", json={"code": old}).status_code == 403


def test_4_five_wrong_codes_lock_even_the_right_one(lan: TestClient, repo: Repository) -> None:
    code, _ = local.create_pairing_code(repo)
    wrong = f"{(int(code) + 1) % 1_000_000:06d}"
    for _ in range(5):
        assert lan.post("/pair", json={"code": wrong}).status_code == 403
    response = lan.post("/pair", json={"code": code})
    assert response.status_code == 403
    assert response.json()["detail"]["code"] == "PAIRING_LOCKED"


@pytest.mark.parametrize("host", ["8.8.8.8", "203.0.113.7", "2001:4860:4860::8888"])
def test_5_public_address_is_rejected(make_client: Clients, repo: Repository, host: str) -> None:
    local.set_remote_access(repo, True)
    response = make_client(host, LAN_URL).get("/health")
    assert response.status_code == 403
    assert response.json()["detail"]["code"] == "NOT_PRIVATE"


@pytest.mark.parametrize("host", ["192.168.1.5", "10.1.2.3", "172.20.0.4", "100.101.102.103"])
def test_private_and_tailscale_addresses_are_private(host: str) -> None:
    assert local.is_private(host)


def test_6_remote_access_off_means_loopback_only(make_client: Clients, repo: Repository) -> None:
    response = make_client(LAN, LAN_URL).get("/health")
    assert response.status_code == 403
    assert response.json()["detail"]["code"] == "REMOTE_OFF"
    assert listen_host("127.0.0.1", local.remote_access_enabled(repo)) == "127.0.0.1"
    local.set_remote_access(repo, True)
    assert listen_host("127.0.0.1", local.remote_access_enabled(repo)) == "0.0.0.0"


@pytest.mark.parametrize(
    ("addresses", "expected"),
    [
        (["192.168.0.5"], ["0.0.0.0"]),
        (["8.8.8.8", "100.100.1.2"], ["127.0.0.1", "100.100.1.2"]),
        (["8.8.8.8"], ["127.0.0.1"]),
        (["169.254.3.4", "10.0.0.2"], ["0.0.0.0"]),
    ],
)
def test_public_address_is_never_listened_on(
    addresses: list[str], expected: list[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(local, "interface_addresses", lambda: addresses)
    assert listen_addresses("127.0.0.1", True) == expected
    assert listen_addresses("127.0.0.1", False) == ["127.0.0.1"]
    assert listen_addresses("0.0.0.0", True) == ["0.0.0.0"]  # 직접 지정한 값은 그대로.


def test_server_reopens_when_addresses_change() -> None:
    seen = iter([["127.0.0.1"], ["127.0.0.1"], ["127.0.0.1", "100.100.1.2"]])
    changed: list[bool] = []
    watch(["127.0.0.1"], lambda: next(seen), lambda: changed.append(True), threading.Event(), 0)
    assert changed == [True]


def test_tailscale_serve_requests_are_not_treated_as_this_computer(
    make_client: Clients, repo: Repository
) -> None:
    local.set_remote_access(repo, True)
    # tailscale serve는 루프백에서 오지만 원래 Host 이름과 X-Forwarded-For를 붙인다.
    client = make_client("127.0.0.1", "https://mac.tail1234.ts.net")
    response = client.get("/papers", headers={"x-forwarded-for": "100.101.102.103"})
    assert response.status_code == 401


def test_pairing_answer_has_qr_with_tailscale_first(
    make_client: Clients, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(local, "interface_addresses", lambda: ["192.168.0.5", "100.100.1.2"])
    host = make_client("127.0.0.1", "http://localhost:8000")
    body = host.post("/devices/pairing-code").json()
    assert body["urls"] == ["http://100.100.1.2:8000", "http://192.168.0.5:8000"]
    assert body["qr"].startswith("data:image/svg+xml")
    monkeypatch.setattr(local, "interface_addresses", lambda: ["8.8.8.8"])
    assert host.post("/devices/pairing-code").json()["qr"] == ""


def test_7_database_keeps_only_hashes(lan: TestClient, repo: Repository) -> None:
    code, _ = local.create_pairing_code(repo)
    token = lan.post("/pair", json={"code": code}).json()["token"]
    # 저장소에 든 것을 통째로 글자로 뽑는다.
    if isinstance(repo, SqliteRepository):
        dump = "\n".join(repo.connection.iterdump())
        quoted = f"'{code}'"
    else:
        dump = repo._client.dump()
        quoted = f'"{code}"'
    assert token not in dump
    assert quoted not in dump
    assert local.hash_token(token) in dump


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("post", "/devices/pairing-code"),
        ("get", "/devices"),
        ("delete", "/devices/x"),
        ("get", "/remote-access"),
    ],
)
def test_device_management_is_local_only(
    lan: TestClient, repo: Repository, method: str, path: str
) -> None:
    token = _pair(repo, lan)
    response = lan.request(method, path, headers=_bearer(token))
    assert response.status_code == 403


def test_rebinding_host_and_proxy_are_not_local(make_client: Clients) -> None:
    # 다른 도메인이 127.0.0.1로 풀려도(DNS 리바인딩) 이 컴퓨터로 치지 않는다.
    rebound = make_client("127.0.0.1", "http://evil.example:8000")
    assert rebound.get("/devices").status_code == 403
    proxied = make_client().get("/devices", headers={"X-Forwarded-For": "8.8.8.8"})
    assert proxied.status_code == 403


def test_other_site_cannot_write(client: TestClient) -> None:
    body = {"enabled": True}
    bad = client.put("/remote-access", json=body, headers={"Origin": "https://evil.example"})
    assert bad.status_code == 403
    assert client.get("/remote-access").json() == {"enabled": False}
    good = client.put("/remote-access", json=body, headers={"Origin": "http://localhost:5173"})
    assert good.status_code == 200


def test_pairing_code_response(client: TestClient) -> None:
    body = client.post("/devices/pairing-code").json()
    assert len(body["code"]) == 6 and body["code"].isdigit()
    assert body["expires_at"]


def test_error_shape(client: TestClient) -> None:
    assert client.get("/nope").json()["detail"]["code"] == "NOT_FOUND"
    assert client.post("/pair", json={"code": "1"}).json()["detail"]["code"] == "INVALID_INPUT"
