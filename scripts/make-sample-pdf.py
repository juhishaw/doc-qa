"""Writes a small multi-page text PDF for testing, with no dependencies. Usage: make-sample-pdf.py out.pdf"""
import sys

PAGES = [
    ["Northwind Travel Policy 2026", "",
     "1. Flights. Employees may book economy class for flights under 6 hours.",
     "Flights longer than 6 hours may be booked in premium economy.",
     "Business class requires written approval from a vice president.",
     "", "2. Hotels. The nightly hotel limit is 180 EUR in most cities.",
     "In London, Paris and New York the limit is 260 EUR per night."],
    ["3. Meals. The daily meal allowance is 55 EUR per travel day.",
     "Alcohol is not reimbursed, except at client dinners approved in advance.",
     "", "4. Expenses. Submit receipts within 30 days of returning from a trip.",
     "Claims submitted after 60 days are not reimbursed.",
     "Use the Concur app to photograph and upload receipts."],
    [],  # a blank page, like a scanned page with no text layer
    ["5. Contacts. Questions about this policy go to travel@northwind.example.",
     "The travel desk is open Monday to Friday, 9:00 to 17:00 CET."],
]

def esc(s): return s.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")

objs = []
def add(body): objs.append(body); return len(objs)

font = add(b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>")
pages_id = len(objs) + 2 * len(PAGES) + 1
page_ids = []
for lines in PAGES:
    ops = ["BT", "/F1 12 Tf", "16 TL", "72 760 Td"] + [f"({esc(l)}) Tj T*" for l in lines] + ["ET"]
    stream = "\n".join(ops).encode()
    c = add(b"<< /Length %d >>\nstream\n" % len(stream) + stream + b"\nendstream")
    page_ids.append(add(f"<< /Type /Page /Parent {pages_id} 0 R /MediaBox [0 0 612 792] "
                        f"/Resources << /Font << /F1 {font} 0 R >> >> /Contents {c} 0 R >>".encode()))
kids = " ".join(f"{p} 0 R" for p in page_ids)
assert add(f"<< /Type /Pages /Kids [{kids}] /Count {len(page_ids)} >>".encode()) == pages_id
catalog = add(f"<< /Type /Catalog /Pages {pages_id} 0 R >>".encode())

out = bytearray(b"%PDF-1.4\n")
offsets = []
for i, body in enumerate(objs, 1):
    offsets.append(len(out))
    out += f"{i} 0 obj\n".encode() + body + b"\nendobj\n"
xref = len(out)
out += f"xref\n0 {len(objs)+1}\n0000000000 65535 f \n".encode()
out += b"".join(f"{o:010d} 00000 n \n".encode() for o in offsets)
out += f"trailer\n<< /Size {len(objs)+1} /Root {catalog} 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
open(sys.argv[1], "wb").write(out)
