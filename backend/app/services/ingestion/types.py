from dataclasses import dataclass, field
from typing import Any


class IngestionError(Exception):
    """Raised when document validation or extraction fails."""


@dataclass(slots=True)
class ExtractedBlock:
    text: str
    page_number: int | None = None
    slide_number: int | None = None
    heading: str | None = None
    section_path: str | None = None
    block_type: str = "paragraph"
    extraction_method: str = "native"
    metadata: dict[str, Any] = field(default_factory=dict)


@dataclass(slots=True)
class ExtractionResult:
    blocks: list[ExtractedBlock]
    page_count: int = 0
    ocr_used: bool = False
    metadata: dict[str, Any] = field(default_factory=dict)
