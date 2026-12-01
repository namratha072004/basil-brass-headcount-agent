#!/usr/bin/env python3
"""Smoke test (Atlassian guide: basic checks right after a deployment). Stdlib only.
Usage: python3 scripts/smoke.py [base_url] [--upload]
Default checks are read-only or send REJECTED uploads only, so nothing is ever emailed. --upload also starts ONE event in DEMO mode (demo=on) and opens its pages."""
import sys, json, uuid, re, urllib.request, urllib.error, os
args = [a for a in sys.argv[1:] if not a.startswith("--")]; DO_UPLOAD = "--upload" in sys.argv
B = (args[0] if args else os.environ.get("BASE_URL", "http://localhost:3000")).rstrip("/")
ROOT = os.path.join(os.path.dirname(__file__), "..")
R = []

def req(path, data=None, headers=None, method=None):
    r = urllib.request.Request(B + path, data=data, headers=headers or {}, method=method)
    try:
        with urllib.request.urlopen(r, timeout=60) as f: return f.status, f.read(), dict(f.headers)
    except urllib.error.HTTPError as e: return e.code, e.read(), dict(e.headers)
def multipart(fields, files=None):
    b = uuid.uuid4().hex; out = b""
    for k, v in fields.items(): out += f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode()
    for k, (fn, c) in (files or {}).items(): out += f'--{b}\r\nContent-Disposition: form-data; name="{k}"; filename="{fn}"\r\nContent-Type: application/octet-stream\r\n\r\n'.encode() + c + b"\r\n"
    return out + f"--{b}--\r\n".encode(), {"Content-Type": f"multipart/form-data; boundary={b}"}
def check(name, ok, detail=""):
    R.append(ok); print(("PASS" if ok else "FAIL"), name, ("| " + detail) if detail else "")

for path, text in [("/", "Upload your guest list"), ("/events", "All events"), ("/attention", "Needs attention"), ("/health", "System health")]:
    s, b, h = req(path); check(f"GET {path} opens with no sign-in", s == 200 and text in b.decode("utf-8", "replace") and "sign in" not in b.decode("utf-8", "replace").lower(), f"HTTP {s}")
s, b, _ = req("/"); check("upload page has the labelled file input", b'id="event-file"' in b and b'data-testid="event-file"' in b)
s, b, h = req("/api/health"); j = json.loads(b) if s == 200 else {}
check("GET /api/health: database online", s == 200 and j.get("database", {}).get("ok") is True, f"status={j.get('status')}")
check("/api/health exposes no email address or key", "@" not in b.decode() and not re.search(r"AIza|GOCSPX|postgres://", b.decode()))
s, b, _ = req("/samples/valid_01_original_template_1_guest.xlsx"); check("sample spreadsheet downloads (xlsx)", s == 200 and b[:2] == b"PK")
s, b, h = req("/"); hl = {k.lower(): v for k, v in h.items()}
check("security headers present", hl.get("x-content-type-options") == "nosniff" and hl.get("x-frame-options") == "DENY" and hl.get("referrer-policy") == "no-referrer", str({k: hl.get(k) for k in ("x-content-type-options", "x-frame-options", "referrer-policy")}))
s, _, _ = req("/api/tick", b"", {}, "POST"); check("/api/tick is closed without the secret", s in (401, 500), f"HTTP {s}")
for p in ["/e/no-such-token", "/e/no-such-token/report", "/e/no-such-token/report.csv", "/e/no-such-token/attendance.xlsx", "/e/no-such-token/approve?t=x"]:
    s, _, _ = req(p); check(f"unknown token {p} opens nothing", s == 404, f"HTTP {s}")
d, h = multipart({}); s, b, _ = req("/api/events", d, h, "POST"); check("POST /api/events with no file is refused (400)", s == 400, f"HTTP {s}")
d, h = multipart({"demo": "on"}, {"file": ("x.xlsx", b"this is not an excel file")}); s, b, _ = req("/api/events", d, h, "POST"); j = json.loads(b)
check("a non-Excel file is rejected (422, status rejected, nothing sent)", s == 422 and j.get("status") == "rejected" and j.get("event_url") is None, f"HTTP {s}")
d, h = multipart({"demo": "on"}, {"file": ("big.xlsx", b"0" * 5_100_000)}); s, b, _ = req("/api/events", d, h, "POST"); check("a file over 5 MB is refused (400 from the app or 413 from the platform)", s in (400, 413), f"HTTP {s}")
bad = os.path.join(ROOT, "public", "samples", "invalid_04_one_guest_has_no_email.xlsx")
if os.path.exists(bad):
    d, h = multipart({"demo": "on"}, {"file": ("bad.xlsx", open(bad, "rb").read())}); s, b, _ = req("/api/events", d, h, "POST"); j = json.loads(b)
    check("bad guest file: rejected with row and column", s == 422 and any("row" in p and "column" in p for p in j.get("problems", [])), (j.get("problems") or [""])[0][:90])
if DO_UPLOAD:
    good = os.path.join(ROOT, "public", "samples", "valid_01_original_template_1_guest.xlsx")
    d, h = multipart({"demo": "on"}, {"file": ("ok.xlsx", open(good, "rb").read())}); s, b, _ = req("/api/events", d, h, "POST"); j = json.loads(b)
    dup = s == 422 and any("already uploaded" in str(x) for x in j.get("problems", []))
    check("DEMO upload starts an event, or is refused as a duplicate event ID (both correct)", (s == 200 and j.get("status") == "started" and j.get("mode") == "dry_run") or dup, f"HTTP {s}")
    if j.get("path"):
        p = j["path"]
        for sub, ct in [("", "text/html"), ("?tab=alerts", "text/html"), ("?tab=emails", "text/html"), ("?tab=settings", "text/html"), ("/report", "text/html"), ("/report.csv", "text/csv"), ("/attendance.xlsx", "spreadsheetml")]:
            s, b, h = req(p + sub); check(f"event page {sub or '(board)'} opens", s == 200 and ct in {k.lower(): v for k, v in h.items()}.get("content-type", ""), f"HTTP {s}")
print(f"\n{sum(R)}/{len(R)} smoke checks passed"); sys.exit(0 if all(R) else 1)
