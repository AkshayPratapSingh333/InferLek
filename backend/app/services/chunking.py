from __future__ import annotations

from dataclasses import dataclass, field
import re
import uuid

from app.services.ingestion.types import ExtractedBlock


@dataclass(slots=True)
class ChunkDraft:
    chunk_index: int
    parent_chunk_id: str | None
    page_number: int | None
    slide_number: int | None
    heading: str | None
    section_path: str | None
    block_type: str
    extraction_method: str
    content: str
    char_start: int
    char_end: int
    token_estimate: int
    metadata: dict = field(default_factory=dict)


def _split_oversized_text(text: str, max_chars: int, overlap: int) -> list[str]:
    if len(text) <= max_chars:
        return [text]

    # Split by sentence boundaries first, then fall back to character slicing
    sentences = re.split(r"(?<=[.!?])\s+", text)
    parts: list[str] = []
    current = ""

    for sentence in sentences:
        if len(sentence) > max_chars:
            if current:
                parts.append(current.strip())
                current = ""
            start = 0
            step = max(1, max_chars - overlap)
            while start < len(sentence):
                parts.append(sentence[start : start + max_chars].strip())
                start += step
            continue

        candidate = f"{current} {sentence}".strip() if current else sentence
        if len(candidate) <= max_chars:
            current = candidate
        else:
            if current:
                parts.append(current.strip())
            tail = current[-overlap:].strip() if overlap > 0 and current else ""
            current = f"{tail} {sentence}".strip() if tail and len(tail) + len(sentence) + 1 <= max_chars else sentence

    if current.strip():
        parts.append(current.strip())

    return [p for p in parts if p]


def _split_markdown_table(table_text: str, max_chars: int) -> list[str]:
    lines = [line for line in table_text.splitlines() if line.strip()]
    if len(lines) <= 3 or len(table_text) <= int(max_chars * 1.5):
        return [table_text]

    header_block = "\n".join(lines[:2])
    body_rows = lines[2:]
    chunks: list[str] = []
    current_rows: list[str] = []

    for row in body_rows:
        candidate = header_block + "\n" + "\n".join(current_rows + [row])
        if current_rows and len(candidate) > max_chars:
            chunks.append(header_block + "\n" + "\n".join(current_rows))
            current_rows = [row]
        else:
            current_rows.append(row)

    if current_rows:
        chunks.append(header_block + "\n" + "\n".join(current_rows))

    return chunks


def chunk_extracted_blocks(
    blocks: list[ExtractedBlock],
    *,
    chunk_size: int = 1200,
    chunk_overlap: int = 180,
) -> list[ChunkDraft]:
    """Structure-aware chunking preserving headings, pages, slides, and tables."""
    if not blocks:
        return []

    chunks: list[ChunkDraft] = []
    char_cursor = 0
    chunk_idx = 0

    current_group_key: tuple | None = None
    current_parent_id: str | None = None
    buffer_texts: list[str] = []
    buffer_block: ExtractedBlock | None = None

    def emit_chunk(text: str, ref_block: ExtractedBlock, parent_id: str | None, b_type: str | None = None) -> None:
        nonlocal char_cursor, chunk_idx
        clean_text = text.strip()
        if not clean_text:
            return
        start = char_cursor
        end = start + len(clean_text)
        char_cursor = end + 1
        chunks.append(
            ChunkDraft(
                chunk_index=chunk_idx,
                parent_chunk_id=parent_id,
                page_number=ref_block.page_number,
                slide_number=ref_block.slide_number,
                heading=ref_block.heading,
                section_path=ref_block.section_path,
                block_type=b_type or ref_block.block_type,
                extraction_method=ref_block.extraction_method,
                content=clean_text,
                char_start=start,
                char_end=end,
                token_estimate=max(1, len(clean_text) // 4),
                metadata=dict(ref_block.metadata),
            )
        )
        chunk_idx += 1

    def flush_buffer() -> None:
        nonlocal buffer_texts, buffer_block
        if not buffer_texts or buffer_block is None:
            buffer_texts = []
            buffer_block = None
            return
        combined = "\n\n".join(buffer_texts).strip()
        for piece in _split_oversized_text(combined, max_chars=chunk_size, overlap=chunk_overlap):
            emit_chunk(piece, buffer_block, current_parent_id)
        buffer_texts = []
        buffer_block = None

    for block in blocks:
        group_key = (block.page_number, block.slide_number, block.section_path)
        if group_key != current_group_key:
            flush_buffer()
            current_group_key = group_key
            current_parent_id = str(uuid.uuid4())

        # Tables and code blocks stay intact or split while repeating table headers
        if block.block_type == "table":
            flush_buffer()
            for table_part in _split_markdown_table(block.text, max_chars=chunk_size):
                emit_chunk(table_part, block, current_parent_id, b_type="table")
            continue

        if block.block_type == "code":
            flush_buffer()
            for code_part in _split_oversized_text(block.text, max_chars=chunk_size, overlap=0):
                emit_chunk(code_part, block, current_parent_id, b_type="code")
            continue

        # Attach headings directly as a prefix for the upcoming section text
        block_text = f"## {block.text}" if block.block_type == "heading" else block.text
        candidate_len = sum(len(t) for t in buffer_texts) + len(block_text) + (2 * len(buffer_texts))

        if buffer_texts and candidate_len > chunk_size:
            flush_buffer()

        buffer_texts.append(block_text)
        if buffer_block is None or buffer_block.block_type == "heading":
            buffer_block = block

    flush_buffer()
    return chunks
