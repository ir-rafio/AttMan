import argparse
from datetime import date, datetime

from reportlab.graphics import renderPDF
from reportlab.graphics.barcode.qr import QrCodeWidget
from reportlab.graphics.shapes import Drawing
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas

from client import (
    ROOT, TOKEN_LENGTH, TYPES, call_admin, claim_prefix, output_path, random_string, run)

MAX_TOKENS = 500

COLUMNS, ROWS = 4, 5
MARGIN = 8 * mm
PADDING = 3 * mm
CELL_WIDTH = (A4[0] - 2 * MARGIN) / COLUMNS
CELL_HEIGHT = (A4[1] - 2 * MARGIN) / ROWS
QR_SIZE = 24 * mm
QR_GAP = 2.5 * mm
FONTS = ("DejaVuSans", "DejaVuSans-Bold", "DejaVuSansMono")


def fit(text, font, size, width):
    if pdfmetrics.stringWidth(text, font, size) <= width:
        return text
    while text and pdfmetrics.stringWidth(text + "…", font, size) > width:
        text = text[:-1]
    return text.rstrip() + "…"


def wrap(text, font, size, width, max_lines):
    lines = []
    words = text.split()
    while words and len(lines) < max_lines - 1:
        count = 1
        while count < len(words) and pdfmetrics.stringWidth(
                " ".join(words[:count + 1]), font, size) <= width:
            count += 1
        lines.append(fit(" ".join(words[:count]), font, size, width))
        words = words[count:]
    if words:
        lines.append(fit(" ".join(words), font, size, width))
    return lines


def draw_qr(canvas, link, x, y):
    widget = QrCodeWidget(link, barLevel="M", barBorder=0)
    widget.barWidth = widget.barHeight = QR_SIZE
    drawing = Drawing(QR_SIZE, QR_SIZE)
    drawing.add(widget)
    renderPDF.draw(drawing, canvas, x, y)


def draw_slip(canvas, x, y, info, kind, prefix, token):
    canvas.setLineWidth(0.3)
    canvas.setDash(2, 2)
    canvas.rect(x, y, CELL_WIDTH, CELL_HEIGHT)
    draw_qr(canvas, prefix + token, x + (CELL_WIDTH - QR_SIZE) / 2, y + PADDING)

    left = x + PADDING
    width = CELL_WIDTH - 2 * PADDING
    course, cls = info["course"], info["class"]
    day = date.fromisoformat(cls["date"]).strftime("%d %b %Y")
    name_lines = wrap(course["name"], "DejaVuSans-Bold", 7.5, width, 2)
    per_line = int(width / pdfmetrics.stringWidth("0", "DejaVuSansMono", 6))
    link_lines = [prefix[i:i + per_line] for i in range(0, len(prefix), per_line)]

    lines = [(text, "DejaVuSans-Bold", 7.5, 8.5) for text in name_lines]
    lines.append((fit(cls["name"], "DejaVuSans", 7.5, width), "DejaVuSans", 7.5, 8.5))
    lines.append((day, "DejaVuSans", 7.5, 12))
    lines += [(text, "DejaVuSansMono", 6, 9.5 if i == 0 else 7)
              for i, text in enumerate(link_lines)]
    lines.append((token, "DejaVuSansMono", 8, 9.5))

    bottom = y + PADDING + QR_SIZE + QR_GAP
    space = y + CELL_HEIGHT - PADDING - bottom
    baseline = bottom + (space + sum(line[3] for line in lines)) / 2 + 1
    for text, font, size, height in lines:
        baseline -= height
        canvas.setFont(font, size)
        canvas.drawString(left, baseline, text)
        if text is day:
            draw_kind(canvas, left + width, baseline, kind)


def draw_kind(canvas, right, baseline, kind):
    font, size = "DejaVuSans-Bold", 8
    canvas.setFont(font, size)
    if kind == "OK":
        canvas.drawRightString(right, baseline, kind)
        return
    text_width = pdfmetrics.stringWidth(kind, font, size)
    canvas.rect(right - text_width - 5, baseline - 2, text_width + 5, 9.5, stroke=0, fill=1)
    canvas.setFillGray(1)
    canvas.drawRightString(right - 2.5, baseline, kind)
    canvas.setFillGray(0)


def write_pdf(path, info, kind, prefix, tokens):
    canvas = Canvas(str(path), pagesize=A4)
    canvas.setTitle(f"{info['class']['id']} {kind} slips")
    for index, token in enumerate(tokens):
        position = index % (COLUMNS * ROWS)
        if index and position == 0:
            canvas.showPage()
        row, column = divmod(position, COLUMNS)
        x = MARGIN + column * CELL_WIDTH
        y = A4[1] - MARGIN - (row + 1) * CELL_HEIGHT
        draw_slip(canvas, x, y, info, kind, prefix, token)
    canvas.save()


def main():
    parser = argparse.ArgumentParser(description="Create attendance tokens and a PDF of slips.")
    parser.add_argument("classId")
    parser.add_argument("type", type=str.upper, choices=TYPES)
    parser.add_argument("count", type=int, help=f"number of tokens, 1 to {MAX_TOKENS}")
    parser.add_argument("--expires", default="", metavar="TIME",
                        help='"2026-01-31" or "2026-01-31 17:00" (default: 48 hours after the class day ends)')
    args = parser.parse_args()
    if not 1 <= args.count <= MAX_TOKENS:
        parser.error(f"count must be 1 to {MAX_TOKENS}")

    prefix = claim_prefix()
    for font in FONTS:
        pdfmetrics.registerFont(TTFont(font, ROOT / "scripts" / "fonts" / f"{font}.ttf"))
    path = output_path(
        f"slips-{args.classId}-{args.type}-{datetime.now():%Y%m%d-%H%M%S}.pdf")

    info = call_admin("getClass", classId=args.classId)
    tokens = [random_string(TOKEN_LENGTH) for _ in range(args.count)]
    result = call_admin("addTokens", classId=args.classId, type=args.type,
                        expiresAt=args.expires, tokens=tokens)
    write_pdf(path, info, args.type, prefix, tokens)
    print(f"Created {args.count} {args.type} slips for {args.classId}: {path}")
    print(f"They expire at {result['expiresAt']}.")
    if result["expiresAt"][:10] < info["class"]["date"]:
        print(f"Warning: that is before the class day, {info['class']['date']}.")


if __name__ == "__main__":
    run(main)
