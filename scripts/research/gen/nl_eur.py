"""Erasmus University Rotterdam: every English-taught bachelor's programme (written 2026-11-29).

Programme list: eur.nl/en/education/bachelor/overview?page=0..4 (28 programmes; the 14 Dutch-taught ones
have only an empty English template, so they are listed as not added). Per programme, quoted from its own
pages on eur.nl:
  - /facts-figures: degree, "Duration N years", "Instruction language English", and the fee block
    "Annual tuition fees (2027-2028)** €2.771 (Statutory fee ...) ... €14.700 (Institutional fee: non-EEA students)";
  - /admission: the diploma rule, maths and selection sentences (quoted verbatim into the entry row) and the
    English test table.
  python3 -I scripts/research/gen/nl_eur.py
"""
import hashlib, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from newuni import src, spec, prog, adm_all, PAGES, slugify
from us_fields import field_for

ORG = "Erasmus University Rotterdam"
SLUGS = ["bachelor-international-business-administration", "bachelor-philosophy-specific-discipline",
         "double-bachelor-bsc2-econometrics-and-economics", "double-bachelor-econometrics-and-philosophy-econometrics",
         "double-bachelor-economics-and-philosophy-economics", "dual-degree-arts-and-sciences",
         "international-bachelor-arts-and-culture-studies", "international-bachelor-communication-and-media",
         "international-bachelor-econometrics-and-operations-research", "international-bachelor-economics-and-business-economics",
         "international-bachelor-history", "international-bachelor-psychology", "liberal-arts-and-sciences",
         "management-international-social-challenges", "nanobiology"]


def pid(url):
    return hashlib.sha1(url.encode()).hexdigest()[:12]


def text(page):
    return re.sub(r"\s+", " ", (PAGES / f"{page}.txt").read_text(errors="replace"))


def money(s):
    return int(s.replace(".", "").replace(",", ""))


first = None
for slug in SLUGS:
    fp = pid(f"https://www.eur.nl/en/bachelor/{slug}/facts-figures")
    ap = pid(f"https://www.eur.nl/en/bachelor/{slug}/admission")
    t = text(fp)
    title = re.match(r"Facts & Figures for Bachelor (.*?) \| Erasmus University Rotterdam", t).group(1)
    name = re.sub(r"^(?:Bachelor |International Bachelor (?:in )?)", "", title).strip()
    deg = re.search(r"Degree (BA, BSc|BSc|BA|LLB) Duration (\d) years", t)
    lang = re.search(r"Instruction language (English|Dutch)", t)
    fee = re.search(r"(Annual tuition fees \(2027-2028\)\*{0,2} €([\d.]+) \(Statutory fee: Dutch / EEA students\) "
                    r"€([\d.]+) \(Institutional fee: Dutch / EEA students\) €([\d.]+) \(Institutional fee: non-EEA students\))", t)
    fac = re.search(r"(Faculty [^*]*?) Location", t)
    if not (deg and lang and fee) or lang.group(1) != "English":
        print("skip", slug, bool(deg), lang and lang.group(1), bool(fee)); continue
    years = int(deg.group(2))
    quotes = [f"Facts & Figures for Bachelor {title} | Erasmus University Rotterdam",
              deg.group(0), f"Instruction language {lang.group(1)}", fee.group(1)]
    if fac: quotes.append(fac.group(1))
    F = src(fp, f"Facts & Figures for Bachelor {title} | Erasmus University Rotterdam", ORG, quotes)
    if first is None:
        first = F
    a = text(ap)
    keep = []
    for pat in [r"As a rule, you are eligible to apply for our bachelor's programme[^.]*\.",
                r"[^.]*numer[ua]s[- ]fixus[^.]*\.", r"[^.]*selection points[^.]*\.", r"The selection points are based on[^.]*\.",
                r"You must also meet the minimum English and Mathematics requirements[^.]*\.",
                r"Mathematics should be studied up to and including the final year of secondary school\.",
                r"To qualify you need: Mathematics[^.]*?\d\.\d(?: or mathematics B minimum score \d\.\d)?",
                r"[^.]*selection (?:process|procedure)[^.]*\."]:
        m = re.search(pat, a)
        if m and m.group(0).strip() not in keep and len(m.group(0)) < 400:
            keep.append(m.group(0).strip())
    eng = re.search(r"(TOEFL iBT \(code: \d+\) [\d.]+ \(\d+ in old format\) [\d.]+ \(\d+ in old format\) IELTS \(we do not accept IELTS online\) [\d.]+ [\d.]+)", a)
    A = src(ap, f"Admission: {title} | Erasmus University Rotterdam", ORG, keep + ([eng.group(1)] if eng else []))
    english = None
    if eng:
        nums = re.findall(r"\d+\.\d", eng.group(1).split("online)")[1])
        toefl = re.search(r"\) ([\d.]+) \((\d+) in old format\) ([\d.]+) \((\d+) in old format\)", eng.group(1))
        english = {"test_name": "IELTS Academic / TOEFL iBT", "source": "adm",
                   "min_score": f"IELTS {nums[0]} overall ({nums[1]} per part); TOEFL iBT {toefl.group(1)} ({toefl.group(2)} in the old format), {toefl.group(3)} per part.",
                   "notes": "Other routes (e.g. English-taught diplomas) are listed on the admission page."}
    thr = (f"{name}: Erasmus publishes no minimum grade for your curriculum on this page. It says: " + " ".join(keep)) if keep else \
          f"{name}: no diploma or grade rule could be read from the admission page text."
    s = slugify(name)
    prog("nl-eur", f"bachelor-{s}", {"course": F, "adm": A},
         {"name": name, "degree_type": deg.group(1).replace("BA, BSc", "BA/BSc"), "field": field_for(name), "faculty": fac.group(1).removeprefix("Faculty ").strip() if fac else "",
          "duration_years": years, "duration_source": "course", "languages": ["en"], "entry_year": "2027-2028", "platform": "Studielink", "source": "course",
          "summary": f"{deg.group(1).replace('BA, BSc', 'BA/BSc')} {name}, Erasmus University Rotterdam; {years} years, taught in English.", "application_requirements": []},
         [{"residency": "non-eea", "currency": "EUR", "tuition_annual": money(fee.group(4)), "academic_year": "2027-2028", "source": "course",
           "note": f"Institutional fee for non-EEA students: €{fee.group(4)} (2027-2028)."},
          {"residency": "eu-eea", "currency": "EUR", "tuition_annual": money(fee.group(2)), "academic_year": "2027-2028", "source": "course",
           "note": f"Statutory fee for Dutch/EEA students: €{fee.group(2)} (2027-2028)."}],
         adm_all({c: thr for c in ["ib", "a-level", "us-hs", "cbse", "international-other"]}, "adm", english=english))
    print("wrote", s, years, fee.group(4))

spec("nl-eur", ORG, ["EUR", "Erasmus Universiteit Rotterdam"], "public", "https://www.eur.nl", ("nl", "Netherlands", "EUR"), ("nl-rotterdam", "Rotterdam"),
     {"main": first},
     [("non-eea", "Non-EU/EEA students", "Institutional tuition fee for non-EEA students.", "main"),
      ("eu-eea", "EU/EEA students", "Statutory tuition fee for Dutch/EEA students (first bachelor's).", "main")])
