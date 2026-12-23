"""로컬 모드의 접속 규칙: 사설망 확인, 기기 등록(6자리 코드), 기기 토큰(해시만 저장)."""

import hashlib
import ipaddress
import secrets
import socket
from datetime import UTC, datetime, timedelta
from urllib.parse import urlsplit

from app.models import AppError
from app.repo.base import Repository

LOCAL_USER_ID = "local-user"
TOKEN_BYTES = 32
CODE_TTL = timedelta(minutes=5)
MAX_FAILURES = 5
LOCK_TIME = timedelta(minutes=10)
_LOCAL_HOSTNAMES = {"localhost", "127.0.0.1", "::1"}
_PRIVATE_NETWORKS = [
    ipaddress.ip_network(n)
    for n in (
        "127.0.0.0/8",
        "10.0.0.0/8",
        "172.16.0.0/12",
        "192.168.0.0/16",
        "100.64.0.0/10",  # Tailscale
        "::1/128",
        "fc00::/7",
        "fe80::/10",
    )
]


class PairingError(AppError):
    status = 403
    code = "PAIRING_FAILED"


def _address(host: str) -> ipaddress.IPv4Address | ipaddress.IPv6Address | None:
    try:
        address = ipaddress.ip_address(host.split("%")[0])
    except ValueError:
        return None
    if isinstance(address, ipaddress.IPv6Address) and address.ipv4_mapped:
        return address.ipv4_mapped
    return address


def is_loopback(host: str) -> bool:
    address = _address(host)
    return address is not None and address.is_loopback


def is_private(host: str) -> bool:
    """집 안 공유기 주소, Tailscale, 루프백만 True."""
    address = _address(host)
    if address is None:
        return False
    return any(address.version == n.version and address in n for n in _PRIVATE_NETWORKS)


def is_tailscale(host: str) -> bool:
    address = _address(host)
    return address is not None and address in ipaddress.ip_network("100.64.0.0/10")


def is_local_hostname(host_header: str) -> bool:
    """Host 헤더가 내 컴퓨터를 가리키는 이름인지. DNS 리바인딩과 프록시를 거른다."""
    return (urlsplit(f"//{host_header}").hostname or "") in _LOCAL_HOSTNAMES


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


# 어느 길로 나가는지 물어볼 목적지들: 집 공유기 대역 3개와 Tailscale(100.100.100.100).
_PROBES = ("10.255.255.255", "172.31.255.255", "192.168.255.255", "100.100.100.100")


def interface_addresses() -> list[str]:
    """이 컴퓨터의 IPv4 주소. UDP connect는 패킷을 보내지 않고 출구 주소만 정한다."""
    found: list[str] = []
    for target in _PROBES:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
            try:
                probe.connect((target, 1))
                found.append(probe.getsockname()[0])
            except OSError:
                pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            found.append(str(info[4][0]))
    except OSError:
        pass
    return list(dict.fromkeys(found))


def lan_addresses() -> list[str]:
    """다른 기기에 알려 줄 사설망·Tailscale 주소."""
    return [ip for ip in interface_addresses() if is_private(ip) and not is_loopback(ip)]


def has_public_address() -> bool:
    """공유기 없이 인터넷에 바로 물린 주소가 있는가."""
    addresses = (_address(ip) for ip in interface_addresses())
    return any(address is not None and address.is_global for address in addresses)


def create_pairing_code(repo: Repository) -> tuple[str, str]:
    """새 6자리 코드와 만료 시각. 코드도 해시로만 저장한다."""
    code = f"{secrets.randbelow(1_000_000):06d}"
    expires = datetime.now(UTC) + CODE_TTL
    repo.upsert(
        "pairing_codes",
        {
            "code_hash": hash_token(code),
            "expires_at": expires.isoformat(),
            "used_at": None,
            "failed_count": 0,
            "locked_until": None,
        },
        ("code_hash",),
    )
    return code, expires.isoformat(timespec="seconds")


def _locked(repo: Repository) -> bool:
    until = repo.get_setting("pair_locked_until")
    return until is not None and datetime.fromisoformat(until) > datetime.now(UTC)


def _record_failure(repo: Repository) -> None:
    failures = int(repo.get_setting("pair_failures") or 0) + 1
    if failures >= MAX_FAILURES:
        repo.set_setting("pair_locked_until", (datetime.now(UTC) + LOCK_TIME).isoformat())
        failures = 0
    repo.set_setting("pair_failures", str(failures))


def pair_device(repo: Repository, code: str, name: str) -> tuple[str, str]:
    """코드가 맞으면 (기기 토큰, 기기 id). 코드는 한 번만, 5분 안에만 쓸 수 있다."""
    if _locked(repo):
        raise PairingError("코드를 여러 번 틀려서 10분 동안 잠겼어요.", "PAIRING_LOCKED")
    row = repo.one("pairing_codes", {"code_hash": hash_token(code)})
    if row is None:
        _record_failure(repo)
        raise PairingError("코드가 맞지 않아요.")
    if row.get("used_at") is not None:
        raise PairingError("이미 쓴 코드예요. 새 코드를 만들어 주세요.")
    if datetime.fromisoformat(str(row["expires_at"])) <= datetime.now(UTC):
        raise PairingError("코드가 만료됐어요. 새 코드를 만들어 주세요.")
    repo.update(
        "pairing_codes", {"code_hash": row["code_hash"]}, {"used_at": datetime.now(UTC).isoformat()}
    )
    repo.set_setting("pair_failures", "0")
    token = secrets.token_urlsafe(TOKEN_BYTES)
    device = repo.create_device(LOCAL_USER_ID, name.strip()[:60] or "새 기기", hash_token(token))
    return token, device.id


def remote_access_enabled(repo: Repository) -> bool:
    return repo.get_setting("remote_access") == "on"


def set_remote_access(repo: Repository, enabled: bool) -> None:
    repo.set_setting("remote_access", "on" if enabled else "off")
