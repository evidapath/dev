"""University of Aberdeen: every undergraduate degree programme with a 2027/28 international fee on its page
(written 2026-11-29).

Programme list: abdn.ac.uk/study/undergraduate/degree-programmes/?limit=All (gb_aberdeen_urls.txt). Each
programme page is quoted for: title, "Degree Qualification MA Duration 48 months", "EU / International
students Tuition Fees for 2027/28 Academic Year £20,800" (with the sentence about the £6,000 Aberdeen Global
Scholarship when present), "A LEVELS Standard: BBC" and "INTERNATIONAL BACCALAUREATE 30 points including 5, 4, 4
at HL." The fee stored is the published 2027/28 figure; the scholarship sentence is quoted in the note.
  python3 -I scripts/research/gen/gb_aberdeen.py
"""
import hashlib, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from newuni import src, spec, prog, adm_all, PAGES, slugify
from us_fields import field_for

ORG = "University of Aberdeen"


def pid(url):
    return hashlib.sha1(url.encode()).hexdigest()[:12]


def text(i):
    p = PAGES / f"{i}.txt"
    return re.sub(r"\s+", " ", p.read_text(errors="replace")) if p.exists() else ""


first, skipped, seen = None, [], set()
for url in open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "gb_aberdeen_urls.txt")).read().split():
    t = text(pid(url))
    title = t.split(" | Undergraduate Degrees | The University of Aberdeen")[0].strip()
    dq = re.search(r"Degree Qualification ([A-Za-z]+(?: \([A-Za-z]+\))?) Duration (\d+) months", t)
    fee = re.search(r"EU / International students Tuition Fees for 2027/28 Academic Year £([\d,]+)", t)
    al = re.search(r"A LEVELS Standard: ((?:A\*|[A-E]){3,4})", t)
    ib = re.search(r"INTERNATIONAL BACCALAUREATE (\d{2}) points including ([\d, ]+?) at HL\.", t)
    sch = re.search(r"The above fee includes the £6,000 Aberdeen Global Scholarship provided to self-funded international students\.", t)
    if not (t and title and dq and fee) or int(dq.group(2)) % 12 or title in seen:
        skipped.append(title or url); continue
    seen.add(title)
    years = int(dq.group(2)) // 12
    quotes = [f"{title} | Undergraduate Degrees | The University of Aberdeen", dq.group(0), fee.group(0)] + [x.group(0) for x in (al, ib, sch) if x]
    C = src(pid(url), f"{title} | Undergraduate Degrees | The University of Aberdeen", ORG, quotes)
    if first is None:
        first = C
    rows = {}
    if al:
        rows["a-level"] = f"{title}: A Levels {al.group(1)} (standard offer). Subject requirements are on the course page."
    if ib:
        rows["ib"] = f"{title}: IB {ib.group(1)} points including {ib.group(2)} at HL. Subject requirements are on the course page."
    for c in ["us-hs", "cbse", "international-other"]:
        rows[c] = f"{title}: Aberdeen lists entry grades for other qualifications on its international entry pages, not on this course page."
    note = f"EU / International students, 2027/28: £{fee.group(1)}."
    if sch:
        note += " Aberdeen says this fee includes the £6,000 Aberdeen Global Scholarship provided to self-funded international students."
    prog("gb-aberdeen", slugify(title), {"course": C},
         {"name": title, "degree_type": dq.group(1), "field": field_for(title), "faculty": "", "duration_years": years, "duration_source": "course",
          "languages": ["en"], "entry_year": "2027-28", "platform": "UCAS", "source": "course",
          "summary": f"{dq.group(1)} {title}, University of Aberdeen.", "application_requirements": []},
         [{"residency": "international", "currency": "GBP", "tuition_annual": int(fee.group(1).replace(",", "")), "academic_year": "2027-28",
           "source": "course", "note": note}],
         adm_all(rows, "course"))
    print("wrote", title, years, fee.group(1), al.group(1) if al else "-", ib.group(1) if ib else "-")

spec("gb-aberdeen", ORG, ["Aberdeen", "The University of Aberdeen"], "public", "https://www.abdn.ac.uk", ("gb", "United Kingdom", "GBP"),
     ("gb-aberdeen", "Aberdeen"), {"main": first},
     [("international", "EU / International students", "The programme page's 2027/28 fee for EU / International students.", "main")])
print("not added:", len(skipped))
