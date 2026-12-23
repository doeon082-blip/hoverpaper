"""앱 업데이트 안내. 맥의 data/updates/ 폴더에 둔 설치 파일 중 가장 높은 버전을 알려 준다.

폴더 모양:
- desktop/<버전>/<darwin-aarch64|windows-x86_64>/<파일>  + 같은 이름의 .sig
- android/HoverPaper-<버전>.apk
"""

import re
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from urllib.parse import quote

DESKTOP_TARGETS = ("darwin-aarch64", "windows-x86_64")
_VERSION = re.compile(r"^(\d+)\.(\d+)\.(\d+)$")
_APK = re.compile(r"^HoverPaper-(\d+\.\d+\.\d+)\.apk$")


def parse_version(text: str) -> tuple[int, int, int] | None:
    match = _VERSION.match(text.removeprefix("v"))
    if not match:
        return None
    major, minor, patch = (int(part) for part in match.groups())
    return major, minor, patch


def _desktop_platforms(folder: Path, base_url: str) -> dict[str, dict[str, str]]:
    """서명이 있는 설치 파일만 담는다. 서명 없는 업데이트는 앱이 거부한다."""
    platforms: dict[str, dict[str, str]] = {}
    for target in DESKTOP_TARGETS:
        for signature in sorted((folder / target).glob("*.sig")):
            bundle = signature.with_suffix("")
            if not bundle.is_file():
                continue
            path = bundle.relative_to(folder.parents[1]).as_posix()
            platforms[target] = {
                "signature": signature.read_text(encoding="utf-8").strip(),
                "url": f"{base_url}/updates/files/{quote(path)}",
            }
            break
    return platforms


def desktop_manifest(root: Path, base_url: str) -> dict[str, Any] | None:
    """Tauri updater가 읽는 latest.json. 낼 것이 없으면 None."""
    folders = sorted(
        (
            (version, folder)
            for folder in (root / "desktop").glob("*")
            if folder.is_dir() and (version := parse_version(folder.name))
        ),
        reverse=True,
    )
    for version, folder in folders:
        platforms = _desktop_platforms(folder, base_url)
        if platforms:
            published = datetime.fromtimestamp(folder.stat().st_mtime, UTC)
            return {
                "version": ".".join(map(str, version)),
                "pub_date": published.isoformat(timespec="seconds"),
                "platforms": platforms,
            }
    return None


def android_manifest(root: Path, base_url: str) -> dict[str, str] | None:
    found = [
        (version, path.name)
        for path in (root / "android").glob("*.apk")
        if (match := _APK.match(path.name)) and (version := parse_version(match.group(1)))
    ]
    if not found:
        return None
    version, name = max(found)
    return {
        "version": ".".join(map(str, version)),
        "url": f"{base_url}/updates/files/android/{quote(name)}",
    }


def update_file(root: Path, relative: str) -> Path | None:
    """업데이트 폴더 안의 파일만 내준다(../ 로 밖을 가리키면 None)."""
    base = root.resolve()
    path = (base / relative).resolve()
    return path if path.is_relative_to(base) and path.is_file() else None
