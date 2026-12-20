#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Mind Office & Document CLI
Supports creating, reading, editing, and opening:
- Word (.docx) via python-docx
- Excel (.xlsx / .csv) via openpyxl
- PowerPoint (.pptx) via python-pptx
- PDF (.pdf) via PyMuPDF (fitz) / pypdf
- Plain text / Markdown / JSON / CSV files
"""
import argparse
import csv
import json
import os
import subprocess
import sys
from pathlib import Path

# Ensure UTF-8 stdout/stderr on Windows
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8", errors="replace")


def read_text_arg(text: str | None, text_file: str | None) -> str:
    if text_file:
        return Path(text_file).read_text(encoding="utf-8-sig")
    if text is not None:
        return text.replace("\\r\\n", "\n").replace("\\n", "\n")
    return ""


def cmd_status(args):
    mods = {}
    for m in ["docx", "openpyxl", "pptx", "fitz", "pypdf", "pandas"]:
        try:
            __import__(m)
            mods[m] = True
        except Exception:
            mods[m] = False
    info = {
        "python": sys.version.split()[0],
        "engines": mods,
    }
    if args.json:
        print(json.dumps(info, ensure_ascii=False, indent=2))
    else:
        ok_list = [k for k, v in mods.items() if v]
        print(f"Python: {info['python']}")
        print(f"已就绪引擎: {', '.join(ok_list)}")


# ---------------- Word (.docx) ----------------
def _append_markdown_to_doc(doc, content: str):
    lines = content.splitlines()
    i = 0
    while i < len(lines):
        line = lines[i].rstrip()
        stripped = line.strip()
        if not stripped:
            i += 1
            continue
        if stripped.startswith("### "):
            doc.add_heading(stripped[4:].strip(), level=3)
        elif stripped.startswith("## "):
            doc.add_heading(stripped[3:].strip(), level=2)
        elif stripped.startswith("# "):
            doc.add_heading(stripped[2:].strip(), level=1)
        elif stripped.startswith(("- ", "* ")):
            doc.add_paragraph(stripped[2:].strip(), style="List Bullet")
        elif stripped.startswith("|") and stripped.endswith("|"):
            # Markdown table block
            table_lines = []
            while i < len(lines) and lines[i].strip().startswith("|") and lines[i].strip().endswith("|"):
                row_cells = [c.strip() for c in lines[i].strip().strip("|").split("|")]
                if not all(set(c) <= set("-: ") for c in row_cells):
                    table_lines.append(row_cells)
                i += 1
            if table_lines:
                cols = max(len(r) for r in table_lines)
                tbl = doc.add_table(rows=len(table_lines), cols=cols)
                tbl.style = "Table Grid"
                for ri, r in enumerate(table_lines):
                    for ci, val in enumerate(r):
                        tbl.cell(ri, ci).text = val
            continue
        else:
            doc.add_paragraph(stripped)
        i += 1


def cmd_word_read(args):
    import docx

    p = Path(args.path)
    doc = docx.Document(str(p))
    paragraphs = [para.text for para in doc.paragraphs if para.text.strip()]
    tables = []
    for tbl in doc.tables:
        rows = [[cell.text.strip() for cell in row.cells] for row in tbl.rows]
        tables.append(rows)
    if args.json:
        print(json.dumps({"path": str(p), "paragraphs": paragraphs, "tables": tables}, ensure_ascii=False, indent=2))
    else:
        print(f"# {p.name}\n")
        for para in paragraphs:
            print(para)
        for ti, rows in enumerate(tables, 1):
            print(f"\n[表格 {ti}]")
            for r in rows:
                print(" | ".join(r))


def cmd_word_create(args):
    import docx

    p = Path(args.path)
    p.parent.mkdir(parents=True, exist_ok=True)
    doc = docx.Document()
    if args.title:
        doc.add_heading(args.title, level=0)
    content = read_text_arg(args.content, args.content_file)
    if content:
        _append_markdown_to_doc(doc, content)
    doc.save(str(p))
    print(f"已创建 Word 文档：{p.resolve()}")


def cmd_word_append(args):
    import docx

    p = Path(args.path)
    doc = docx.Document(str(p)) if p.exists() else docx.Document()
    content = read_text_arg(args.content, args.content_file)
    if content:
        _append_markdown_to_doc(doc, content)
    p.parent.mkdir(parents=True, exist_ok=True)
    doc.save(str(p))
    print(f"已追加内容到 Word 文档：{p.resolve()}")


def cmd_word_replace(args):
    import docx

    p = Path(args.path)
    doc = docx.Document(str(p))
    count = 0
    for para in doc.paragraphs:
        if args.find in para.text:
            para.text = para.text.replace(args.find, args.replace)
            count += 1
    for tbl in doc.tables:
        for row in tbl.rows:
            for cell in row.cells:
                if args.find in cell.text:
                    cell.text = cell.text.replace(args.find, args.replace)
                    count += 1
    doc.save(str(p))
    print(f"已在 {p.name} 中完成 {count} 处替换。")


# ---------------- Excel (.xlsx) ----------------
def cmd_excel_read(args):
    import openpyxl

    p = Path(args.path)
    wb = openpyxl.load_workbook(str(p), data_only=True)
    sheet_names = wb.sheetnames
    target = args.sheet if args.sheet and args.sheet in sheet_names else sheet_names[0]
    ws = wb[target]
    rows = []
    for ri, row in enumerate(ws.iter_rows(values_only=True)):
        if ri >= args.limit:
            break
        rows.append(["" if v is None else str(v) for v in row])
    if args.json:
        print(json.dumps({"path": str(p), "sheets": sheet_names, "sheet": target, "rows": rows}, ensure_ascii=False, indent=2))
    else:
        print(f"# {p.name} (工作表: {', '.join(sheet_names)} | 当前: {target}, 共返回 {len(rows)} 行)\n")
        for r in rows:
            print(" | ".join(r))


def cmd_excel_create(args):
    import openpyxl
    from openpyxl.styles import Font, PatternFill

    p = Path(args.path)
    p.parent.mkdir(parents=True, exist_ok=True)
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = args.sheet or "Sheet1"

    rows = []
    if args.data_file:
        src = Path(args.data_file)
        if src.suffix.lower() == ".csv":
            with src.open("r", encoding="utf-8-sig", newline="") as f:
                rows = list(csv.reader(f))
        else:
            data = json.loads(src.read_text(encoding="utf-8-sig"))
            if isinstance(data, list) and data and isinstance(data[0], dict):
                headers = list(data[0].keys())
                rows = [headers] + [[row.get(h, "") for h in headers] for row in data]
            elif isinstance(data, list):
                rows = data
    elif args.data:
        data = json.loads(args.data)
        if isinstance(data, list) and data and isinstance(data[0], dict):
            headers = list(data[0].keys())
            rows = [headers] + [[row.get(h, "") for h in headers] for row in data]
        elif isinstance(data, list):
            rows = data

    header_fill = PatternFill(start_color="4F46E5", end_color="4F46E5", fill_type="solid")
    header_font = Font(bold=True, color="FFFFFF")

    for ri, r in enumerate(rows, 1):
        ws.append(r)
        if ri == 1:
            for ci in range(1, len(r) + 1):
                cell = ws.cell(row=1, column=ci)
                cell.fill = header_fill
                cell.font = header_font

    for col in ws.columns:
        max_len = max((len(str(c.value or "")) for c in col), default=8)
        ws.column_dimensions[col[0].column_letter].width = min(max(max_len + 4, 12), 48)

    wb.save(str(p))
    print(f"已创建 Excel 表格：{p.resolve()}（共 {len(rows)} 行）")


def cmd_excel_append(args):
    import openpyxl

    p = Path(args.path)
    wb = openpyxl.load_workbook(str(p)) if p.exists() else openpyxl.Workbook()
    ws = wb[args.sheet] if args.sheet and args.sheet in wb.sheetnames else wb.active
    row = json.loads(args.row)
    ws.append(row)
    wb.save(str(p))
    print(f"已向 {p.name} [{ws.title}] 追加 1 行数据。")


def cmd_excel_set_cell(args):
    import openpyxl

    p = Path(args.path)
    wb = openpyxl.load_workbook(str(p))
    ws = wb[args.sheet] if args.sheet and args.sheet in wb.sheetnames else wb.active
    ws[args.cell] = args.value
    wb.save(str(p))
    print(f"已更新 {p.name} [{ws.title}] {args.cell} = {args.value}")


# ---------------- PowerPoint (.pptx) ----------------
def cmd_ppt_read(args):
    from pptx import Presentation

    p = Path(args.path)
    prs = Presentation(str(p))
    slides = []
    for idx, slide in enumerate(prs.slides, 1):
        texts = []
        for shape in slide.shapes:
            if shape.has_text_frame:
                t = shape.text_frame.text.strip()
                if t:
                    texts.append(t)
        slides.append({"slide": idx, "texts": texts})
    if args.json:
        print(json.dumps({"path": str(p), "slideCount": len(slides), "slides": slides}, ensure_ascii=False, indent=2))
    else:
        print(f"# {p.name}（共 {len(slides)} 页）\n")
        for s in slides:
            print(f"--- Slide {s['slide']} ---")
            for t in s["texts"]:
                print(t)


def cmd_ppt_create(args):
    from pptx import Presentation
    from pptx.util import Inches

    p = Path(args.path)
    p.parent.mkdir(parents=True, exist_ok=True)
    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)

    slides_data = []
    if args.slides_file:
        raw = Path(args.slides_file).read_text(encoding="utf-8-sig")
        if args.slides_file.lower().endswith(".json"):
            slides_data = json.loads(raw)
        else:
            # Markdown separated by ---
            for block in raw.split("\n---"):
                lines = [l.strip() for l in block.strip().splitlines() if l.strip()]
                if not lines:
                    continue
                title = lines[0].lstrip("#").strip()
                bullets = [l.lstrip("-* ").strip() for l in lines[1:]]
                slides_data.append({"title": title, "bullets": bullets})
    elif args.slides:
        slides_data = json.loads(args.slides)

    for idx, s in enumerate(slides_data):
        title = s.get("title", "")
        subtitle = s.get("subtitle", "")
        bullets = s.get("bullets", [])
        if idx == 0 and (subtitle or not bullets):
            slide = prs.slides.add_slide(prs.slide_layouts[0])
            slide.shapes.title.text = title
            if len(slide.placeholders) > 1 and subtitle:
                slide.placeholders[1].text = subtitle
        else:
            slide = prs.slides.add_slide(prs.slide_layouts[1])
            slide.shapes.title.text = title
            tf = slide.placeholders[1].text_frame
            tf.clear()
            for bi, b in enumerate(bullets):
                para = tf.paragraphs[0] if bi == 0 else tf.add_paragraph()
                para.text = str(b)
                para.level = 0

    prs.save(str(p))
    print(f"已创建 PowerPoint 演示文稿：{p.resolve()}（共 {len(slides_data)} 页）")


# ---------------- PDF (.pdf) ----------------
def cmd_pdf_read(args):
    import fitz

    p = Path(args.path)
    doc = fitz.open(str(p))
    total = len(doc)
    start_p, end_p = 1, min(total, args.max_pages)
    if args.pages and "-" in args.pages:
        parts = args.pages.split("-", 1)
        start_p = max(1, int(parts[0]))
        end_p = min(total, int(parts[1]))
    elif args.pages:
        start_p = end_p = max(1, min(total, int(args.pages)))

    pages_out = []
    for pno in range(start_p, end_p + 1):
        text = doc[pno - 1].get_text("text").strip()
        pages_out.append({"page": pno, "text": text})
    meta = doc.metadata or {}
    doc.close()

    if args.json:
        print(json.dumps({"path": str(p), "totalPages": total, "metadata": meta, "pages": pages_out}, ensure_ascii=False, indent=2))
    else:
        print(f"# {p.name}（共 {total} 页，当前提取第 {start_p}-{end_p} 页）")
        if meta.get("title"):
            print(f"标题: {meta['title']}")
        for item in pages_out:
            print(f"\n--- Page {item['page']} ---\n{item['text'][:4000]}")


# ---------------- Text / Markdown / Generic ----------------
def cmd_text_read(args):
    p = Path(args.path)
    text = p.read_text(encoding="utf-8-sig", errors="replace")
    print(text[: args.max_chars])


def cmd_text_write(args):
    p = Path(args.path)
    p.parent.mkdir(parents=True, exist_ok=True)
    content = read_text_arg(args.content, args.content_file)
    p.write_text(content, encoding="utf-8")
    print(f"已写入文件：{p.resolve()}（{len(content)} 字符）")


def cmd_text_append(args):
    p = Path(args.path)
    p.parent.mkdir(parents=True, exist_ok=True)
    content = read_text_arg(args.content, args.content_file)
    with p.open("a", encoding="utf-8") as f:
        f.write(content)
    print(f"已追加内容到文件：{p.resolve()}")


def cmd_open(args):
    p = Path(args.path).resolve()
    if not p.exists():
        print(f"文件不存在：{p}", file=sys.stderr)
        sys.exit(1)
    if sys.platform == "win32":
        os.startfile(str(p))
    else:
        subprocess.Popen(["open", str(p)])
    print(f"已用系统默认程序打开：{p}")


def main():
    parser = argparse.ArgumentParser(prog="office-cli", description="Mind Office 与全格式文档 CLI")
    parser.add_argument("--json", action="store_true", help="JSON 格式输出")
    sub = parser.add_subparsers(dest="command")

    sub.add_parser("status", help="查看 Office 与文档处理引擎状态")

    p_wr = sub.add_parser("word-read", help="读取 Word (.docx) 正文与表格")
    p_wr.add_argument("path")

    p_wc = sub.add_parser("word-create", help="创建 Word (.docx)，支持 Markdown 标题/列表/表格")
    p_wc.add_argument("path")
    p_wc.add_argument("--title", default="")
    p_wc.add_argument("--content", default=None)
    p_wc.add_argument("--content-file", default=None)

    p_wa = sub.add_parser("word-append", help="向 Word (.docx) 追加内容")
    p_wa.add_argument("path")
    p_wa.add_argument("--content", default=None)
    p_wa.add_argument("--content-file", default=None)

    p_wrep = sub.add_parser("word-replace", help="在 Word (.docx) 中查找替换文本")
    p_wrep.add_argument("path")
    p_wrep.add_argument("--find", required=True)
    p_wrep.add_argument("--replace", required=True)

    p_er = sub.add_parser("excel-read", help="读取 Excel (.xlsx) 表格内容")
    p_er.add_argument("path")
    p_er.add_argument("--sheet", default="")
    p_er.add_argument("--limit", type=int, default=100)

    p_ec = sub.add_parser("excel-create", help="创建 Excel (.xlsx)，支持 JSON 或 CSV 数据源")
    p_ec.add_argument("path")
    p_ec.add_argument("--sheet", default="Sheet1")
    p_ec.add_argument("--data", default=None, help="JSON 二维数组或对象数组")
    p_ec.add_argument("--data-file", default=None, help="JSON 或 CSV 文件路径")

    p_ea = sub.add_parser("excel-append", help="向 Excel (.xlsx) 追加一行 JSON 数组")
    p_ea.add_argument("path")
    p_ea.add_argument("--sheet", default="")
    p_ea.add_argument("--row", required=True)

    p_es = sub.add_parser("excel-set-cell", help="修改 Excel 指定单元格")
    p_es.add_argument("path")
    p_es.add_argument("--sheet", default="")
    p_es.add_argument("--cell", required=True)
    p_es.add_argument("--value", required=True)

    p_pr = sub.add_parser("ppt-read", help="读取 PowerPoint (.pptx) 每页内容")
    p_pr.add_argument("path")

    p_pc = sub.add_parser("ppt-create", help="创建 PowerPoint (.pptx)，支持 JSON 或 Markdown 幻灯片文件")
    p_pc.add_argument("path")
    p_pc.add_argument("--slides", default=None, help='JSON 数组: [{"title":"...","bullets":["..."]}]')
    p_pc.add_argument("--slides-file", default=None, help="JSON 或以 --- 分页的 Markdown 文件")

    p_pdf = sub.add_parser("pdf-read", help="高速提取 PDF 论文/文档全文与元数据")
    p_pdf.add_argument("path")
    p_pdf.add_argument("--pages", default="", help="页码或范围，如 1-8")
    p_pdf.add_argument("--max-pages", type=int, default=15)

    p_tr = sub.add_parser("text-read", help="读取 TXT / Markdown / JSON / CSV 文件")
    p_tr.add_argument("path")
    p_tr.add_argument("--max-chars", type=int, default=20000)

    p_tw = sub.add_parser("text-write", help="新建或覆盖写入 TXT / Markdown / JSON / CSV 文件")
    p_tw.add_argument("path")
    p_tw.add_argument("--content", default=None)
    p_tw.add_argument("--content-file", default=None)

    p_ta = sub.add_parser("text-append", help="追加写入 TXT / Markdown 文件")
    p_ta.add_argument("path")
    p_ta.add_argument("--content", default=None)
    p_ta.add_argument("--content-file", default=None)

    p_op = sub.add_parser("open", help="用本机 Word / Excel / PowerPoint 等默认程序打开文件")
    p_op.add_argument("path")

    args = parser.parse_args()
    handlers = {
        "status": cmd_status,
        "word-read": cmd_word_read,
        "word-create": cmd_word_create,
        "word-append": cmd_word_append,
        "word-replace": cmd_word_replace,
        "excel-read": cmd_excel_read,
        "excel-create": cmd_excel_create,
        "excel-append": cmd_excel_append,
        "excel-set-cell": cmd_excel_set_cell,
        "ppt-read": cmd_ppt_read,
        "ppt-create": cmd_ppt_create,
        "pdf-read": cmd_pdf_read,
        "text-read": cmd_text_read,
        "text-write": cmd_text_write,
        "text-append": cmd_text_append,
        "open": cmd_open,
    }
    fn = handlers.get(args.command)
    if not fn:
        parser.print_help()
        return
    fn(args)


if __name__ == "__main__":
    try:
        main()
    except Exception as e:
        print(f"Office CLI 执行失败：{e}", file=sys.stderr)
        sys.exit(1)
