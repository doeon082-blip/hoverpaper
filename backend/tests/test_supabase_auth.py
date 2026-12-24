"""Supabase 토큰 확인. 키는 테스트에서 만들고, 로그인 서버는 목이다(네트워크 없음)."""

import json
import time
import uuid
from collections.abc import Callable
from typing import Any

import httpx
import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import ec
from jwt.algorithms import ECAlgorithm

from app.auth.supabase_jwt import AuthUnavailableError, SupabaseVerifier
from app.models import AuthError, ForbiddenError

URL = "https://project.supabase.co"
ISSUER = f"{URL}/auth/v1"
EMAIL = "me@example.com"
USER = str(uuid.uuid4())
KEY = ec.generate_private_key(ec.SECP256R1())


def public_keys() -> dict[str, Any]:
    jwk = json.loads(ECAlgorithm.to_jwk(KEY.public_key()))
    return {"keys": [{**jwk, "kid": "k1", "use": "sig", "alg": "ES256"}]}


class Keys(jwt.PyJWKClient):
    """실제 PyJWKClient에서 내려받는 부분만 바꾼다. keys가 None이면 연결 실패."""

    def __init__(self, keys: dict[str, Any] | None) -> None:
        super().__init__(f"{ISSUER}/.well-known/jwks.json")
        self.keys = keys

    def fetch_data(self) -> Any:
        if self.keys is None:
            raise jwt.PyJWKClientConnectionError("연결 실패")
        return self.keys


def token(key: Any = KEY, algorithm: str = "ES256", kid: str = "k1", **claims: Any) -> str:
    body = {
        "sub": USER,
        "email": EMAIL,
        "aud": "authenticated",
        "iss": ISSUER,
        "exp": int(time.time()) + 600,
        **claims,
    }
    return jwt.encode(body, key, algorithm=algorithm, headers={"kid": kid})


class Server:
    """/auth/v1/user 목. 받은 요청을 남긴다."""

    def __init__(self, status: int = 200, user: Any = None) -> None:
        self.status = status
        self.user = user if user is not None else {"id": USER, "email": EMAIL}
        self.seen: list[httpx.Request] = []

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.seen.append(request)
        if self.status == 0:
            raise httpx.ConnectError("꺼짐", request=request)
        return httpx.Response(self.status, json=self.user)


def verifier(
    server: Server,
    keys: dict[str, Any] | None = None,
    clock: Callable[[], float] = time.monotonic,
    email: str = EMAIL,
) -> SupabaseVerifier:
    return SupabaseVerifier(
        URL,
        "publishable",
        email,
        jwks=Keys(public_keys() if keys is None else keys),
        http=httpx.Client(transport=httpx.MockTransport(server)),
        clock=clock,
    )


OLD_SECRET = "old-shared-secret-old-shared-secret"


def old_token(**claims: Any) -> str:
    return token(OLD_SECRET, "HS256", **claims)


def test_signed_token_is_checked_without_asking_the_server() -> None:
    server = Server()
    assert verifier(server, email=" Me@Example.com ").verify(token()) == USER
    assert server.seen == []


@pytest.mark.parametrize(
    "claims",
    [
        {"exp": int(time.time()) - 3600},
        {"aud": "anon"},
        {"iss": "https://other.supabase.co/auth/v1"},
        {"sub": None},
    ],
)
def test_bad_claims_are_rejected(claims: dict[str, Any]) -> None:
    with pytest.raises(AuthError):
        verifier(Server()).verify(token(**claims))


def test_token_signed_by_someone_else_is_rejected() -> None:
    with pytest.raises(AuthError):
        verifier(Server()).verify(token(ec.generate_private_key(ec.SECP256R1())))


@pytest.mark.parametrize("junk", ["", "abc", "a.b.c", "Bearer x"])
def test_junk_is_rejected(junk: str) -> None:
    server = Server()
    with pytest.raises(AuthError):
        verifier(server).verify(junk)
    assert server.seen == []


@pytest.mark.parametrize("email", ["other@example.com", "", None])
def test_only_the_allowed_account(email: str | None) -> None:
    with pytest.raises(ForbiddenError):
        verifier(Server()).verify(token(email=email))


def test_old_secret_token_is_asked_once_and_remembered() -> None:
    server, now = Server(), [1000.0]
    check = verifier(server, clock=lambda: now[0])
    sent = old_token()
    assert check.verify(sent) == USER and check.verify(sent) == USER
    assert len(server.seen) == 1
    assert server.seen[0].url == f"{ISSUER}/user"
    assert server.seen[0].headers["apikey"] == "publishable"
    assert server.seen[0].headers["authorization"] == f"Bearer {sent}"
    now[0] += 61
    assert check.verify(sent) == USER
    assert len(server.seen) == 2


@pytest.mark.parametrize("keys", [{"keys": []}, None])
def test_without_public_keys_the_server_is_asked(keys: dict[str, Any] | None) -> None:
    server = Server()
    check = SupabaseVerifier(
        URL,
        "publishable",
        EMAIL,
        jwks=Keys(keys),
        http=httpx.Client(transport=httpx.MockTransport(server)),
    )
    assert check.verify(token()) == USER
    assert len(server.seen) == 1


def test_unknown_key_id_asks_the_server() -> None:
    server = Server(status=401)
    with pytest.raises(AuthError):
        verifier(server).verify(token(kid="rotated"))
    assert len(server.seen) == 1


def test_server_says_no() -> None:
    server = Server(status=403, user={"msg": "bad jwt"})
    check = verifier(server)
    for _ in range(2):  # 거절은 기억하지 않는다.
        with pytest.raises(AuthError):
            check.verify(old_token())
    assert len(server.seen) == 2


@pytest.mark.parametrize(("status", "user"), [(0, None), (500, {}), (200, ["x"]), (200, {})])
def test_server_trouble_is_not_a_logout(status: int, user: Any) -> None:
    with pytest.raises(AuthUnavailableError):
        verifier(Server(status=status, user=user)).verify(old_token())
