# cz_cuni_admissions.py : add entry requirements to every Charles University programme file, quoting the
# start of that programme's own "Description of verification and evaluation criteria" section verbatim.
import glob, json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from newuni import PAGES, norm

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "../../../fact-checks/research/courses-2026-11/cz-cuni")
done = 0
for f in sorted(glob.glob(os.path.join(ROOT, "*.json"))):
    d = json.load(open(f))
    page = d["sources"]["course"]["page"]
    t = re.sub(r"\s+", " ", (PAGES / f"{page}.txt").read_text(errors="replace"))
    m = re.search(r"Description of verification and evaluation criteria shrink expand (.*?)(?= [A-Z][a-z]+(?: [a-z]+){0,6} shrink expand|$)", t)
    if not m:
        print("no criteria section:", d["slug"]); continue
    sents = re.split(r"(?<=[.;])\s+", m.group(1))
    out = ""
    for s in sents:
        if len(out) + len(s) > 450 and out:
            break
        out = (out + " " + s).strip()
    assert norm(out) in norm(t)
    if out not in d["sources"]["course"]["quotes"]:
        d["sources"]["course"]["quotes"].append(out)
    thr = "Charles University publishes no minimum school grade for this programme. Its admission procedure says: " + out
    d["admissions"] = [{"curriculum": c, "source": "course", "threshold": thr, "required_subjects": [], "tests": []}
                       for c in ["ib", "a-level", "us-hs", "cbse", "international-other"]]
    json.dump(d, open(f, "w"), indent=1, ensure_ascii=False)
    done += 1
print("cz-cuni: admissions added to", done)
