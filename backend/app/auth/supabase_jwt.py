"""Supabase 로그인 토큰 확인(클라우드 모드). 비밀 키 없이 공개 정보만 쓴다.

새 서명 키(ES256·RS256)면 공개 키 목록(JWKS)으로 서명을 바로 확인한다. 옛 공유 비밀(HS256)이거나
공개 키를 못 받으면 Auth 서버의 /auth/v1/user에 토큰을 물어본다(docs/spec/31-unverified.md).
"""

import hashlib
import time
from collections.abc import Callable
from typing import Any

import httpx
import jwt

from app.models import AppError, AuthError, ForbiddenError

# 공개 키로 직접 확인하는 방식. 그 밖(HS256 등)은 서버에 묻는다. 섞으면 알고리즘 혼동이 생긴다.
_PUBLIC_KEY_ALGORITHMS = ("ES256", "RS256")
# 서버에 물어 확인한 토큰을 기억하는 시간. 요청마다 묻지 않되 로그아웃이 곧 반영되게 짧게 둔다.
_REMEMBER_SECONDS = 60
_REMEMBER_MAX = 100
_LOGIN_AGAIN = "로그인이 만료됐어요. 다시 로그인해 주세요."


class AuthUnavailableError(AppError):
    status = 503
    code = "AUTH_UNAVAILABLE"

    def __init__(self) -> None:
        super().__init__("로그인 서버에 연결하지 못했어요. 잠시 뒤 다시 해 주세요.")


class SupabaseVerifier:
    def __init__(
        self,
        url: str,
        publishable_key: str,
        allowed_email: str,
        *,
        jwks: jwt.PyJWKClient | None = None,
        http: httpx.Client | None = None,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self._issuer = f"{url.rstrip('/')}/auth/v1"
        self._key = publishable_key
        self._email = allowed_email.strip().casefold()
        self._jwks = jwks or jwt.PyJWKClient(f"{self._issuer}/.well-known/jwks.json", timeout=10)
        self._http = http or httpx.Client(timeout=10)
        self._clock = clock
        self._asked: dict[str, tuple[float, dict[str, Any]]] = {}

    def verify(self, token: str) -> str:
        """맞는 토큰이고 허용한 계정이면 사용자 ID(UUID). 아니면 401·403."""
        if not token:
            raise AuthError("로그인이 필요해요.")
        claims = self._claims(token)
        # 이 서버는 한 사람용이다. 가입이 실수로 켜져 있어도 다른 계정은 들이지 않는다.
        if str(claims.get("email", "")).casefold() != self._email:
            raise ForbiddenError("이 서버에서 쓸 수 없는 계정이에요.")
        return str(claims["sub"])

    def _claims(self, token: str) -> dict[str, Any]:
        try:
            algorithm = jwt.get_unverified_header(token).get("alg")
        except jwt.PyJWTError as error:
            raise AuthError(_LOGIN_AGAIN) from error
        if algorithm not in _PUBLIC_KEY_ALGORITHMS:
            return self._ask(token)
        try:
            key = self._jwks.get_signing_key_from_jwt(token)
        except jwt.PyJWTError:  # 키를 못 받음, 빈 목록, 모르는 kid. 서버가 대신 확인한다.
            return self._ask(token)
        try:
            claims: dict[str, Any] = jwt.decode(
                token,
                key,
                algorithms=list(_PUBLIC_KEY_ALGORITHMS),
                audience="authenticated",
                issuer=self._issuer,
                options={"require": ["exp", "sub"]},
                leeway=30,  # 서버와 로그인 서버의 시계가 조금 달라도 받는다.
            )
        except jwt.PyJWTError as error:
            raise AuthError(_LOGIN_AGAIN) from error
        return claims

    def _ask(self, token: str) -> dict[str, Any]:
        digest = hashlib.sha256(token.encode()).hexdigest()
        now = self._clock()
        remembered = self._asked.get(digest)
        if remembered and remembered[0] > now:
            return remembered[1]
        headers = {"apikey": self._key, "Authorization": f"Bearer {token}"}
        try:
            response = self._http.get(f"{self._issuer}/user", headers=headers)
            if response.status_code in (401, 403):
                raise AuthError(_LOGIN_AGAIN)
            response.raise_for_status()
            user = response.json()
            claims = {"sub": str(user["id"]), "email": user.get("email") or ""}
        except (httpx.HTTPError, ValueError, KeyError, TypeError) as error:
            raise AuthUnavailableError() from error
        if len(self._asked) >= _REMEMBER_MAX:
            self._asked.clear()
        self._asked[digest] = (now + _REMEMBER_SECONDS, claims)
        return claims
