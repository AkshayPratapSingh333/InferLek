from datetime import datetime
from pydantic import BaseModel


class DocumentResponse(BaseModel):
    id: str
    workspace_id: str
    version_id: str
    original_filename: str
    mime_type: str
    file_type: str
    file_size_bytes: int
    status: str
    error_message: str | None = None
    page_count: int
    chunk_count: int
    ocr_used: bool
    metadata_json: dict
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class DocumentChunkResponse(BaseModel):
    id: str
    document_id: str
    chunk_index: int
    page_number: int | None = None
    slide_number: int | None = None
    heading: str | None = None
    section_path: str | None = None
    block_type: str
    extraction_method: str
    content: str
    char_start: int
    char_end: int

    model_config = {"from_attributes": True}
