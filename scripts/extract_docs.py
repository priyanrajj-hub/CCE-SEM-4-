"""
Extracts structured Sem IV academic calendar data and RAG chunks from /docs PDFs and markdown.
Run: python scripts/extract_docs.py
"""
import json
import os
import re
from pathlib import Path
from pypdf import PdfReader

ROOT = Path(__file__).resolve().parent.parent
DOCS_DIR = ROOT / "docs"
DATA_DIR = ROOT / "src" / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)


def extract_calendar() -> list[dict]:
    pdf_path = DOCS_DIR / "Academic Calendar - AY2026-27.pdf"
    reader = PdfReader(str(pdf_path))
    text = "\n".join(page.extract_text() or "" for page in reader.pages)

    month_map = {
        "Nov": ("2026", "11"),
        "Dec": ("2026", "12"),
        "Jan": ("2027", "01"),
        "Feb": ("2027", "02"),
        "Mar": ("2027", "03"),
        "Apr": ("2027", "04"),
    }

    rows = []
    capture = False
    for raw_line in text.splitlines():
        line = raw_line.strip()
        m = re.match(
            r"^(\d{2})-(Nov|Dec|Jan|Feb|Mar|Apr)\s+(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s+([HW])\s*(.*)$",
            line,
        )
        if not m:
            continue
        dd, mon, day, hw, rest = m.groups()
        if dd == "18" and mon == "Nov" and "CD01" in rest:
            capture = True
        if not capture:
            continue

        yr, mm = month_map[mon]
        iso = f"{yr}-{mm}-{dd}"
        cd_m = re.search(r"\b(CD\d{2})\b", rest)
        cd = cd_m.group(1) if cd_m else None
        follows = "Fri" if "Friday TT" in rest else None

        if hw == "H":
            day_type = "holiday"
        elif cd and "Practical Exam" in rest:
            day_type = "practical_exam"
        elif cd and "Midterm Exam" in rest:
            day_type = "midterm_exam"
        elif cd:
            day_type = "instructional"
        elif "End Semester Exam" in rest or (iso >= "2027-04-02" and hw == "W"):
            day_type = "endsem_exam"
        else:
            day_type = "non_instructional"

        clean_note = re.sub(r"^H\s+", "", rest.strip())
        rows.append(
            {
                "date": iso,
                "weekday": day,
                "hw": hw,
                "cdCode": cd,
                "dayType": day_type,
                "followsWeekday": follows,
                "note": clean_note,
            }
        )
        if iso == "2027-04-23":
            break

    cd_count = sum(1 for r in rows if r["cdCode"] is not None)
    assert cd_count == 90, f"Expected 90 CD days, got {cd_count}"
    return rows


def chunk_text_words(text: str, target_words: int = 480, overlap_words: int = 80) -> list[str]:
    """Approximate ~500 tokens with ~80 token overlap using word windows."""
    words = text.split()
    if not words:
        return []
    if len(words) <= target_words:
        return [" ".join(words)]
    chunks = []
    step = max(1, target_words - overlap_words)
    for start in range(0, len(words), step):
        piece = words[start : start + target_words]
        if piece:
            chunks.append(" ".join(piece))
        if start + target_words >= len(words):
            break
    return chunks


def extract_rag_chunks() -> list[dict]:
    chunks = []
    chunk_idx = 0

    pdf_configs = [
        ("Academic Calendar - AY2026-27.pdf", "AY2026-27_V1.0", "Sem IV"),
        ("II CCE CLASS Time Table - 2026-27 (EVEN).pdf", "2026-27-EVEN", "Sem IV"),
        ("BTech-Computer-and-Communication-Engineering.pdf", "2023-Curriculum", "Sem IV"),
    ]

    for filename, version, semester in pdf_configs:
        path = DOCS_DIR / filename
        reader = PdfReader(str(path))
        active_course_label = ""
        for page_num, page in enumerate(reader.pages, start=1):
            raw = (page.extract_text() or "").strip()
            if not raw:
                continue
            normalized = re.sub(r"[ \t]+", " ", raw)
            normalized = re.sub(r"\n{2,}", "\n", normalized)

            # For the full 251-page curriculum PDF, keep general pages (1-8) and Sem IV pages (38-58)
            # plus any page mentioning attendance/CCE Sem IV courses so index stays focused & accurate
            if filename == "BTech-Computer-and-Communication-Engineering.pdf":
                low = normalized.lower()
                is_sem4 = (
                    page_num <= 8
                    or 38 <= page_num <= 58
                    or any(
                        kw in low
                        for kw in [
                            "23cce211",
                            "23cce212",
                            "23cce213",
                            "23cce214",
                            "23cce215",
                            "23cce284",
                            "23cce285",
                            "23cce286",
                            "23lse211",
                            "22adm211",
                            "23law300",
                            "attendance",
                            "semester iv",
                        ]
                    )
                )
                if not is_sem4:
                    continue

            first_line = normalized.splitlines()[0][:80] if normalized.splitlines() else filename
            course_match = re.search(
                r"\b(23CCE\d{3}|23LSE\d{3}|22ADM\d{3}|23LAW\d{3})\s+([A-Za-z0-9 &,\-()]+)",
                normalized,
            )
            section_prefix = f"{active_course_label} — " if active_course_label else ""
            if course_match and 38 <= page_num <= 58:
                active_course_label = f"{course_match.group(1)} {course_match.group(2).strip()[:50]}"

            for part_idx, content in enumerate(chunk_text_words(normalized)):
                chunk_idx += 1
                base_section = f"{section_prefix}{first_line}".strip(" —")
                chunks.append(
                    {
                        "id": f"chunk-{chunk_idx:04d}",
                        "file": filename,
                        "page": page_num,
                        "version": version,
                        "semester": semester,
                        "section": f"{base_section} (part {part_idx + 1})" if part_idx > 0 else base_section,
                        "content": content,
                    }
                )

    reg_path = DOCS_DIR / "BTech-Regulations-2023-R12-Reference.md"
    if reg_path.exists():
        reg_text = reg_path.read_text(encoding="utf-8")
        sections = re.split(r"(?=^###?\s+)", reg_text, flags=re.MULTILINE)
        merged_sections: list[str] = []
        pending_header = ""
        for sec in sections:
            sec = sec.strip()
            if not sec:
                continue
            if len(sec) < 160 and sec.startswith("#"):
                pending_header = (pending_header + "\n\n" + sec).strip()
                continue
            full_sec = (pending_header + "\n\n" + sec).strip() if pending_header else sec
            pending_header = ""
            merged_sections.append(full_sec)
        if pending_header:
            merged_sections.append(pending_header)

        for sec in merged_sections:
            first_line = sec.splitlines()[0].lstrip("# ").strip()
            for part_idx, content in enumerate(chunk_text_words(sec)):
                chunk_idx += 1
                chunks.append(
                    {
                        "id": f"chunk-{chunk_idx:04d}",
                        "file": "BTech-Regulations-2023-R12-Reference.md",
                        "page": 1,
                        "version": "2023-Regulations",
                        "semester": "Sem IV",
                        "section": first_line,
                        "content": content,
                    }
                )

    return chunks


if __name__ == "__main__":
    calendar_rows = extract_calendar()
    cal_out = DATA_DIR / "calendar-ay2026-27.json"
    cal_out.write_text(json.dumps(calendar_rows, indent=2), encoding="utf-8")
    print(f"Wrote {len(calendar_rows)} calendar rows to {cal_out}")

    rag_chunks = extract_rag_chunks()
    rag_out = DATA_DIR / "rag-chunks.json"
    rag_out.write_text(json.dumps(rag_chunks, indent=2), encoding="utf-8")
    print(f"Wrote {len(rag_chunks)} RAG chunks to {rag_out}")
