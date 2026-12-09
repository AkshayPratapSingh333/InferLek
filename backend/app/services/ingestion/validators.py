from pathlib import Path

from fastapi import HTTPException, status

ALLOWED_EXTENSIONS: dict[str, tuple[str, set[str]]] = {
    ".pdf": ("pdf", {"application/pdf", "application/x-pdf", "application/octet-stream"}),
    ".docx": (
        "docx",
        {
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            "application/octet-stream",
            "application/zip",
        },
    ),
    ".pptx": (
        "pptx",
        {
            "application/vnd.openxmlformats-officedocument.presentationml.presentation",
            "application/octet-stream",
            "application/zip",
        },
    ),
    ".txt": ("txt", {"text/plain", "application/octet-stream"}),
    ".md": ("markdown", {"text/markdown", "text/plain", "text/x-markdown", "application/octet-stream"}),
    ".markdown": ("markdown", {"text/markdown", "text/plain", "text/x-markdown", "application/octet-stream"}),
    ".csv": ("csv", {"text/csv", "application/csv", "text/plain", "application/vnd.ms-excel", "application/octet-stream"}),
    ".xlsx": (
        "xlsx",
        {
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "application/octet-stream",
            "application/zip",
        },
    ),
    ".png": ("image", {"image/png", "application/octet-stream"}),
    ".jpg": ("image", {"image/jpeg", "application/octet-stream"}),
    ".jpeg": ("image", {"image/jpeg", "application/octet-stream"}),
    ".webp": ("image", {"image/webp", "application/octet-stream"}),
    ".tif": ("image", {"image/tiff", "application/octet-stream"}),
    ".tiff": ("image", {"image/tiff", "application/octet-stream"}),
}


def validate_upload_file(
    filename: str,
    content_type: str | None,
    raw_bytes: bytes,
    max_file_bytes: int,
) -> tuple[str, str]:
    """Validate file extension, MIME type, size, and magic bytes.

    Returns (canonical_file_type, normalized_mime_type).
    """
    if not filename:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Filename is required.")

    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        supported = ", ".join(sorted(ALLOWED_EXTENSIONS.keys()))
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported file extension '{ext}'. Supported: {supported}",
        )

    file_type, allowed_mimes = ALLOWED_EXTENSIONS[ext]
    normalized_mime = (content_type or "application/octet-stream").split(";")[0].strip().lower()
    if normalized_mime not in allowed_mimes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"MIME type '{normalized_mime}' is not valid for '{ext}' files.",
        )

    if len(raw_bytes) == 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")

    if len(raw_bytes) > max_file_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds maximum allowed size of {max_file_bytes} bytes.",
        )

    _validate_magic_bytes(ext, raw_bytes)
    return file_type, normalized_mime


def _validate_magic_bytes(ext: str, raw_bytes: bytes) -> None:
    if ext == ".pdf" and not raw_bytes.startswith(b"%PDF"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid PDF file header.")
    if ext in {".docx", ".pptx", ".xlsx"} and not raw_bytes.startswith(b"PK"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Invalid {ext} archive header.")
    if ext == ".png" and not raw_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid PNG image header.")
    if ext in {".jpg", ".jpeg"} and not raw_bytes.startswith(b"\xff\xd8\xff"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid JPEG image header.")
    if ext == ".webp" and not (raw_bytes[:4] == b"RIFF" and raw_bytes[8:12] == b"WEBP"):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid WEBP image header.")
