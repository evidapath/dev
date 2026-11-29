"""Radboud University: every bachelor's programme with English pages for its fees (written 2026-11-29).

Programme list: ru.nl/en/education/bachelors/overview?page=0..4 (52 entries). Per programme, quoted from its
own pages on ru.nl:
  - main page factsheet: "Main language English Study duration 3 years (180 EC) ... Degree Bachelor of Science
    Faculty Faculty of ...";
  - /tuition: "Academic year 2027 - 2028 Statutory tuition fee €2,771.00 Institutional tuition fee EEA ...
    Institutional tuition fee non-EEA €17,701.00*" with "* The institutional tuition fees are still subject to change.";
  - /admission-and-application: eligibility sentences (quoted into the entry row) and the English requirement.
Maths-test sentences carry percentages of a maths test, so they are not put into the entry row text (the
decision engine would read them as an overall grade). Programmes without English fee pages are listed.
  python3 -I scripts/research/gen/nl_ru.py
"""
import hashlib, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from newuni import src, spec, prog, adm_all, PAGES, slugify
from us_fields import field_for

ORG = "Radboud University"
BASE = "https://www.ru.nl/en/education/bachelors/"
SLUGS = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "nl_ru_slugs.txt")).read().split()


def pid(url):
    return hashlib.sha1(url.encode()).hexdigest()[:12]


def text(url):
    p = PAGES / f"{pid(url)}.txt"
    return re.sub(r"\s+", " ", p.read_text(errors="replace")) if p.exists() else ""


first, skipped, done = None, [], set()
for slug in SLUGS:
    b = BASE + slug
    m, f, a = text(b), text(b + "/tuition"), text(b + "/admission-and-application")
    fs = re.search(r"Main language ((?:English|Dutch)(?: \(\d+%\))?(?:,? (?:and )?(?:English|Dutch)(?: \(\d+%\))?)?) Study duration (\d) years \(\d+ EC\)", m)
    deg = re.search(r"Degree (Bachelor of (?:Science|Arts|Laws))", m)
    fac = re.search(r"Faculty (Faculty of [A-Z][A-Za-z ,&]+?|Radboud [A-Z][A-Za-z ]+?|Nijmegen School of Management) CROHO", m)
    fee = re.search(r"Academic year 2027 - 2028 Statutory tuition fee €([\d,]+)\.00 Institutional tuition fee EEA €([\d,]+)\.00\* "
                    r"Institutional tuition fee non-EEA €([\d,]+)\.00\*", f)
    name = re.search(r"^(.*?) \| Radboud University", m)
    if not (fs and fee and name and "change" in f):
        skipped.append(slug); continue
    name = name.group(1).strip()
    if name in done:
        skipped.append(slug); continue
    done.add(name)
    years = int(fs.group(2))
    lang = [c for w, c in (("English", "en"), ("Dutch", "nl")) if w in fs.group(1)]
    M = src(pid(b), f"{name} | Radboud University", ORG,
            [f"{name} | Radboud University", fs.group(0)] + (["Houtlaan 4 6525 XZ Nijmegen"] if "Houtlaan 4 6525 XZ Nijmegen" in m else []) + ([deg.group(0)] if deg else []) + ([fac.group(0)] if fac else []))
    F = src(pid(b + "/tuition"), f"Tuition: {name} | Radboud University", ORG,
            [fee.group(0), "The institutional tuition fees are still subject to change."])
    keep = []
    for pat in [r"If the level of your previous education is assessed as sufficient, you are considered admissible\.",
                r"Diploma-specific requirements To see whether you may be admissible, please fill out the Eligibility Check form[^.]*\.",
                r"(?<=\. )[A-Z][^.%]{0,200}(?:numerus fixus|selection procedure)[^.%]{0,150}\."]:
        mm = re.search(pat, a)
        if mm and mm.group(0) not in keep:
            keep.append(mm.group(0).strip())
    eng = re.search(r"TOEFL iBT certificate with a total score of at least (\d+), and all four sub-scores at least (\d+); "
                    r"IELTS Academic test certificate with an overall score of at least ([\d.]+), and all four sub-scores at least ([\d.]+)\.", a)
    srcs = {"course": M, "fees": F}
    if keep or eng:
        srcs["adm"] = src(pid(b + "/admission-and-application"), f"Admission and application: {name} | Radboud University", ORG,
                          keep + ([eng.group(0)] if eng else []))
    if first is None:
        first = M
    thr = (f"{name}: Radboud publishes no minimum grade for your curriculum on this page. It says: " + " ".join(keep)) if keep else \
        f"{name}: no diploma or grade rule could be read from the admission page text."
    english = {"test_name": "TOEFL iBT / IELTS Academic", "source": "adm",
               "min_score": f"TOEFL iBT {eng.group(1)} (each part {eng.group(2)}); IELTS Academic {eng.group(3)} (each part {eng.group(4)}).",
               "notes": "TOEFL Home Edition and IELTS Online are not accepted."} if eng else None
    prog("nl-ru", f"bachelor-{slugify(name)}", srcs,
         {"name": name, "degree_type": {"Bachelor of Science": "BSc", "Bachelor of Arts": "BA", "Bachelor of Laws": "LLB"}.get(deg.group(1), "Bachelor") if deg else "Bachelor",
          "field": field_for(name), "faculty": fac.group(1) if fac else "", "duration_years": years, "duration_source": "course", "languages": lang,
          "entry_year": "2027-2028", "platform": "Studielink", "source": "course",
          "summary": f"{name}, Radboud University; study duration {years} years.", "application_requirements": []},
         [{"residency": "non-eea", "currency": "EUR", "tuition_annual": int(fee.group(3).replace(",", "")), "academic_year": "2027-2028", "source": "fees",
           "note": f"Institutional tuition fee non-EEA: €{fee.group(3)} (2027-2028; Radboud says institutional fees are still subject to change)."},
          {"residency": "eu-eea", "currency": "EUR", "tuition_annual": int(fee.group(1).replace(",", "")), "academic_year": "2027-2028", "source": "fees",
           "note": f"Statutory tuition fee: €{fee.group(1)} (2027-2028)."}],
         adm_all({k: thr for k in ["ib", "a-level", "us-hs", "cbse", "international-other"]}, "adm" if "adm" in srcs else "course", english=english))
    print("wrote", slug, years, "/".join(lang), fee.group(3))

spec("nl-ru", ORG, ["Radboud Universiteit", "Radboud University Nijmegen"], "public", "https://www.ru.nl", ("nl", "Netherlands", "EUR"), ("nl-nijmegen", "Nijmegen"),
     {"main": first},
     [("non-eea", "Non-EU/EEA students", "Institutional tuition fee for non-EEA students.", "main"),
      ("eu-eea", "EU/EEA students", "Statutory tuition fee.", "main")])
print("not added (no English fee page, or a duplicate entry):", " ".join(skipped))
