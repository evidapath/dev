"""Université Grenoble Alpes (THE #115 =): every licence in the UGA "Catalogue des formations" licence list whose own
page states "Durée 3 ans" with entry at "Bac" (written 2026-11-29; list in fr_uga_urls.txt). Third-year-only
entries (Bac +2 entry, "Durée 1 an") are left out. Fees: "UGA Tuition and Fees for the 2026–2027 Academic Year"
(Bachelor's degree: national rate 178 €, differentiated rate €2,902 for most non-EU students).
  python3 -I scripts/research/gen/fr_uga.py
"""
import os, re, sys, hashlib
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from newuni import src, spec, prog, slugify, PAGES
from us_fields import field_for

ORG = "Université Grenoble Alpes"
FEE = src("c23869f48a9f", "The amount of the enrollment fees at the Université Grenoble Alpes", ORG,
          ["UGA Tuition and Fees for the 2026–2027 Academic Year",
           "Health-Specific Access Pathway (PASS) Second and third years of medical, pharmacy, and midwifery programs 178 € 167 € (*) €2,902",
           "Differentiated tuition fees These higher fees are generally paid by students enrolled in bachelor’s and master’s programs who are not citizens of the European Union",
           "Université Grenoble Alpes 621 Avenue Centrale 38400 Saint-Martin-d'Hères France"])
FR = {"arts du spectacle": "Performing Arts", "chimie": "Chemistry", "droit": "Law", "économie": "Economics", "gestion": "Business", "géographie": "Geography",
      "histoire de l'art": "Art History", "histoire": "History", "informatique": "Computer Science", "mathématiques": "Mathematics", "physique": "Physics",
      "sciences de la vie": "Biology", "sciences de la terre": "Earth Sciences", "psychologie": "Psychology", "sociologie": "Sociology", "philosophie": "Philosophy",
      "lettres": "Literature", "langues": "Languages", "llcer": "Languages", "lea": "Languages", "sciences du langage": "Linguistics", "information-communication": "Media and Communication",
      "information et communication": "Media and Communication", "staps": "Sport Science", "sciences politiques": "Politics", "science politique": "Politics",
      "sciences sociales": "Sociology", "administration": "Public Administration", "électronique": "Electrical and Electronic Engineering", "mécanique": "Mechanical Engineering",
      "sciences pour l'ingénieur": "Engineering", "musicologie": "Music", "plastiques": "Art", "sciences de l'éducation": "Education", "miashs": "Mathematics"}
first, seen = None, set()
for u in open(os.path.join(os.path.dirname(__file__), "fr_uga_urls.txt")).read().split():
    pid = hashlib.sha1(u.encode()).hexdigest()[:12]
    t = re.sub(r"\s+", " ", (PAGES / f"{pid}.txt").read_text(errors="replace"))
    m = re.search(r"Niveau d'étude visé Bac \+3 (?:ECTS \d+ crédits )?Durée 3 ans Composante (.+?) Langue\(s\) d'enseignement (\w+)", t)
    e = re.search(r"Niveau d'entrée Bac ", t)
    if not m or not e or " - UGA" not in t[:200]:
        print("skip", u.rsplit("/", 1)[1]); continue
    name = t[: t.index(" - UGA")].strip()
    lang = {"Français": "fr", "Anglais": "en", "Allemand": "de"}.get(m.group(2), "fr")
    C = src(pid, f"{name} | UGA Catalogue des formations", ORG, [f"{name} - UGA - Catalogue des formations", m.group(0), "Niveau d'entrée Bac "] + (["Programme 2027-2028"] if "Programme 2027-2028" in t else []))
    if first is None:
        first = True
        spec("fr-uga", ORG, ["UGA", "Grenoble Alpes University", "University of Grenoble Alpes"], "public", "https://www.univ-grenoble-alpes.fr",
             ("fr", "France", "EUR"), ("fr-grenoble", "Grenoble"), {"main": FEE, "fees": FEE},
             [("international", "Non-EU students (differentiated fees)", "UGA differentiated tuition for bachelor's degrees, 2026-2027.", "fees")])
    low = name.lower()
    field = next((v for k, v in FR.items() if k in low), field_for(name))
    slug = slugify(re.sub(r"(?i)^licence ", "", name).replace("é", "e").replace("è", "e").replace("ç", "c"))[:70].rstrip("-")
    if slug in seen:
        continue
    seen.add(slug)
    prog("fr-uga", slug, {"course": C, "fees": FEE},
         {"name": name, "degree_type": "Licence (Bachelor)", "field": field, "faculty": m.group(1).strip(), "duration_years": 3, "duration_source": "course",
          "languages": [lang], "entry_year": "2027-2028" if "Programme 2027-2028" in t else "2026-2027", "platform": "", "source": "course",
          "summary": f"{name}, {m.group(1).strip()}, Université Grenoble Alpes; 3 years (Bac +3), taught in {m.group(2)}.", "application_requirements": []},
         [{"residency": "international", "currency": "EUR", "tuition_annual": 2902, "academic_year": "2026-2027", "source": "fees",
           "note": "Bachelor's degree, 2026-2027: differentiated rate €2,902 for most non-EU students; national rate 178 € (EU/EEA and others not subject to differentiated fees)."}], [])
print("fr-uga", len(seen))
