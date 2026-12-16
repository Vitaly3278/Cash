from pydantic import BaseModel, ConfigDict


class Request(BaseModel):
    """Не превращать опечатку в лишний сигнал настроек и не обрезать интересы молча."""
    model_config = ConfigDict(extra="forbid")
