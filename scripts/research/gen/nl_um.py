"""Maastricht University: every bachelor's programme whose pages state its length (written 2026-11-29).

Programme list: maastrichtuniversity.nl/education/bachelor/programmes?page=0..5 (27 programmes). Per
programme, quoted from its own pages:
  - main page: "Language English Format" (or Dutch / Dutch English) and the degree ("You'll obtain a Bachelor of ...");
  - /tuition-fees: "Academic year 2027/28 The statutory tuition fee ... €2,771 The institutional tuition fee
    (generally for non-EU/EEA students) for this programme is: €18,700";
  - any of main / courses-and-curriculum / admission-requirements: the length ("This is a three-year,
    full-time programme", "This 3-year programme ...");
  - /admission-requirements: the non-Dutch diploma rule and maths/selection sentences (quoted verbatim).
Programmes whose pages read here state no length are not added (listed at the end).
  python3 -I scripts/research/gen/nl_um.py
"""
import hashlib, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from newuni import src, spec, prog, adm_all, PAGES, slugify
from us_fields import field_for

ORG = "Maastricht University"
BASE = "https://www.maastrichtuniversity.nl/education/bachelor/programmes/"
SLUGS = ("arts-and-culture biomedical-sciences brain-science business-analytics business-engineering circular-engineering "
         "computer-science data-science-and-artificial-intelligence digital-society econometrics-operations-research "
         "economics-and-business-economics european-law-school european-public-health european-studies global-studies "
         "health-sciences international-business maastricht-science-programme medicine psychology rechtsgeleerdheid "
         "regenerative-medicine-and-technology sustainable-bioscience university-college-maastricht university-college-venlo "
         "urban-sustainability-studies").split()
WORDS = {"three": 3, "four": 4, "six": 6, "3": 3, "4": 4, "6": 6}
LANG = {"English": ["en"], "Dutch": ["nl"], "Dutch English": ["nl", "en"]}


def pid(url):
    return hashlib.sha1(url.encode()).hexdigest()[:12]


def text(url):
    return re.sub(r"\s+", " ", (PAGES / f"{pid(url)}.txt").read_text(errors="replace"))


first, skipped = None, []
for slug in SLUGS:
    b = BASE + slug
    m, f, c, a = text(b), text(b + "/tuition-fees"), text(b + "/courses-and-curriculum"), text(b + "/admission-requirements")
    head = m.split(" - ")[0].strip()
    name = head.removeprefix("Bachelor ")
    lang = re.search(r"Language (English|Dutch English|Dutch) Format", m)
    fee = re.search(r"Academic year 2027/28 The statutory tuition fee \(generally for EU/EEA students\) for this programme is: €([\d,]+) "
                    r"The institutional tuition fee \(generally for non-EU/EEA students\) for this programme is: €([\d,]+)", f)
    deg = re.search(r"You'll obtain a (Bachelor of (?:Arts|Science|Laws)) \((BA|BSc|LLB)\) degree", m)
    dur = None
    for page, key in ((m, "main"), (c, "cur"), (a, "adm")):
        d = re.search(r"This is a (three|four|six)-year, full-time programme|This (3|4)-year programme|"
                      r"The (3|4)-year bachelor’s programme|takes (three|four) years", page)
        if d:
            dur = (d, key); break
    if not (lang and fee and dur):
        skipped.append(slug); continue
    years = WORDS[next(g for g in dur[0].groups() if g)]
    M = src(pid(b), f"{head} | Maastricht University", ORG,
            [m[: m.index("Maastricht University") + len("Maastricht University")], f"Language {lang.group(1)} Format"] + ([deg.group(0)] if deg else []) + ([dur[0].group(0)] if dur[1] == "main" else []))
    F = src(pid(b + "/tuition-fees"), f"Tuition fees: {name} | Maastricht University", ORG, [fee.group(0)])
    srcs = {"course": M, "fees": F}
    dsrc = "course"
    if dur[1] != "main":
        key = "cur" if dur[1] == "cur" else "adm"
        url = b + ("/courses-and-curriculum" if key == "cur" else "/admission-requirements")
        if key == "cur":
            srcs["cur"] = src(pid(url), f"Courses and curriculum: {name} | Maastricht University", ORG, [dur[0].group(0)])
        dsrc = key
    keep = []
    for pat in [r"If you have a non-Dutch diploma equivalent to the Dutch VWO diploma you qualify - in principle - for admission to this programme\.",
                r"\* For this study programme, mathematics [AB] on VWO level is required\.",
                r"(?<=\. )[A-Z][^.]{0,250}?(?:numerus fixus|selection procedure|selective programme)[^.]{0,150}\."]:
        mm = re.search(pat, a, re.I)
        if mm and len(mm.group(0)) < 350 and mm.group(0).strip() not in keep:
            keep.append(mm.group(0).strip())
    if dsrc == "adm":
        keep.append(dur[0].group(0))
    srcs["adm"] = src(pid(b + "/admission-requirements"), f"Admission requirements: {name} | Maastricht University", ORG, keep or [name])
    if first is None:
        first = M
    thr = (f"{name}: Maastricht publishes no minimum grade for your curriculum on this page. It says: " + " ".join(k for k in keep if k != dur[0].group(0))) \
        if any(k != dur[0].group(0) for k in keep) else f"{name}: no diploma or grade rule could be read from the admission page text."
    lg = LANG[lang.group(1)]
    prog("nl-um", f"bachelor-{slugify(name)}", srcs,
         {"name": name, "degree_type": deg.group(2) if deg else "Bachelor", "field": field_for(name), "faculty": "",
          "duration_years": years, "duration_source": dsrc, "languages": lg, "entry_year": "2027-2028", "platform": "Studielink", "source": "course",
          "summary": f"{name}, Maastricht University; taught in {' and '.join({'en': 'English', 'nl': 'Dutch'}[x] for x in lg)}.",
          "application_requirements": []},
         [{"residency": "non-eea", "currency": "EUR", "tuition_annual": int(fee.group(2).replace(",", "")), "academic_year": "2027-2028", "source": "fees",
           "note": f"Institutional fee (generally for non-EU/EEA students): €{fee.group(2)} (2027/28)."},
          {"residency": "eu-eea", "currency": "EUR", "tuition_annual": int(fee.group(1).replace(",", "")), "academic_year": "2027-2028", "source": "fees",
           "note": f"Statutory fee (generally for EU/EEA students): €{fee.group(1)} (2027/28)."}],
         adm_all({k: thr for k in ["ib", "a-level", "us-hs", "cbse", "international-other"]}, "adm"))
    print("wrote", slug, years, lang.group(1), fee.group(2))

spec("nl-um", ORG, ["UM", "Universiteit Maastricht"], "public", "https://www.maastrichtuniversity.nl", ("nl", "Netherlands", "EUR"), ("nl-maastricht", "Maastricht"),
     {"main": first},
     [("non-eea", "Non-EU/EEA students", "Institutional tuition fee (generally for non-EU/EEA students).", "main"),
      ("eu-eea", "EU/EEA students", "Statutory tuition fee (generally for EU/EEA students).", "main")])
print("not added (no length on the pages read):", " ".join(skipped))
