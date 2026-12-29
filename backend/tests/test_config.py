from pathlib import Path

import pytest

from fleet.config import (
    DEFAULT_DATABASE_PATH,
    ConfigurationError,
    load_settings,
)


@pytest.fixture(autouse=True)
def isolated_cwd(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    monkeypatch.chdir(tmp_path)
    for name in ("FLEET_ACCESS_TOKEN", "FLEET_DATABASE_PATH"):
        monkeypatch.delenv(name, raising=False)
    return tmp_path


def test_missing_token_names_the_variable():
    with pytest.raises(ConfigurationError) as raised:
        load_settings()
    assert "FLEET_ACCESS_TOKEN" in str(raised.value)


@pytest.mark.parametrize("blank", ["", "   ", "\t\n"])
def test_blank_token_is_rejected_without_echoing_it(blank: str, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("FLEET_ACCESS_TOKEN", blank)
    with pytest.raises(ConfigurationError) as raised:
        load_settings()
    assert "FLEET_ACCESS_TOKEN" in str(raised.value)
    assert repr(blank) not in str(raised.value)


def test_defaults_apply_when_only_the_token_is_set(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("FLEET_ACCESS_TOKEN", "secret-value")
    settings = load_settings()
    assert settings.database_path == DEFAULT_DATABASE_PATH
    assert settings.access_token.get_secret_value() == "secret-value"


def test_token_never_appears_in_repr(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("FLEET_ACCESS_TOKEN", "secret-value")
    settings = load_settings()
    assert "secret-value" not in repr(settings)
    assert "secret-value" not in str(settings)


def test_dotenv_in_working_directory_is_read_and_unknown_keys_ignored(
    isolated_cwd: Path,
):
    (isolated_cwd / ".env").write_text(
        "FLEET_ACCESS_TOKEN=from-dotenv\n"
        "FLEET_DATABASE_PATH=state/other.db\n"
        "FLEET_UNRELATED=1\n"
        "VITE_SOMETHING=2\n"
    )
    settings = load_settings()
    assert settings.access_token.get_secret_value() == "from-dotenv"
    assert settings.database_path == Path("state/other.db")


def test_environment_overrides_dotenv(isolated_cwd: Path, monkeypatch: pytest.MonkeyPatch):
    (isolated_cwd / ".env").write_text("FLEET_ACCESS_TOKEN=from-dotenv\n")
    monkeypatch.setenv("FLEET_ACCESS_TOKEN", "from-env")
    assert load_settings().access_token.get_secret_value() == "from-env"
