from datetime import datetime
from pydantic import BaseModel, Field


class WorkspaceCreateRequest(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: str = Field(default="", max_length=2000)


class WorkspaceUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = Field(default=None, max_length=2000)


class WorkspaceResponse(BaseModel):
    id: str
    owner_id: str
    name: str
    description: str
    document_count: int = 0
    storage_bytes: int = 0
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}
