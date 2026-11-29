"""Trinity College Dublin: undergraduate courses whose fee row and length can be read without guessing
(written 2026-11-29).

Course list: tcd.ie/courses/undergraduate/az/ (122 course pages, ie_tcd_paths.txt). Quoted from:
  - tcd.ie/courses/undergraduate/fees/: the 2027/28 table row "2027/28 <School> <Course Name> €EU tuition
    €contribution €EU total €Non-EU total" (Non-EU Student Total Fee - Year 1);
  - each course page: title, "Non-EU Applicants <Course> - N Years - Full-Time", the subject requirements
    ("Advanced GCE (A Level): ...", "International Baccalaureate: ...") and the English band.
A course is added only when exactly one fee row ends with its exact title (joint honours, specialisations
and graduate-entry rows that don't match one-to-one are listed as not added).
  python3 -I scripts/research/gen/ie_tcd.py
"""
import hashlib, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from newuni import src, spec, prog, adm_all, PAGES, slugify
from us_fields import field_for

ORG = "Trinity College Dublin"
FEES = "f5849830cb91"


def pid(url):
    return hashlib.sha1(url.encode()).hexdigest()[:12]


def text(i):
    p = PAGES / f"{i}.txt"
    return re.sub(r"\s+", " ", p.read_text(errors="replace")) if p.exists() else ""


ft = text(FEES)
rows = re.findall(r"(2027/28 (.+?) (€[\d,]+\.00) (€[\d,]+\.00) (€[\d,]+\.00) (€[\d,]+\.00))", ft)
first, skipped = None, []
for path in open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "ie_tcd_paths.txt")).read().split():
    url = "https://www.tcd.ie" + path
    t = text(pid(url))
    title = t.split(" - Courses | Trinity College Dublin")[0].strip()
    d = re.search(r"Non-EU Applicants (.+?) - (\d) Years - Full-Time", t)
    cand = [r for r in rows if r[1].lower().endswith(" " + title.lower())]
    # Several rows ending with the title are fine when they carry the same fees (the fee is then unambiguous).
    if not (t and d and cand and len({(r[4], r[5]) for r in cand}) == 1):
        skipped.append(f"{title or path} [{'no page' if not t else 'no length' if not d else 'no fee row' if not cand else 'fees differ'}]"); continue
    row = cand[0]
    years = int(d.group(2))
    al = re.search(r"Advanced GCE \(A Level\): (.+?)(?= International Baccalaureate:| English Language Requirements)", t)
    ib = re.search(r"International Baccalaureate: (.+?)(?= English Language Requirements| [A-Z][a-z]+ [A-Z][a-z]+:)", t)
    band = re.search(r"Applicants to this course are required to meet (Band [A-C]) \(([^)]+)\) English language requirements\.", t)
    quotes = [f"{title} - Courses | Trinity College Dublin", d.group(0)] + [x.group(0) for x in (al, ib, band) if x]
    if first is None:
        quotes.append("College Green, Dublin 2, Ireland")
    C = src(pid(url), f"{title} - Courses | Trinity College Dublin", ORG, quotes)
    F = src(FEES, "Fees - Courses | Trinity College Dublin", ORG,
            ["Academic Year School Course Name EU Tuition EU Student Contribution EU Student Total Fee - Year 1 Non-EU Student Total Fee - Year 1"
             if "Academic Year School Course Name EU Tuition" in ft else row[0], row[0]])
    if first is None:
        first = C
    non = int(row[5].strip("€").replace(",", "").split(".")[0])
    eu = int(row[4].strip("€").replace(",", "").split(".")[0])
    sub = []
    if al: sub.append(f"A Level: {al.group(1)}")
    if ib: sub.append(f"International Baccalaureate: {ib.group(1)}")
    base = f"{title}: Trinity's course page lists subject requirements only (no overall grade for non-EU applicants on this page)."
    thr = {"a-level": f"{base} A Level: {al.group(1)}." if al else base,
           "ib": f"{base} International Baccalaureate: {ib.group(1)}." if ib else base,
           "us-hs": base, "cbse": base, "international-other": base}
    english = {"test_name": "English language requirement", "source": "course",
               "min_score": f"{band.group(1)} ({band.group(2)}); the bands are set out on Trinity's English requirements page.", "notes": ""} if band else None
    prog("ie-tcd", slugify(title), {"course": C, "fees": F},
         {"name": title, "degree_type": "Bachelor", "field": field_for(title), "faculty": "", "duration_years": years, "duration_source": "course",
          "languages": ["en"], "entry_year": "2027-28", "platform": "Trinity online application (non-EU)", "source": "course",
          "summary": f"{title}, Trinity College Dublin.", "application_requirements": []},
         [{"residency": "non-eu", "currency": "EUR", "tuition_annual": non, "academic_year": "2027-28", "source": "fees",
           "note": f"Non-EU Student Total Fee - Year 1: {row[5]} (2027/28)."},
          {"residency": "eu", "currency": "EUR", "tuition_annual": eu, "academic_year": "2027-28", "source": "fees",
           "note": f"EU Student Total Fee - Year 1: {row[4]} (2027/28), tuition plus student contribution."}],
         adm_all(thr, "course", english=english))
    print("wrote", title, years, non)

spec("ie-tcd", ORG, ["Trinity", "TCD", "The University of Dublin"], "public", "https://www.tcd.ie", ("ie", "Ireland", "EUR"), ("ie-dublin", "Dublin"),
     {"main": first},
     [("non-eu", "Non-EU students", "Non-EU Student Total Fee - Year 1.", "main"),
      ("eu", "EU students", "EU tuition plus student contribution, year 1.", "main")])
print("not added:", len(skipped), "|", "; ".join(skipped))
