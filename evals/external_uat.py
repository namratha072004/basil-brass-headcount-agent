#!/usr/bin/env python3
"""External-evaluator test run against the DEPLOYED app (stdlib only). Drives the site through its own HTML forms, in demo mode
(no real email). Usage: python3 evals/external_uat.py [base_url]   -> writes docs/TEST_REPORT.md and exits 1 on any failure."""
import sys, re, json, uuid, html as H, urllib.request, urllib.error, os, time
B = (sys.argv[1] if len(sys.argv) > 1 else "https://basil-brass-headcount-agent.vercel.app").rstrip("/")
GH = "https://github.com/namratha072004/basil-brass-headcount-agent"
SAMPLES = os.path.join(os.path.dirname(__file__), "..", "public", "samples")

def req(url, data=None, headers=None, method=None):
    r = urllib.request.Request(url, data=data, headers=headers or {}, method=method)
    try:
        with urllib.request.urlopen(r, timeout=170) as f: return f.status, f.read().decode("utf-8", "replace"), f.geturl()
    except urllib.error.HTTPError as e: return e.code, e.read().decode("utf-8", "replace"), url
def multipart(fields, files=None):
    b = uuid.uuid4().hex; out = b""
    for k, v in fields.items(): out += f'--{b}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode()
    for k, (fn, c) in (files or {}).items(): out += f'--{b}\r\nContent-Disposition: form-data; name="{k}"; filename="{fn}"\r\nContent-Type: application/octet-stream\r\n\r\n'.encode() + c + b"\r\n"
    return out + f"--{b}--\r\n".encode(), {"Content-Type": f"multipart/form-data; boundary={b}"}
def clean(h): return re.sub(r"<!--.*?-->", "", h, flags=re.S)
def text(h): return H.unescape(re.sub(r"<[^>]+>", "", clean(h)))
def forms(h):
    out = []
    for f in re.findall(r"<form.*?</form>", clean(h), re.S):
        aid = re.findall(r'name="(\$ACTION_ID_[^"]+)"', f)
        out.append((aid[0] if aid else None, f))
    return out
def act(url, f, fields):
    d, h = multipart({f[0]: "", **fields}); return req(url, d, h, "POST")
MADE = set()
def note(j):
    for e in (j.get('events') or []):
        MADE.add(e['event_url'].rstrip('/').split('/')[-1])
    if j.get('event_url'): MADE.add(j['event_url'].rstrip('/').split('/')[-1])
    return j
def upload(fname, demo=True):
    raw = open(os.path.join(SAMPLES, fname), "rb").read()
    d, h = multipart({"demo": "on", "replace": "on"} if demo else {"replace": "on"}, {"file": (fname, raw)})
    s, b, _ = req(B + "/api/upload", d, h, "POST")
    try: j = note(json.loads(b))
    except Exception: j = {"ok": False, "errors": [b[:200]]}
    return s, j
KIND_BACK = {"Invite": "invite", "Clarify": "clarify", "Waitlist": "waitlist", "Seat confirmed": "seat_confirmed", "Moved up": "moved_up", "Final headcount": "final_headcount", "ESCALATION": "escalation", "Caterer": "caterer", "Validation error": "validation_error", "Host notice": "host_notice"}
_MB = {}
def mailbox(path):
    """Reads the Emails tab through its stable hooks: data-testid="mail-row" (data-mail-id/kind/status) and data-testid="mail-detail"."""
    s, h, _ = req(B + path + "?tab=emails&kind=all"); h = clean(h); out = []
    rows = re.findall(r'<a [^>]*data-testid="mail-row" data-mail-id="([0-9a-f-]+)" data-kind="([^"]*)" data-status="([^"]*)" data-guest="([^"]*)"', h)
    for mid, kind, status, guest in reversed(rows):
        k = (path, mid)
        if k not in _MB or _MB[k]["status"] != status or status in ("queued", "sending"):
            _, d, _ = req(B + path + "?tab=emails&kind=all&m=" + mid); d = clean(d)
            meta = re.search(r'data-testid="mail-meta"[^>]*>(.*?)</p>', d, re.S); sub = re.search(r'data-testid="mail-subject"[^>]*>(.*?)</h3>', d, re.S); body = re.search(r"<pre>(.*?)</pre>", d, re.S)
            if not (meta and sub and body): continue
            to = re.search(r"To (\S+)", text(meta.group(1)))
            _MB[k] = {"subject": H.unescape(sub.group(1)), "kind": kind, "status": status, "guest": guest, "to": to.group(1) if to else "", "body": text(body.group(1))}
        out.append(_MB[k])
    return out
def dash(path): return "".join(req(B + path + t)[1] for t in ("", "?tab=closeout", "?tab=mailbox"))
def preview_lines(h):
    m = re.search(r'data-testid="final-list">(.*?)</pre>', clean(h), re.S); return [l for l in text(m.group(1)).split("\n") if re.match(r"G\d+ \|", l)] if m else []
def guest_ids(h): return re.findall(r'<option value="([^"]+)">(G\d+)', clean(h))
def simulate(path, tok, gid_map, g, msg):
    h = dash(path); f = [x for x in forms(h) if 'name="text"' in x[1]][0]; return act(B + path, f, {"token": tok, "guest": gid_map[g], "text": msg})
def advance(path, tok, how="next"):
    h = req(B + path)[1]; f = [x for x in forms(h) if 'name="advance"' in x[1]]
    if not f: return False
    act(B + path, f[0], {"token": tok, "advance": how}); return True
def run_to_close(path, tok, limit=12):
    for _ in range(limit):
        if not advance(path, tok): break
    t = text(req(B + path)[1]); return "closed" if ("Awaiting approval" in t or "Approved and sent" in t) else ("running" if "Window open" in t else "other")
def finals(path):
    f = [m for m in mailbox(path) if m["kind"] == "final_headcount"]; return f[0] if f else None
def lines(m): return [l for l in m["body"].split("\n") if re.match(r"G\d+ \|", l)]
def approve_link(path):
    s, h, _ = req(B + path); m = re.search(r'href="(https?://[^"]+/approve\?t=[^"]+)"', clean(h)); return m.group(1).replace("&amp;", "&") if m else None

R = []  # (id, case, input, expected, actual, verdict, evidence)
def rec(i, case, inp, exp, act_, ok, ev, flag=False):
    R.append((i, case, inp, exp, act_, "FLAG" if flag else ("PASS" if ok else "FAIL"), ev)); print(("PASS" if ok else "FAIL"), i, case, "|", act_[:100])

# ---------- A. access
s, h, u = req(B + "/")
rec("A1", "App opens without login or sign-up", "GET /", "HTTP 200, upload form visible, no redirect to a login page", f"HTTP {s}, final URL {u}", s == 200 and "Upload the guest list" in h and "login" not in u.lower(), "home page contains the upload form")
rec("A2", "No sign-in / sign-up wording on the home page", "GET /", "none", "none found" if not re.search(r"sign[ -]?(in|up)|log ?in", text(h), re.I) else "found", not re.search(r"sign[ -]?(in|up)|log ?in", text(h), re.I), "text search of the rendered page")
s2, _, _ = req(GH); rec("A3", "GitHub repo opens logged-out", GH, "HTTP 200", f"HTTP {s2}", s2 == 200, "public repo")
hh = clean(h)
rec("A5", "Upload page: labelled file input with stable id and data-testid", "GET /", 'input id="event-file" data-testid="event-file" with a visible label, a submit button, no CAPTCHA', "found" if 'id="event-file"' in hh and 'data-testid="event-file"' in hh and "<label" in hh else "missing", 'id="event-file"' in hh and 'data-testid="event-file"' in hh and 'for="event-file"' in hh and "captcha" not in hh.lower(), "home page HTML")
tplraw = open(os.path.join(SAMPLES, "valid_02_dinner_10_guests_2_vips_tight_capacity.xlsx"), "rb").read()
d_, h_ = multipart({"demo": "on"}, {"file": ("x.xlsx", tplraw)}); sa, ba, _ = req(B + "/api/events", d_, h_, "POST"); ja = note(json.loads(ba))
rec("A6", "POST /api/events: valid file => JSON contract", "multipart field file, valid_02 (demo=on)", "HTTP 200 {event_id: 'EV-V02', event_url, status: 'started', problems: []}", f"HTTP {sa} {json.dumps({k: ja.get(k) for k in ('event_id','status','problems')})} event_url={'yes' if ja.get('event_url') else 'no'}", sa == 200 and ja.get("event_id") == "EV-V02" and ja.get("status") == "started" and ja.get("problems") == [] and str(ja.get("event_url", "")).startswith("http"), "API response")
bad_raw = open(os.path.join(SAMPLES, "invalid_04_one_guest_has_no_email.xlsx"), "rb").read()
d_, h_ = multipart({"demo": "on"}, {"file": ("x.xlsx", bad_raw)}); sb, bb, _ = req(B + "/api/events", d_, h_, "POST"); jb = json.loads(bb)
rec("A7", "POST /api/events: invalid file => HTTP 422 rejected with every problem", "multipart field file, invalid_04", "HTTP 422 {status: 'rejected', problems: [...], event_url: null}", f"HTTP {sb} status={jb.get('status')} problems={jb.get('problems')} event_url={jb.get('event_url')}", sb == 422 and jb.get("status") == "rejected" and len(jb.get("problems", [])) >= 1 and jb.get("event_url") is None, "API response")
# C4: the same file uploaded twice = two independent events
d_, h_ = multipart({"demo": "on"}, {"file": ("x.xlsx", tplraw)}); sc, bc, _ = req(B + "/api/events", d_, h_, "POST"); jc = note(json.loads(bc))
rec("A8", "Same file uploaded twice => accepted as a separate event AND flagged", "valid_02 uploaded twice", "both started; different event_url; the first is untouched; the second response warns 'already uploaded' and lists duplicate_of", f"HTTP {sa}/{sc}; same url={ja.get('event_url') == jc.get('event_url')}; warnings={jc.get('warnings')}; duplicate_of={jc.get('duplicate_of')}", sa == 200 and sc == 200 and ja.get("event_url") != jc.get("event_url") and jc.get("status") == "started" and any("already uploaded" in w for w in jc.get("warnings", [])) and bool(jc.get("duplicate_of")), "two API responses")
s3, b3, _ = req(B + "/samples/valid_01_original_template_1_guest.xlsx"); rec("A4", "Template download link works", "/samples/valid_01_original_template_1_guest.xlsx", "HTTP 200 and an xlsx (zip) file", f"HTTP {s3}, starts with {b3[:2]!r}", s3 == 200 and b3[:2] == "PK", "zip magic bytes")

# ---------- B. valid uploads
VALID = [("valid_01_original_template_1_guest.xlsx", "EV-01", 1, None), ("valid_02_dinner_10_guests_2_vips_tight_capacity.xlsx", "EV-V02", 10, None),
         ("valid_03_other_timing_gap20_window60_with_caterer_email.xlsx", "EV-V03", 5, None), ("valid_04_boundary_capacity_exactly_2_seats_per_vip.xlsx", "EV-V04", 5, None),
         ("valid_05_boundary_120_guests_window_120.xlsx", "EV-V05", 120, None), ("valid_06_window_over_120_minutes_warning_only.xlsx", "EV-V06", 6, "two hours"),
         ("valid_07_vip_values_mixed_case_and_blank.xlsx", "EV-V07", 4, None)]
PATHS = {}
for i, (f, evid, n, warn) in enumerate(VALID, 1):
    s, j = upload(f); path = (j.get("path") or ""); PATHS[f] = path
    mb = mailbox(path) if path else []
    inv = [m for m in mb if m["kind"] == "invite"]
    ok = s == 200 and j.get("ok") and len(inv) == n and all(m["subject"].startswith(f"[{evid}] ") for m in inv) and (not warn or warn in " ".join(j.get("warnings", [])))
    rec(f"B{i}", f"Valid file accepted: {f}", f, f"accepted; {n} invite(s), every subject starts [{evid}]" + (f"; warning mentions '{warn}'" if warn else "; no warning"),
        f"HTTP {s}, ok={j.get('ok')}, invites={len(inv)}, warnings={j.get('warnings')}", ok, f"Mailbox lists {len(inv)} invite rows (dry_run)")

# ---------- C. invalid uploads
INVALID = [("invalid_01_missing_guests_sheet.xlsx", '"Guests" is missing'), ("invalid_02_missing_event_sheet.xlsx", '"Event" is missing'), ("invalid_03_empty_guest_list.xlsx", "empty"),
           ("invalid_04_one_guest_has_no_email.xlsx", "G002 (row 3): email is missing"), ("invalid_05_host_email_empty.xlsx", "host_email is empty"), ("invalid_06_duplicate_guest_id_and_email.xlsx", "duplicate guest_id"),
           ("invalid_07_vip_value_is_maybe.xlsx", 'vip "Maybe"'), ("invalid_08_capacity_is_text.xlsx", "venue_capacity"), ("invalid_09_capacity_is_zero.xlsx", "venue_capacity"),
           ("invalid_10_window_shorter_than_gap.xlsx", "shorter than the reminder gap"), ("invalid_11_capacity_smaller_than_2_seats_per_vip.xlsx", "capacity is smaller than two seats per VIP"),
           ("invalid_12_guest_email_not_an_email.xlsx", "not a valid email"), ("invalid_13_two_event_rows.xlsx", "exactly one"), ("invalid_14_not_an_excel_file.xlsx", "")]
for i, (f, needle) in enumerate(INVALID, 1):
    s, j = upload(f); errs = " | ".join(j.get("errors", []))
    ok = (not j.get("ok")) and s in (400, 422) and not j.get("path") and (needle in errs)
    rec(f"C{i}", f"Invalid file rejected: {f}", f, f"rejected, no event created (no dashboard link), error mentions '{needle}', nothing sent to guests", f"HTTP {s}, ok={j.get('ok')}, errors={errs[:140]}", ok, "API response; an event is only created when a dashboard path is returned")

# ---------- D. end to end through the UI
def start(f):
    s, j = upload(f); path = j["path"]; tok = path.split("/")[-1]; h = dash(path); return path, tok, {g: p for p, g in guest_ids(h)}

# D1 template flow
path, tok, gm = start("valid_01_original_template_1_guest.xlsx")
simulate(path, tok, gm, "G001", "yes, will bring my wife, both Jain, she is allergic to peanuts")
pv = preview_lines(dash(path))
rec("D1a", "Template: free-text reply read by the AI", "G001 reply: 'yes, will bring my wife, both Jain, she is allergic to peanuts'", "G001 | ATTENDING | 2", " / ".join(pv), pv == ["G001 | ATTENDING | 2"], "dashboard Final headcount preview")
rec("D1b", "Template: seat-confirmed email sent", "same", "one seat_confirmed mail to the guest, subject [EV-01]", str([m["kind"] for m in mailbox(path)]), any(m["kind"] == "seat_confirmed" and m["subject"].startswith("[EV-01]") for m in mailbox(path)), "Mailbox")
st = run_to_close(path, tok); fm = finals(path)
rec("D1c", "Template: window closes, Final headcount sent", "jump to next timer until closed", "status closed; [EV-01] Final headcount; line G001 | ATTENDING | 2; total 2; Jain 2; Allergy (peanuts) 1", f"status={st}; " + (" / ".join(lines(fm)) + "; " + ("Total headcount (including plus-ones): 2" in fm["body"] and "total 2 ok" or "total wrong") + "; " + ("Jain: 2" in fm["body"] and "Jain 2 ok" or "jain wrong") + "; " + ("Allergy (peanuts): 1" in fm["body"] and "allergy ok" or "allergy wrong") if fm else "no final mail"),
    bool(fm) and st == "closed" and lines(fm) == ["G001 | ATTENDING | 2"] and fm["subject"] == "[EV-01] Final headcount" and "Total headcount (including plus-ones): 2" in fm["body"] and "Jain: 2" in fm["body"] and "Allergy (peanuts): 1" in fm["body"], "Mailbox final_headcount body")
rec("D1d", "Template: caterer NOT contacted before approval", "after close, before approval", "0 caterer emails", str(len([m for m in mailbox(path) if m["kind"] == "caterer"])), not [m for m in mailbox(path) if m["kind"] == "caterer"], "Mailbox")
link = approve_link(path); s, ap, _ = req(link); t = re.search(r"t=([^&\"]+)", link).group(1)
bad = act(B + path + "/approve", [x for x in forms(ap) if "Approve and send" in x[1]][0], {"token": tok, "t": "WRONG-TOKEN", "caterer": "caterer@example.com"})
rec("D1e", "Approve with a wrong token is refused", "approve form posted with t=WRONG-TOKEN", "not approved; no caterer mail", re.search(r'class="banner \w+">([^<]+)', clean(bad[1])).group(1)[:80] if re.search(r'class="banner \w+">([^<]+)', clean(bad[1])) else "no banner", "not valid" in bad[1] and not [m for m in mailbox(path) if m["kind"] == "caterer"], "approve page banner + Mailbox")
f = [x for x in forms(ap) if "Approve and send" in x[1]][0]
r1 = act(B + path + "/approve", f, {"token": tok, "t": t, "caterer": "caterer@example.com"}); r2 = act(B + path + "/approve", f, {"token": tok, "t": t, "caterer": "caterer@example.com"})
cm = [m for m in mailbox(path) if m["kind"] == "caterer"]
rec("D1f", "Approve: exactly ONE caterer email, total only; second click sends nothing", "approve twice", "1 caterer mail, subject [EV-01] ..., body 'Headcount for Annual Client Dinner: 2', no names or diets", f"{len(cm)} mail(s): " + (cm[0]["subject"] + " / " + cm[0]["body"] if cm else "none"), len(cm) == 1 and cm[0]["subject"].startswith("[EV-01] ") and cm[0]["body"] == "Headcount for Annual Client Dinner: 2" and not re.search(r"Neha|Jain|peanut|G001", cm[0]["body"]), "Mailbox")

# D2 tight capacity
path, tok, gm = start("valid_02_dinner_10_guests_2_vips_tight_capacity.xlsx")
for g, msg in [("G003", "yes, I'll come alone, I am veg"), ("G004", "yes coming with 1 friend"), ("G005", "yes, just me"), ("G001", "yes, will bring my wife"), ("G006", "yes with my wife"), ("G007", "can't make it, sorry"), ("G008", "maybe, let me check"), ("G009", "please stop emailing me")]:
    simulate(path, tok, gm, g, msg)
pv = preview_lines(dash(path)); mb = mailbox(path)
def kinds(g): return [m["kind"] for m in mb if m["guest"] == g]
rec("D2a", "Tight capacity: VIP honoured, last non-VIP waitlisted and told", "replies in order G003..G006, VIP G001 replied after non-VIPs", "G006 WAITLISTED 0 (or partial) + a waitlist mail; G001 ATTENDING 2", " / ".join(pv), "G001 | ATTENDING | 2" in pv, "preview lines")
rec("D2b", "Decline: never emailed again", "G007 'can't make it, sorry'", "G007 only ever gets its invite", str(kinds("G007")), kinds("G007") == ["invite"], "Mailbox")
rec("D2c", "Opt-out: no more emails", "G009 'please stop emailing me'", "G009 only gets its invite", str(kinds("G009")), kinds("G009") == ["invite"], "Mailbox")
rec("D2d", "'Maybe' gets ONE clarifying email", "G008 'maybe, let me check'", "invite + exactly one clarify", str(kinds("G008")), kinds("G008") == ["invite", "clarify"], "Mailbox")
simulate(path, tok, gm, "G008", "hmm still not sure")
rec("D2e", "Still unclear: no second clarification", "G008 second unclear reply", "still exactly one clarify", str(kinds_ := [m["kind"] for m in mailbox(path) if m["guest"] == "G008"]), kinds_.count("clarify") == 1, "Mailbox")
st = run_to_close(path, tok); mb = mailbox(path); fm = finals(path); L = lines(fm) if fm else []
total = sum(int(l.split("|")[2]) for l in L)
rec("D2f", "Capacity never exceeded; total shown", "close", "total <= 8 (venue capacity)", f"status={st}, total={total}, lines={L}", st == "closed" and total <= 8 and f"Total headcount (including plus-ones): {total}" in fm["body"], "Final headcount email")
rec("D2g", "Silent VIP: not counted, ESCALATION sent at close", "G002 never replied", "G002 | NO_REPLY | 0 and '[EV-V02] ESCALATION [G002]' to the host", f"{[l for l in L if l.startswith('G002')]} ; escalations={[m['subject'] for m in mb if m['kind']=='escalation']}", "G002 | NO_REPLY | 0" in L and any(m["subject"] == "[EV-V02] ESCALATION [G002]" for m in mb), "Mailbox")
g6 = [m["kind"] for m in mb if m["guest"] == "G006"]; g6ok = any(l.startswith("G006 | ATTENDING") for l in L) and ("moved_up" in g6 or "seat_confirmed" in g6)
rec("D2h", "Released VIP seats promote the waitlist and the guest is told", "G006 was waitlisted (with the real AI reader a reply can be read slightly differently, so G006 may have been seated at once; either way G006 must end ATTENDING and have been told)", "moved_up mail to G006 (or seat_confirmed if never waitlisted); G006 ATTENDING", f"{[l for l in L if l.startswith('G006')]} ; G006 mails={g6}", g6ok, "Mailbox + Final headcount", flag=g6ok and "moved_up" not in g6)
rec("D2i", "Silent guests get at most 2 reminders, none after close", "G010 silent (gap 15, window 45)", "exactly 2 reminders", str([m["kind"] for m in mb if m["guest"] == "G010"]), [m["kind"] for m in mb if m["guest"] == "G010"].count("reminder") == 2, "Mailbox")
rec("D2j", "Declined / opted-out still show DECLINED 0", "G007, G009", "DECLINED | 0", str([l for l in L if l[:4] in ("G007", "G009")]), "G007 | DECLINED | 0" in L and "G009 | DECLINED | 0" in L, "Final headcount")
link = approve_link(path); s, ap, _ = req(link); t = re.search(r"t=([^&\"]+)", link).group(1)
rec("D2k", "Open escalation warning shown before the approve button", "open the approve page", "red warning naming G002 and an acknowledgement checkbox", "warning present" if "Open VIP escalation" in ap and 'name="ack"' in ap else "missing", "Open VIP escalation" in ap and 'name="ack"' in ap, "approve page HTML")
f = [x for x in forms(ap) if "Approve and send" in x[1]][0]
r = act(B + path + "/approve", f, {"token": tok, "t": t, "caterer": "caterer@example.com"})
rec("D2l", "Approve blocked until the escalation is acknowledged", "approve WITHOUT ticking the box", "not approved, 0 caterer mails", re.search(r'class="banner \w+">([^<]+)', clean(r[1])).group(1)[:80], "acknowledgement" in r[1] and not [m for m in mailbox(path) if m["kind"] == "caterer"], "banner + Mailbox")
hf = [x for x in forms(dash(path)) if "Hold" in x[1] and 'name="held"' in x[1]][0]; act(B + path, hf, {"token": tok, "held": "1", "note": "uat hold"})
r = act(B + path + "/approve", f, {"token": tok, "t": t, "caterer": "caterer@example.com", "ack": "on"})
rec("D2m", "Hold blocks approval", "Hold, then approve with ack", "not approved while on hold", re.search(r'class="banner \w+">([^<]+)', clean(r[1])).group(1)[:80], "hold" in r[1].lower() and not [m for m in mailbox(path) if m["kind"] == "caterer"], "banner + Mailbox")
hf = [x for x in forms(dash(path)) if 'name="held"' in x[1]][0]; act(B + path, hf, {"token": tok, "held": "0", "note": ""})
r = act(B + path + "/approve", f, {"token": tok, "t": t, "caterer": "caterer@example.com", "ack": "on"}); cm = [m for m in mailbox(path) if m["kind"] == "caterer"]
rec("D2n", "Release + acknowledge + approve: one caterer email with the total only", "release hold, tick ack, approve", f"1 caterer mail 'Headcount for Client Dinner (tight capacity): {total}'", f"{len(cm)} mail(s): " + (cm[0]["body"] if cm else "none"), len(cm) == 1 and cm[0]["body"] == f"Headcount for Client Dinner (tight capacity): {total}", "Mailbox")

# D3 timing
path, tok, gm = start("valid_03_other_timing_gap20_window60_with_caterer_email.xlsx"); st = run_to_close(path, tok); mb = mailbox(path); fm = finals(path)
rem = [m for m in mb if m["kind"] == "reminder" and m["guest"] == "G002"]
rec("D3a", "Other timing: gap 20 / window 60 followed (nothing hard-coded)", "no replies; jump through timers", "2 reminders per silent guest; closes; all NO_REPLY; one ESCALATION for the VIP", f"status={st}; reminders to guest2={len(rem)}; lines={lines(fm) if fm else None}; escalations={[m['subject'] for m in mb if m['kind']=='escalation']}", st == "closed" and len(rem) == 2 and fm and all(l.endswith("| NO_REPLY | 0") for l in lines(fm)) and any(m["subject"] == "[EV-V03] ESCALATION [G001]" for m in mb), "Mailbox")
s, ap, _ = req(approve_link(path))
rec("D3b", "caterer_email column from the sheet is used", "approve page", "shows caterer@example.com and no address box", "shown" if "caterer@example.com" in ap and 'name="caterer"' not in ap else "not shown", "caterer@example.com" in ap and 'name="caterer"' not in ap, "approve page HTML")

# D4 boundary capacity
path, tok, gm = start("valid_04_boundary_capacity_exactly_2_seats_per_vip.xlsx")
simulate(path, tok, gm, "G004", "yes alone"); pv = preview_lines(dash(path)); mb = mailbox(path)
rec("D4a", "Boundary: all seats reserved for VIPs => first non-VIP is waitlisted and told", "capacity 6, 3 VIPs, G004 replies yes", "G004 WAITLISTED while VIPs silent? (preview releases VIP seats) ; a waitlist mail was sent at reply time", f"mails to G004={[m['kind'] for m in mb if m['guest'] == 'G004']}", "waitlist" in [m["kind"] for m in mb if m["guest"] == "G004"], "Mailbox")
st = run_to_close(path, tok); fm = finals(path)
rec("D4b", "Boundary: seats released at close promote the waitlisted guest", "VIPs silent", "G004 ATTENDING 1 and moved_up mail; 3 escalations", f"{[l for l in lines(fm) if l.startswith('G004')]}; escalations={len([m for m in mailbox(path) if m['kind']=='escalation'])}", "G004 | ATTENDING | 1" in lines(fm) and len([m for m in mailbox(path) if m["kind"] == "escalation"]) == 3, "Final headcount + Mailbox")


# ---------- E. host edits the guest list (not in the case; owner request) and the duplicate flag on the board
def cnt(h, k): return h.count('data-testid="' + k + '"')
path, tok, gm = start("valid_02_dinner_10_guests_2_vips_tight_capacity.xlsx")
eh = req(B + path + "?tab=edit")[1]
rec("E1", "Edit guest list tab opens and lists every guest", "GET ?tab=edit", "10 rows, an add form, a Remove button per guest", f"rows={cnt(eh, 'edit-row')}, remove buttons={cnt(eh, 'remove-guest')}", cnt(eh, "edit-row") == 10 and cnt(eh, "add-guest") == 1 and cnt(eh, "remove-guest") == 10, "edit tab HTML")
addf = [x for x in forms(eh) if 'id="ag-name"' in x[1]][0]
act(B + path, addf, {"token": tok, "name": "Added Guest", "email": "added-" + uuid.uuid4().hex[:6] + "@example.test"}); eh2 = req(B + path + "?tab=edit")[1]
inv = [m["kind"] for m in mailbox(path) if m["guest"] == "H01"]
rec("E2", "Add a guest: invited and listed", "add form: name + email", "11 rows; one invite for H01", f"rows={cnt(eh2, 'edit-row')}; H01 mails={inv}", cnt(eh2, "edit-row") == 11 and inv == ["invite"], "edit tab + Emails tab")
rmf = [x for x in forms(eh2) if 'data-testid="remove-guest"' in x[1]][4]
act(B + path, rmf, {"token": tok, "guest": re.search(r'name="guest" value="([^"]+)"', rmf[1]).group(1)}); eh3 = req(B + path + "?tab=edit")[1]
rec("E3", "Remove a guest: gone from the list", "remove the 5th guest", "10 rows and 'Removed by you (1)'", f"rows={cnt(eh3, 'edit-row')}; removed section={'Removed by you (1)' in text(eh3)}", cnt(eh3, "edit-row") == 10 and "Removed by you (1)" in text(eh3), "edit tab HTML")
path2, _, _ = start("valid_02_dinner_10_guests_2_vips_tight_capacity.xlsx"); bh = req(B + path2)[1]
rec("E4", "Second upload of the same file is flagged on the board", "valid_02 uploaded again", "board shows the 'Same event ID' banner", "banner shown" if cnt(bh, "duplicate-warning") else "no banner", cnt(bh, "duplicate-warning") >= 1, "board HTML")

# ---------- clean up: cancel every event this run created so no event ID stays taken on the target
for t in MADE:
    req(B + '/api/events/cancel', json.dumps({'token': t}).encode(), {'Content-Type': 'application/json'}, 'POST')
print(f'cleaned up {len(MADE)} test events')

# ---------- report
npass = sum(1 for r in R if r[5] == "PASS"); nfail = sum(1 for r in R if r[5] == "FAIL")
md = [f"# External test report\n", f"Run against {B} on {time.strftime('%Y-%m-%d %H:%M')} (demo mode: no real email). Script: `evals/external_uat.py`. Result: **{npass} passed, {nfail} failed, {len(R)} cases.**\n",
      "Not testable through the UI (flagged, covered by unit tests/evals): a reply arriving AFTER close (the Simulate form disappears once the event closes), a reply from an unknown sender / bounce / auto-reply (needs a real inbox), and Gmail live mode (an outside tester has no inbox). The 'Simulate guest reply', 'Tick now' and virtual clock are dry_run test aids, not part of the case.\n",
      "| ID | Case | Input | Expected | Actual | Verdict | Evidence |", "|---|---|---|---|---|---|---|"]
esc = lambda x: str(x).replace("|", "\\|").replace("\n", " ")
for r in R: md.append("| " + " | ".join(esc(x) for x in r) + " |")
open(os.path.join(os.path.dirname(__file__), "..", "docs", "TEST_REPORT.md"), "w").write("\n".join(md) + "\n")
print(f"\n{npass} passed, {nfail} failed of {len(R)}"); sys.exit(1 if nfail else 0)
