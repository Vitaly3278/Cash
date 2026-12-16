"""Контракты API. None в профиле — настройка ещё не сделана."""

from typing import Literal
from urllib.parse import urlsplit

from pydantic import Field, field_validator

from .models_base import Request


class ProfileInput(Request):
    birth_date: str | None = None
    interests: list[str] = Field(default_factory=list, max_length=16)

    @field_validator("birth_date")
    @classmethod
    def clean_date(cls, value: str | None) -> str | None:
        cleaned = value.strip() if value is not None else None
        if isinstance(cleaned, str):
            if len(cleaned) == 10 and cleaned[4] == "-" and cleaned[7] == "-":
                if cleaned[:4].isdigit() and cleaned[5:7].isdigit() and cleaned[8:].isdigit():
                    return cleaned
            if cleaned:
                raise ValueError("Укажите дату в формате ГГГГ-ММ-ДД")
            return None
        if cleaned is not None:
            raise ValueError("Укажите дату в формате ГГГГ-ММ-ДД")
        return None

    @field_validator("interests")
    @classmethod
    def clean_interests(cls, values: list[str]) -> list[str]:
        result = []
        for value in values:
            item = value.strip()
            if not item or len(item) > 100 or any(c in item for c in "\r\n\0"):
                raise ValueError("Название интереса должно содержать от 1 до 100 символов")
            if item not in result:
                result.append(item)
        return sorted(result)


class HabitInput(Request):
    name: str = Field(min_length=1, max_length=80)
    selected_date: str = Field(min_length=10, max_length=10)

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        value = " ".join(value.split())
        if not value:
            raise ValueError("Название привычки не может быть пустым")
        return value


class DayInput(Request):
    selected_date: str = Field(min_length=10, max_length=10)


class RatingInput(Request):
    rating: Literal["interesting", "boring"]


class InterestName(Request):
    name: str


def safe_article_link(value: str | None) -> str | None:
    if not value:
        return None
    try:
        parsed = urlsplit(value.strip())
    except ValueError:
        return None
    if parsed.scheme not in {"http", "https"} or not parsed.hostname or parsed.username or parsed.password:
        return None
    return value.strip()
