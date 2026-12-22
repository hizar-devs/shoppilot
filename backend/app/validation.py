from flask import request
from pydantic import BaseModel, ConfigDict

from app.errors import ApiError


class Schema(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


def parse(model: type[Schema]):
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise ApiError("Request body must be a JSON object.", 400)
    return model.model_validate(data)
