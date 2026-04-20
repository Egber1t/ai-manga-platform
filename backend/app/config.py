from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    database_url: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/manga"
    jwt_secret_key: str = "change-me-in-production"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60 * 24
    deepseek_api_key: str = ""
    volcengine_api_key: str = ""

    # File storage paths (relative to backend working directory)
    temp_upload_dir: str = "uploads/temp"
    asset_character_dir: str = "uploads/assets/characters"
    asset_scene_dir: str = "uploads/assets/scenes"

    model_config = {"env_file": ".env", "env_file_encoding": "utf-8"}


settings = Settings()
