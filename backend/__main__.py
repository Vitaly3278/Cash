"""Локальный запуск: python -m backend (порт и БД можно переопределить)."""
import os
import uvicorn


if __name__ == "__main__":
    uvicorn.run("backend.app:app", host=os.environ.get("NAVIGATOR_HOST", "127.0.0.1"), port=int(os.environ.get("NAVIGATOR_PORT", "8000")))
