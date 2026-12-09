from __future__ import annotations

import io
import logging
from pathlib import Path

import fitz  # PyMuPDF
import openpyxl
import pandas as pd
import pytesseract
from docx import Document as DocxDocument
from docx.oxml.table import CT_Tbl
from docx.oxml.text.paragraph import CT_P
from docx.table import Table
from docx.text.paragraph import Paragraph
from PIL import Image
from pptx import Presentation

from app.services.ingestion.types import ExtractedBlock, ExtractionResult, IngestionError

logger = logging.getLogger(__name__)


def _rows_to_markdown_table(rows: list[list[str]]) -> str:
    cleaned = [[str(cell or "").replace("\n", " ").strip() for cell in row] for row in rows]
    cleaned = [row for row in cleaned if any(cell for cell in row)]
    if not cleaned:
        return ""
    col_count = max(len(r) for r in cleaned)
    padded = [r + [""] * (col_count - len(r)) for r in cleaned]
    header = "| " + " | ".join(padded[0]) + " |"
    separator = "| " + " | ".join(["---"] * col_count) + " |"
    body = ["| " + " | ".join(r) + " |" for r in padded[1:]]
    return "\n".join([header, separator, *body])


def _run_ocr_on_image(image: Image.Image) -> tuple[str, float | None]:
    try:
        data = pytesseract.image_to_data(image, output_type=pytesseract.Output.DICT)
    except pytesseract.TesseractNotFoundError as exc:
        raise IngestionError("Tesseract OCR binary is not installed or not in PATH.") from exc

    words: list[str] = []
    confidences: list[float] = []
    for text_val, conf_val in zip(data.get("text", []), data.get("conf", [])):
        word = (text_val or "").strip()
        if word:
            words.append(word)
        try:
            conf_num = float(conf_val)
            if conf_num >= 0:
                confidences.append(conf_num)
        except (TypeError, ValueError):
            pass

    text = pytesseract.image_to_string(image).strip()
    avg_conf = round(sum(confidences) / len(confidences), 2) if confidences else None
    return text, avg_conf


def extract_pdf(file_path: Path) -> ExtractionResult:
    blocks: list[ExtractedBlock] = []
    ocr_used = False
    current_heading: str | None = None

    with fitz.open(file_path) as doc:
        page_count = len(doc)
        for page_idx, page in enumerate(doc, start=1):
            page_text = (page.get_text("text") or "").strip()

            # Extract tables first if PyMuPDF detects them
            try:
                tables = page.find_tables()
                for t_idx, table in enumerate(tables.tables if tables else []):
                    extracted = table.extract()
                    md_table = _rows_to_markdown_table(extracted)
                    if md_table:
                        blocks.append(
                            ExtractedBlock(
                                text=md_table,
                                page_number=page_idx,
                                heading=current_heading,
                                section_path=current_heading,
                                block_type="table",
                                extraction_method="pymupdf_table",
                                metadata={"table_index": t_idx},
                            )
                        )
            except Exception:
                logger.debug("PDF table detection skipped on page %s", page_idx)

            if len(page_text) >= 25:
                # Extract reading-order text blocks and infer headings from font size
                page_dict = page.get_text("dict")
                body_sizes: list[float] = []
                for b in page_dict.get("blocks", []):
                    for line in b.get("lines", []):
                        for span in line.get("spans", []):
                            if span.get("text", "").strip():
                                body_sizes.append(float(span.get("size", 11.0)))
                median_size = sorted(body_sizes)[len(body_sizes) // 2] if body_sizes else 11.0

                for b in page_dict.get("blocks", []):
                    if b.get("type", 0) != 0:
                        continue
                    lines_text: list[str] = []
                    max_span_size = 0.0
                    for line in b.get("lines", []):
                        line_str = "".join(span.get("text", "") for span in line.get("spans", [])).strip()
                        if line_str:
                            lines_text.append(line_str)
                        for span in line.get("spans", []):
                            max_span_size = max(max_span_size, float(span.get("size", 0.0)))

                    block_text = "\n".join(lines_text).strip()
                    if not block_text:
                        continue

                    is_heading = max_span_size >= median_size * 1.2 and len(block_text) <= 140
                    if is_heading:
                        current_heading = block_text
                        blocks.append(
                            ExtractedBlock(
                                text=block_text,
                                page_number=page_idx,
                                heading=current_heading,
                                section_path=current_heading,
                                block_type="heading",
                                extraction_method="pymupdf",
                            )
                        )
                    else:
                        blocks.append(
                            ExtractedBlock(
                                text=block_text,
                                page_number=page_idx,
                                heading=current_heading,
                                section_path=current_heading,
                                block_type="paragraph",
                                extraction_method="pymupdf",
                            )
                        )
            else:
                # OCR fallback for scanned/image-only PDF pages
                try:
                    pix = page.get_pixmap(dpi=200)
                    img = Image.open(io.BytesIO(pix.tobytes("png")))
                    ocr_text, avg_conf = _run_ocr_on_image(img)
                    if ocr_text:
                        ocr_used = True
                        blocks.append(
                            ExtractedBlock(
                                text=f"[OCR Extracted Text - Page {page_idx}]\n{ocr_text}",
                                page_number=page_idx,
                                heading=current_heading,
                                section_path=current_heading,
                                block_type="ocr",
                                extraction_method="tesseract_ocr",
                                metadata={"ocr_confidence": avg_conf},
                            )
                        )
                except IngestionError as exc:
                    logger.warning("OCR fallback unavailable on PDF page %s: %s", page_idx, exc)

    return ExtractionResult(blocks=blocks, page_count=page_count, ocr_used=ocr_used)


def extract_docx(file_path: Path) -> ExtractionResult:
    doc = DocxDocument(str(file_path))
    blocks: list[ExtractedBlock] = []
    heading_stack: list[tuple[int, str]] = []

    def current_section_path() -> str | None:
        return " > ".join(title for _, title in heading_stack) if heading_stack else None

    def current_heading() -> str | None:
        return heading_stack[-1][1] if heading_stack else None

    for child in doc.element.body.iterchildren():
        if isinstance(child, CT_P):
            para = Paragraph(child, doc)
            text = para.text.strip()
            if not text:
                continue
            style_name = (para.style.name or "") if para.style else ""
            if style_name.startswith("Heading"):
                try:
                    level = int(style_name.replace("Heading", "").strip() or "1")
                except ValueError:
                    level = 1
                while heading_stack and heading_stack[-1][0] >= level:
                    heading_stack.pop()
                heading_stack.append((level, text))
                blocks.append(
                    ExtractedBlock(
                        text=text,
                        heading=text,
                        section_path=current_section_path(),
                        block_type="heading",
                        extraction_method="python-docx",
                        metadata={"heading_level": level},
                    )
                )
            else:
                b_type = "list" if "List" in style_name else "paragraph"
                blocks.append(
                    ExtractedBlock(
                        text=text,
                        heading=current_heading(),
                        section_path=current_section_path(),
                        block_type=b_type,
                        extraction_method="python-docx",
                    )
                )
        elif isinstance(child, CT_Tbl):
            table = Table(child, doc)
            rows = [[cell.text.strip() for cell in row.cells] for row in table.rows]
            md_table = _rows_to_markdown_table(rows)
            if md_table:
                blocks.append(
                    ExtractedBlock(
                        text=md_table,
                        heading=current_heading(),
                        section_path=current_section_path(),
                        block_type="table",
                        extraction_method="python-docx",
                    )
                )

    return ExtractionResult(blocks=blocks, page_count=1, ocr_used=False)


def extract_pptx(file_path: Path) -> ExtractionResult:
    prs = Presentation(str(file_path))
    blocks: list[ExtractedBlock] = []

    for slide_idx, slide in enumerate(prs.slides, start=1):
        slide_title = None
        if slide.shapes.title and slide.shapes.title.text:
            slide_title = slide.shapes.title.text.strip()

        if slide_title:
            blocks.append(
                ExtractedBlock(
                    text=slide_title,
                    slide_number=slide_idx,
                    heading=slide_title,
                    section_path=f"Slide {slide_idx}: {slide_title}",
                    block_type="heading",
                    extraction_method="python-pptx",
                )
            )

        section_path = f"Slide {slide_idx}: {slide_title}" if slide_title else f"Slide {slide_idx}"

        for shape in slide.shapes:
            if shape == slide.shapes.title:
                continue
            if shape.has_text_frame:
                text = shape.text_frame.text.strip()
                if text:
                    blocks.append(
                        ExtractedBlock(
                            text=text,
                            slide_number=slide_idx,
                            heading=slide_title,
                            section_path=section_path,
                            block_type="paragraph",
                            extraction_method="python-pptx",
                        )
                    )
            elif shape.has_table:
                rows = [[cell.text.strip() for cell in row.cells] for row in shape.table.rows]
                md_table = _rows_to_markdown_table(rows)
                if md_table:
                    blocks.append(
                        ExtractedBlock(
                            text=md_table,
                            slide_number=slide_idx,
                            heading=slide_title,
                            section_path=section_path,
                            block_type="table",
                            extraction_method="python-pptx",
                        )
                    )

        if slide.has_notes_slide and slide.notes_slide.notes_text_frame:
            notes = slide.notes_slide.notes_text_frame.text.strip()
            if notes:
                blocks.append(
                    ExtractedBlock(
                        text=f"Speaker Notes: {notes}",
                        slide_number=slide_idx,
                        heading=slide_title,
                        section_path=section_path,
                        block_type="notes",
                        extraction_method="python-pptx",
                    )
                )

    return ExtractionResult(blocks=blocks, page_count=len(prs.slides), ocr_used=False)


def extract_text_or_markdown(file_path: Path, is_markdown: bool = False) -> ExtractionResult:
    raw_text = file_path.read_text(encoding="utf-8", errors="replace")
    lines = raw_text.splitlines()
    blocks: list[ExtractedBlock] = []
    heading_stack: list[tuple[int, str]] = []
    buffer: list[str] = []
    in_code_block = False

    def current_section_path() -> str | None:
        return " > ".join(title for _, title in heading_stack) if heading_stack else None

    def current_heading() -> str | None:
        return heading_stack[-1][1] if heading_stack else None

    def flush_buffer(block_type: str = "paragraph") -> None:
        nonlocal buffer
        text = "\n".join(buffer).strip()
        buffer = []
        if text:
            blocks.append(
                ExtractedBlock(
                    text=text,
                    heading=current_heading(),
                    section_path=current_section_path(),
                    block_type=block_type,
                    extraction_method="native_markdown" if is_markdown else "native_text",
                )
            )

    for line in lines:
        stripped = line.strip()
        if is_markdown and stripped.startswith("```"):
            if in_code_block:
                buffer.append(line)
                flush_buffer(block_type="code")
                in_code_block = False
            else:
                flush_buffer()
                in_code_block = True
                buffer.append(line)
            continue

        if not in_code_block and is_markdown and stripped.startswith("#"):
            hash_count = len(stripped) - len(stripped.lstrip("#"))
            if 1 <= hash_count <= 6 and (len(stripped) == hash_count or stripped[hash_count] == " "):
                flush_buffer()
                heading_text = stripped[hash_count:].strip()
                while heading_stack and heading_stack[-1][0] >= hash_count:
                    heading_stack.pop()
                heading_stack.append((hash_count, heading_text))
                blocks.append(
                    ExtractedBlock(
                        text=heading_text,
                        heading=heading_text,
                        section_path=current_section_path(),
                        block_type="heading",
                        extraction_method="native_markdown",
                        metadata={"heading_level": hash_count},
                    )
                )
                continue

        if not in_code_block and stripped == "":
            flush_buffer()
        else:
            buffer.append(line)

    flush_buffer(block_type="code" if in_code_block else "paragraph")
    return ExtractionResult(blocks=blocks, page_count=1, ocr_used=False)


def extract_tabular(file_path: Path, file_type: str) -> ExtractionResult:
    blocks: list[ExtractedBlock] = []

    if file_type == "csv":
        df = pd.read_csv(file_path)
        sheets = [("CSV", df)]
    else:
        wb = openpyxl.load_workbook(file_path, read_only=True, data_only=True)
        sheet_names = wb.sheetnames
        wb.close()
        sheets = [(name, pd.read_excel(file_path, sheet_name=name)) for name in sheet_names]

    for sheet_name, df in sheets:
        if df.empty:
            continue
        headers = [str(col) for col in df.columns]
        # Group rows into manageable table blocks while preserving headers
        batch_size = 25
        for start_row in range(0, len(df), batch_size):
            end_row = min(start_row + batch_size, len(df))
            sub_df = df.iloc[start_row:end_row]
            rows = [headers] + [["" if pd.isna(val) else str(val) for val in row] for row in sub_df.values.tolist()]
            md_table = _rows_to_markdown_table(rows)
            if md_table:
                section = f"Sheet: {sheet_name} (Rows {start_row + 1}-{end_row})"
                blocks.append(
                    ExtractedBlock(
                        text=md_table,
                        heading=sheet_name,
                        section_path=section,
                        block_type="table",
                        extraction_method="pandas_openpyxl" if file_type == "xlsx" else "pandas_csv",
                        metadata={
                            "sheet_name": sheet_name,
                            "row_start": start_row + 1,
                            "row_end": end_row,
                            "columns": headers,
                        },
                    )
                )

    return ExtractionResult(blocks=blocks, page_count=max(1, len(sheets)), ocr_used=False)


def extract_image(file_path: Path) -> ExtractionResult:
    with Image.open(file_path) as img:
        text, avg_conf = _run_ocr_on_image(img)
    blocks: list[ExtractedBlock] = []
    if text:
        blocks.append(
            ExtractedBlock(
                text=f"[OCR Extracted Text]\n{text}",
                page_number=1,
                block_type="ocr",
                extraction_method="tesseract_ocr",
                metadata={"ocr_confidence": avg_conf},
            )
        )
    return ExtractionResult(
        blocks=blocks,
        page_count=1,
        ocr_used=True,
        metadata={"ocr_confidence": avg_conf},
    )


def extract_document(file_path: Path, file_type: str) -> ExtractionResult:
    if file_type == "pdf":
        return extract_pdf(file_path)
    if file_type == "docx":
        return extract_docx(file_path)
    if file_type == "pptx":
        return extract_pptx(file_path)
    if file_type == "markdown":
        return extract_text_or_markdown(file_path, is_markdown=True)
    if file_type == "txt":
        return extract_text_or_markdown(file_path, is_markdown=False)
    if file_type in {"csv", "xlsx"}:
        return extract_tabular(file_path, file_type=file_type)
    if file_type == "image":
        return extract_image(file_path)
    raise IngestionError(f"Unsupported file_type '{file_type}'")
