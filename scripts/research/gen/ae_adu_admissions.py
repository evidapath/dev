# ae_adu_admissions.py : add entry requirements to every Abu Dhabi University programme file, each quoted
# from that programme's own page (source "course"): the numbered "General Requirements" list.
import glob, json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from newuni import PAGES, norm

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../../fact-checks/research/courses-2026-11/ae-adu")
done = skipped = 0
for f in sorted(glob.glob(os.path.join(ROOT, "*.json"))):
    d = json.load(open(f))
    page = d["sources"]["course"]["page"]
    t = re.sub(r"\s+", " ", (PAGES / f"{page}.txt").read_text(errors="replace"))
    m = re.search(r"General Requirements International Students (.*?)(?:\d Meet all General Requirements|Fees & Aid|Program Fees)", t)
    if not m:
        skipped += 1
        print("no requirements list:", os.path.basename(f))
        continue
    items = [s.strip() for s in re.split(r"(?:^| )\d (?=[A-Z])", m.group(1)) if s.strip()]
    direct = next((s for s in items if s.startswith("Direct admission")), None)
    eng = next((s for s in items if "English proficiency" in s), None)
    cert = next((s for s in items if s.startswith("Hold a recognized")), None)
    if not (direct and eng and cert):
        skipped += 1
        print("incomplete list:", os.path.basename(f), items[:3])
        continue
    extra = [s for s in items if s not in (direct, eng, cert)]
    quotes = d["sources"]["course"]["quotes"]
    for q in [cert, direct, eng] + extra:
        assert norm(q) in norm(t), q
        if q not in quotes:
            quotes.append(q)
    pcts = re.findall(r"(\d{2})% (Advanced|General) Track", direct)
    # General Track first: the engine reads the first percentage, so the higher (stricter) figure leads.
    order = sorted(pcts, key=lambda x: x[1] != "General")
    uae = ("UAE school certificate: direct admission with " + " or ".join(f"{p}% {tr} Track" for p, tr in order)
           + ". " + " ".join(extra)) if pcts else direct + " " + " ".join(extra)
    intl = ("ADU accepts an equivalent international qualification for direct admission but doesn't publish the conversion for your curriculum; ask ADU admissions. "
            + " ".join(s for s in extra if "%" not in s))
    english = {"test_name": "IELTS / TOEFL / approved alternatives", "source": "course", "min_score": eng.removeprefix("Meet English proficiency through ").rstrip("."), "notes": ""}
    rows = [{"curriculum": "uae-shs", "source": "course", "threshold": uae.strip(), "required_subjects": [], "tests": [], "english": english}]
    rows += [{"curriculum": c, "source": "course", "threshold": intl.strip(), "required_subjects": [], "tests": [], "english": english}
             for c in ["ib", "a-level", "us-hs", "cbse", "international-other"]]
    d["admissions"] = rows
    json.dump(d, open(f, "w"), indent=1, ensure_ascii=False)
    done += 1
print(f"ae-adu: admissions added to {done} programme files, {skipped} skipped")
