from pathlib import Path

import fitz
import pandas as pd
import pytest
from docx import Document as DocxDocument
from fastapi import HTTPException
from pptx import Presentation

from app.core.config import Settings
from app.services.chunking import chunk_extracted_blocks
from app.services.ingestion import extract_document, validate_upload_file


def test_relative_storage_paths_resolve_from_project_root():
    settings = Settings(_env_file=None)

    assert settings.resolve_storage_path("storage/uploads/legacy.pdf") == (
        settings.project_root / "storage" / "uploads" / "legacy.pdf"
    )


def test_validate_upload_file_checks():
    file_type, mime = validate_upload_file("notes.md", "text/markdown", b"# Hello", 1024 * 1024)
    assert file_type == "markdown"
    assert mime == "text/markdown"

    with pytest.raises(HTTPException) as exc:
        validate_upload_file("malware.exe", "application/octet-stream", b"MZ", 1024)
    assert exc.value.status_code == 400

    with pytest.raises(HTTPException) as exc2:
        validate_upload_file("fake.pdf", "application/pdf", b"NOT_A_PDF", 1024)
    assert exc2.value.status_code == 400


def test_markdown_and_structure_chunking(tmp_path: Path):
    md_file = tmp_path / "arch.md"
    md_file.write_text(
        "# InferLek Architecture\n\n"
        "InferLek uses PostgreSQL with pgvector for dense search.\n\n"
        "## Hybrid Retrieval\n\n"
        "Reciprocal Rank Fusion combines dense and keyword rankings.\n\n"
        "```python\n"
        "# Not a markdown heading\n"
        "def rrf(rank, k=60):\n"
        "    return 1 / (k + rank)\n"
        "```\n",
        encoding="utf-8",
    )

    res = extract_document(md_file, "markdown")
    assert any(b.block_type == "code" for b in res.blocks)
    chunks = chunk_extracted_blocks(res.blocks, chunk_size=400, chunk_overlap=50)
    assert len(chunks) >= 2
    assert any("InferLek Architecture > Hybrid Retrieval" == c.section_path for c in chunks)


def test_pdf_docx_pptx_xlsx_extraction(tmp_path: Path):
    # PDF
    pdf_path = tmp_path / "sample.pdf"
    pdf_doc = fitz.open()
    page = pdf_doc.new_page()
    page.insert_text((72, 72), "Quarterly Revenue Report\nRevenue increased by 28% in Q4 2025.")
    pdf_doc.save(pdf_path)
    pdf_doc.close()

    pdf_res = extract_document(pdf_path, "pdf")
    assert pdf_res.page_count == 1
    assert any("28%" in b.text and b.page_number == 1 for b in pdf_res.blocks)

    # DOCX
    docx_path = tmp_path / "sample.docx"
    d = DocxDocument()
    d.add_heading("System Design", level=1)
    d.add_paragraph("FastAPI handles API validation and auth.")
    tbl = d.add_table(rows=2, cols=2)
    tbl.cell(0, 0).text = "Component"
    tbl.cell(0, 1).text = "Technology"
    tbl.cell(1, 0).text = "Database"
    tbl.cell(1, 1).text = "PostgreSQL"
    d.save(docx_path)

    docx_res = extract_document(docx_path, "docx")
    assert any(b.block_type == "table" and "PostgreSQL" in b.text for b in docx_res.blocks)
    assert any(b.section_path == "System Design" for b in docx_res.blocks)

    # PPTX
    pptx_path = tmp_path / "deck.pptx"
    prs = Presentation()
    slide = prs.slides.add_slide(prs.slide_layouts[1])
    slide.shapes.title.text = "RAG Pipeline"
    slide.placeholders[1].text = "Reranking improves precision at K."
    slide.notes_slide.notes_text_frame.text = "Mention RRF k=60."
    prs.save(pptx_path)

    pptx_res = extract_document(pptx_path, "pptx")
    assert pptx_res.page_count == 1
    assert any(b.slide_number == 1 and "Reranking" in b.text for b in pptx_res.blocks)
    assert any(b.block_type == "notes" and "RRF k=60" in b.text for b in pptx_res.blocks)

    # XLSX
    xlsx_path = tmp_path / "metrics.xlsx"
    df = pd.DataFrame([{"Metric": "Recall@5", "Score": 0.92}, {"Metric": "MRR", "Score": 0.87}])
    df.to_excel(xlsx_path, index=False, sheet_name="Eval")

    xlsx_res = extract_document(xlsx_path, "xlsx")
    assert any("Recall@5" in b.text and b.heading == "Eval" for b in xlsx_res.blocks)
