from pathlib import Path

from pydantic import SecretStr, ValidationError, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict, SettingsError

DEFAULT_HOST = "127.0.0.1"
WAREHOUSE_PORT = 8001
SUPERVISOR_PORT = 8000
DEFAULT_DATABASE_PATH = Path("./data/fleet.db")


class ConfigurationError(ValueError):
    pass


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_prefix="FLEET_",
        env_file=".env",
        extra="ignore",
        hide_input_in_errors=True,
    )

    access_token: SecretStr
    database_path: Path = DEFAULT_DATABASE_PATH

    @field_validator("access_token")
    @classmethod
    def require_nonblank_token(cls, value: SecretStr) -> SecretStr:
        if not value.get_secret_value().strip():
            raise ValueError("FLEET_ACCESS_TOKEN must not be blank")
        return value


def load_settings() -> Settings:
    try:
        return Settings()  # pyright: ignore[reportCallIssue]
    except ValidationError as exc:
        prefix = Settings.model_config.get("env_prefix", "")
        invalid = sorted(
            {
                f"{prefix}{str(error['loc'][0]).upper()}"
                for error in exc.errors(include_input=False, include_context=False)
                if error["loc"] and error["loc"][0] in Settings.model_fields
            }
        )
        names = ", ".join(invalid) or f"{prefix} settings"
        raise ConfigurationError(f"Invalid configuration: check {names}.") from None
    except SettingsError:
        prefix = Settings.model_config.get("env_prefix", "")
        raise ConfigurationError(f"Invalid configuration: check {prefix} settings.") from None
