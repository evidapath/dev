"""University of St Andrews: every single-honours undergraduate course linked from its subject pages
(written 2026-11-29).

Course list: the 52 subject pages under st-andrews.ac.uk/subjects/ (66 course pages, gb_standrews_paths.txt).
Each course page (2027 entry) is quoted for: title, "Duration Four years full time", the fee line
"EU and overseas : £34,910", and the entry grades "GCE A-Levels Standard entry grades: AAA, ...",
"Minimum entry grades: ABB, ...", "IB points Standard entry grades: 38 (HL 6,6,6), ...", "Minimum entry
grades: 36 (HL 6,5,5), ...". The entry row compares against the standard grades and states the minimum.
  python3 -I scripts/research/gen/gb_standrews.py
"""
import hashlib, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from newuni import src, spec, prog, adm_all, PAGES, slugify
from us_fields import field_for

ORG = "University of St Andrews"
WORDS = {"Three": 3, "Four": 4, "Five": 5}


def pid(url):
    return hashlib.sha1(url.encode()).hexdigest()[:12]


def text(i):
    p = PAGES / f"{i}.txt"
    return re.sub(r"\s+", " ", p.read_text(errors="replace")) if p.exists() else ""


def clip(s, n=260):
    """A quote no longer than n characters, cut at a word boundary (still verbatim)."""
    return s if len(s) <= n else s[:n].rsplit(" ", 1)[0]


first, skipped, seen = None, [], set()
for path in open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "gb_standrews_paths.txt")).read().split():
    url = "https://www.st-andrews.ac.uk" + path
    t = text(pid(url))
    title = t.split(" - Subjects - University of St Andrews")[0].strip()
    dur = re.search(r"Duration (Three|Four|Five) years full time", t)
    fee = re.search(r"EU and overseas : £([\d,]+)", t)
    al = re.search(r"GCE A-Levels Standard entry grades: ((?:A\*|[A-E]){3,4})([^.]*)\.", t)
    al_min = re.search(r"(?<=\. )Minimum entry grades: ((?:A\*|[A-E]){3,4})([^.]*)\.", t[al.end() - 1:] if al else "")
    ib = re.search(r"IB points Standard entry grades: (\d{2}) \(HL ([\d,]+)\)([^.]*)\.", t)
    ib_min = re.search(r"Minimum entry grades: (\d{2}) \(HL ([\d,]+)\)", t[ib.end():] if ib else "")
    if not (title and dur and fee) or title in seen:
        skipped.append(title or path); continue
    seen.add(title)
    deg = re.search(r"\b(BSc|MA|MSci|MPhys|MChem|MMath|BD|LLB)\b", title)
    quotes = [f"{title} - Subjects - University of St Andrews", dur.group(0), fee.group(0)] + (["2027 entry"] if "2027 entry" in t else [])
    if al: quotes.append(clip(al.group(0)))
    if al_min: quotes.append(clip(al_min.group(0)))
    if ib: quotes.append(clip(ib.group(0)))
    if ib_min: quotes.append(ib_min.group(0))
    C = src(pid(url), f"{title} | University of St Andrews", ORG, quotes)
    if first is None:
        first = C
    rows = {}
    if al:
        rows["a-level"] = (f"{title}: A-Levels {al.group(1)} standard entry grades"
                           + (f"; minimum {al_min.group(1)}" if al_min else "") + f". Subject conditions:{clip(al.group(2), 200)}.")
    if ib:
        rows["ib"] = (f"{title}: IB {ib.group(1)} points (HL {ib.group(2)}) standard entry grades"
                      + (f"; minimum {ib_min.group(1)} (HL {ib_min.group(2)})" if ib_min else "") + f". Subject conditions:{clip(ib.group(3), 200)}.")
    other = f"{title}: St Andrews lists entry grades by country on its entry pages; none for this curriculum on the course page."
    for c in ["us-hs", "cbse", "international-other"]:
        rows[c] = other
    name = re.sub(r"\s+(BSc|MA|MSci|MPhys|MChem|MMath|BD|LLB)$", "", title).strip()
    prog("gb-standrews", slugify(title), {"course": C},
         {"name": name, "degree_type": deg.group(1) if deg else "Bachelor", "field": field_for(name), "faculty": "",
          "duration_years": WORDS[dur.group(1)], "duration_source": "course", "languages": ["en"], "entry_year": "2027-28", "platform": "UCAS",
          "source": "course", "summary": f"{title}, University of St Andrews; {dur.group(1).lower()} years full time.", "application_requirements": []},
         [{"residency": "international", "currency": "GBP", "tuition_annual": int(fee.group(1).replace(",", "")), "academic_year": "2027-28", "source": "course",
           "note": f"EU and overseas: £{fee.group(1)}" + (" (2027 entry course page)." if "2027 entry" in t else " (course page).")}],
         adm_all(rows, "course"))
    print("wrote", title, WORDS[dur.group(1)], fee.group(1), al.group(1) if al else "-", ib.group(1) if ib else "-")

spec("gb-standrews", ORG, ["St Andrews", "University of St Andrews"], "public", "https://www.st-andrews.ac.uk", ("gb", "United Kingdom", "GBP"),
     ("gb-st-andrews", "St Andrews"), {"main": first},
     [("international", "EU and overseas students", "The course page's fee for EU and overseas students.", "main")])
print("not added:", "; ".join(skipped))
