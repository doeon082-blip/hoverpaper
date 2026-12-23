"""패키지가 import되는지 확인하는 최소 테스트."""

import app


def test_version() -> None:
    assert app.__version__
