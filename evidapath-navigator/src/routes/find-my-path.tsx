import { useUniversitiesFn, useFxRatesFn, useScholarshipsFn, warmData } from "../lib/use-live-data";
import { buildPathways } from "../lib/pathways";
import {
  CURRICULA,
  GRADE_BANDS,
  A_LEVEL_GRADES,
  cleanGrade,
  exactBand,
  gradeKindFor,
  gradeLabel,
  isModestGrade,
  parseExact,
  studyLanguages,
  type GradeKind,
  currentCurriculum,
  parseLangs,
  withCurrent,
} from "../lib/curricula";
import { asksUkHome, offersSubject } from "../lib/decision-engine";
import { storedUkHome, storeUkHome } from "../lib/residence";
import { UkHomeCheckbox } from "../components/UkHomeCheckbox";
import { PathwayResults } from "../components/PathwayResults";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import {
  ArrowRight,
  ArrowLeft,
  Compass,
  Check,
  MapPin,
  GraduationCap,
  DollarSign,
  Globe,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { submitGhlForm } from "../lib/ghl";
import { AiFitPanel } from "../components/AiFitPanel";
import { addPendingSaves, useSaveUniversity } from "../lib/use-save-university";
import { Button } from "../components/ui/button";
import { SearchSelect } from "../components/SearchSelect";
import { type FxRates } from "../lib/fx.functions";
import { BUDGET_MAX, BUDGET_MIN } from "../lib/budget";
import { getProfile, upsertProfile } from "../lib/profile.functions";
import { useAuth } from "../components/AuthContext";
import { CounselingWaitlist } from "../components/CounselingWaitlist";
import { RequestUniversity } from "../components/RequestUniversity";
import type { Scholarship, University } from "../lib/mock-data";
import { DataStatus } from "../components/DataStatus";
import { canonicalLink, ogUrlMeta } from "../lib/seo";
import { BudgetInput } from "../components/BudgetInput";

export const Route = createFileRoute("/find-my-path")({
  // Hovering a link here starts loading the data (see warmData).
  loader: () => warmData(),
  head: () => ({
    meta: [
      { title: "Which Universities Fit My Grades and Budget? | EvidaPath" },
      {
        name: "description",
        content:
          "Answer 4 questions (curriculum, grades, subject, yearly budget) and see universities that fit, with costs and entry grades from official sources.",
      },
      { property: "og:title", content: "Which Universities Fit My Grades and Budget? | EvidaPath" },
      {
        property: "og:description",
        content:
          "Answer 4 questions (curriculum, grades, subject, yearly budget) and see universities that fit, with costs and entry grades from official sources.",
      },
      ogUrlMeta("/find-my-path"),
    ],
    links: [canonicalLink("/find-my-path")],
  }),
  component: FindMyPathPage,
});

interface IntakeAnswers {
  curriculum: string;
  gradeBand: string;
  subject: string;
  region: string;
  budget: string;
  citizenship: string;
  preferences: string;
  /** Languages the student can study in, e.g. "en,de". */
  languages: string;
  /** "1" when they've lived in the UK for the last 3 years (UK Home fees). */
  ukHome: string;
}

const STEPS = [
  { key: "curriculum", title: "Where are you studying now?", icon: Globe },
  { key: "gradeBand", title: "Your grades (predicted or final)", icon: GraduationCap },
  { key: "subject", title: "What do you want to study?", icon: Sparkles },
  { key: "region", title: "Where would you consider studying?", icon: MapPin },
  { key: "budget", title: "What can your family realistically spend?", icon: DollarSign },
  { key: "citizenship", title: "Citizenship / residency", icon: Compass },
  { key: "preferences", title: "Anything else? (optional)", icon: Check },
] as const;

const DEFAULTS: IntakeAnswers = {
  curriculum: "IB Diploma",
  gradeBand: "",
  subject: "Computer Science",
  region: "Open to anywhere",
  budget: "40000",
  citizenship: "",
  preferences: "",
  languages: "en",
  ukHome: "",
};

function FindMyPathPage() {
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<IntakeAnswers>(DEFAULTS);
  const [showResults, setShowResults] = useState(false);
  const [quick, setQuick] = useState(true);
  const [universities, setUniversities] = useState<University[]>([]);
  const [source, setSource] = useState<"sanity" | "mock" | null>(null);
  const [fx, setFx] = useState<FxRates | null>(null);
  const [scholarships, setScholarships] = useState<Scholarship[]>([]);
  // True when the results were opened straight from the student's saved profile.
  const [fromProfile, setFromProfile] = useState(false);
  // Signed-in students may jump straight to their results once their profile
  // loads; until then show a placeholder instead of flashing the form.
  const [profileChecked, setProfileChecked] = useState(false);
  const navigate = useNavigate();

  const fetchUniversities = useUniversitiesFn();
  const fetchFx = useFxRatesFn();
  const fetchScholarships = useScholarshipsFn();
  useEffect(() => {
    let active = true;
    fetchScholarships()
      .then((res) => active && setScholarships(res.scholarships))
      .catch(() => {});
    fetchUniversities().then((res) => {
      if (!active) return;
      setUniversities(res.universities);
      setSource(res.source);
    });
    fetchFx()
      .then((r) => active && setFx(r))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [fetchUniversities, fetchFx, fetchScholarships]);

  // Prefill from a saved profile so a returning (signed-in) student sees their
  // answers persist. Silently ignored when signed out (intake still works locally).
  const getProfileFn = useServerFn(getProfile);
  const upsertProfileFn = useServerFn(upsertProfile);
  useEffect(() => {
    let active = true;
    getProfileFn()
      .then((p) => {
        if (!active || !p) return;
        setAnswers((a) => ({
          ...a,
          curriculum: currentCurriculum(p.curriculum) ?? a.curriculum,
          gradeBand: p.grade_band ?? a.gradeBand,
          subject: p.intended_subject ?? a.subject,
          region: p.preferred_region ?? a.region,
          budget: p.annual_budget != null ? String(p.annual_budget) : a.budget,
          citizenship: p.citizenship ?? a.citizenship,
          preferences: p.preferences ?? a.preferences,
        }));
        // A student who already answered once goes straight to their results;
        // they can change any answer there instead of repeating every question.
        if (p.curriculum || p.intended_subject || p.annual_budget != null) {
          setShowResults(true);
          setFromProfile(true);
        }
      })
      .catch(() => {})
      .finally(() => active && setProfileChecked(true));
    return () => {
      active = false;
    };
  }, [getProfileFn]);

  // Moving between the form and the results starts at the top of the page.
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [showResults, quick]);

  // Save a pathway's university to the account; signed out, the student is sent
  // to sign up first and the save completes after (useSaveUniversity).
  const { user } = useAuth();
  const { savedIds, save } = useSaveUniversity();
  const saveUni = (u: University) => {
    save([{ id: u.id, name: u.name }], u.shortName).then(
      (ok) => ok && toast.success(`${u.shortName} saved to your path.`),
    );
  };

  // Bottom "Save my path" action: save ALL shown pathways. Signed in, they go to
  // the account with the profile, then the dashboard. Signed out, they're kept on
  // this device and the student goes to sign up; PendingSavesSync moves them into
  // the account once they're in.
  const saveMyPath = () => {
    const items = pathways.map((u) => ({ id: u.id, name: u.name }));
    if (!user) {
      addPendingSaves(items);
      navigate({ to: "/sign-in", search: { mode: "signup", redirect: "/dashboard" } });
      return;
    }
    saveProfile();
    save(items, "Your path").then((ok) => {
      if (ok)
        toast.success(
          `Saved ${items.length} universit${items.length === 1 ? "y" : "ies"} to your path.`,
        );
      navigate({ to: "/dashboard" });
    });
  };

  const set = (k: keyof IntakeAnswers, v: string) =>
    setAnswers((a) => {
      const next = { ...a, [k]: v };
      // A result in another curriculum's scale no longer applies: ask again.
      if (k === "curriculum") {
        const ex = parseExact(a.gradeBand);
        if (ex && ex.kind !== gradeKindFor(v)) next.gradeBand = "";
      }
      // Abitur students can study in German: tick it for them (they can untick).
      if (k === "curriculum" && /abitur/i.test(v) && !parseLangs(a.languages).includes("de"))
        next.languages = [...parseLangs(a.languages), "de"].join(",");
      return next;
    });

  // Languages aren't part of the saved profile; remember them on this device.
  useEffect(() => {
    try {
      const v = localStorage.getItem("evidapath.languages");
      if (v) setAnswers((a) => ({ ...a, languages: v }));
      if (storedUkHome()) setAnswers((a) => ({ ...a, ukHome: "1" }));
    } catch {
      /* storage unavailable */
    }
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem("evidapath.languages", answers.languages);
    } catch {
      /* storage unavailable */
    }
  }, [answers.languages]);

  // Persist the profile when the student finishes the intake. Best-effort:
  // signed-out users just don't persist (the results still render from session).
  const saveProfile = () => {
    const budget = Number(answers.budget);
    upsertProfileFn({
      data: {
        curriculum: answers.curriculum || null,
        grade_band: answers.gradeBand || null,
        intended_subject: answers.subject || null,
        preferred_region: answers.region || null,
        annual_budget: Number.isFinite(budget) ? budget : null,
        citizenship: answers.citizenship || null,
        preferences: answers.preferences || null,
      },
      // Best-effort (signed-out users just don't persist), but never swallow the
      // error silently — log it so a real failure is visible, not hidden.
    }).catch((err: Error) => console.error("[find-my-path] profile save failed:", err));
  };

  // A signed-in student finishing the questions for the first time is sent to the
  // EvidaPath team as an "Academic Readiness Profile" lead (the form that used to
  // live on /academic-readiness). Returning students with a saved profile aren't.
  const leadSent = useRef(false);
  const sendLead = () => {
    if (!user?.email || !profileChecked || fromProfile || leadSent.current) return;
    leadSent.current = true;
    submitGhlForm("academic-readiness-profile", "Academic Readiness Profile", {
      email: { label: "Email Address", value: user.email },
      curriculum: { label: "Curriculum", value: answers.curriculum },
      predicted_grade: { label: "Predicted Grade", value: answers.gradeBand },
      target_subject: { label: "Target Subject", value: answers.subject },
      preferred_region: { label: "Preferred Region", value: answers.region },
      annual_budget: { label: "Annual Budget (USD)", value: answers.budget },
      citizenship: { label: "Citizenship", value: answers.citizenship },
    }).catch((err: Error) => console.error("[find-my-path] lead submit failed:", err));
  };

  const next = () => {
    if (STEPS[step]!.key === "gradeBand" && !answers.gradeBand) {
      toast.error("Add your grades so we can match universities to them.");
      return;
    }
    if (step < STEPS.length - 1) setStep(step + 1);
    else {
      saveProfile();
      sendLead();
      setShowResults(true);
    }
  };
  const back = () => (step > 0 ? setStep(step - 1) : null);

  // Changing a filter on the results page updates the saved profile too, so the
  // student never has to answer the questions again. Debounced; signed-in only.
  useEffect(() => {
    if (!showResults || !user) return;
    const t = setTimeout(saveProfile, 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answers, showResults, user]);

  const countries = useMemo(
    () => Array.from(new Set(universities.map((u) => u.country))).sort(),
    [universities],
  );
  // Every language a programme in our data is taught in, so a student can say so.
  const languageOptions = useMemo(() => studyLanguages(universities), [universities]);

  // Results grouped the way a student reads them (see lib/pathways.ts): what fits
  // the budget first, then good matches that cost more with ways to close the gap.
  const budgetUsd = Number(answers.budget);
  const noBudgetLimit = !Number.isFinite(budgetUsd) || budgetUsd >= BUDGET_MAX;
  // Results follow the answers a moment behind the typing (useDeferredValue), and are only
  // recomputed when an input changes, so typing and sliders stay smooth.
  const q = useDeferredValue(answers);
  const qBudget = Number(q.budget);
  const qNoLimit = !Number.isFinite(qBudget) || qBudget >= BUDGET_MAX;
  const result = useMemo(
    () =>
      buildPathways({
        universities,
        scholarships,
        fx,
        region: q.region,
        input: {
          curriculum: q.curriculum,
          gradeBand: q.gradeBand,
          subject: q.subject,
          budgetUsd: qNoLimit ? BUDGET_MAX : qBudget,
          citizenship: q.citizenship,
          languages: parseLangs(q.languages),
          ukHome: q.ukHome === "1",
        },
      }),
    [universities, scholarships, fx, q, qNoLimit, qBudget],
  );
  const coveredAnywhere = useMemo(
    () => universities.some((u) => offersSubject(u, q.subject)),
    [universities, q.subject],
  );
  // "Save my path" saves what's realistic: within budget, plus probably-affordable.
  const pathways = [...result.groups.within, ...result.groups.unpriced].map((r) => r.u);

  if (user && !profileChecked) {
    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6" aria-busy="true">
        <div className="mx-auto h-8 w-56 rounded-lg bg-secondary/60 animate-pulse" />
        <div className="h-80 rounded-2xl bg-secondary/60 animate-pulse" />
      </div>
    );
  }

  if (showResults) {
    return (
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8 page-enter">
        <div className="space-y-3 max-w-2xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-semibold">
            <Compass className="w-3.5 h-3.5" />
            <span>Your pathways</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-display font-extrabold text-foreground">
            Your options
          </h1>
          <p className="text-sm text-muted-foreground">
            Real costs and requirements from official sources. Change a filter and results update
            instantly
            {fromProfile ? " — we'll remember it." : "."}
          </p>
          {source === "mock" && (
            <DataStatus level="illustrative">
              Live data is unavailable right now — these are sample figures, not real costs.
            </DataStatus>
          )}
        </div>

        <ResultsFilters
          answers={answers}
          set={set}
          countries={countries}
          languageOptions={languageOptions}
          onEditAll={() => {
            setShowResults(false);
            setQuick(false);
            setStep(0);
          }}
        />
        {!answers.gradeBand && (
          <p className="text-sm font-semibold text-bronze">
            Add your grades above so universities can be matched to them. Until then, no grade
            comparison is made.
          </p>
        )}
        {!noBudgetLimit && !fx && (
          <p className="text-xs text-bronze">
            Exchange rates are unavailable right now, so costs in other currencies can't be compared
            with your budget yet.
          </p>
        )}

        {/* EXPERIMENTAL: renders only for allow-listed accounts */}
        <AiFitPanel
          input={{
            curriculum: answers.curriculum,
            gradeBand: answers.gradeBand,
            subject: answers.subject,
            budgetUsd: noBudgetLimit ? BUDGET_MAX : budgetUsd,
            citizenship: answers.citizenship,
            languages: parseLangs(answers.languages),
            ukHome: answers.ukHome === "1",
          }}
        />

        {universities.length === 0 ? (
          <div className="space-y-3" aria-busy="true">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-36 rounded-2xl bg-secondary/60 animate-pulse" />
            ))}
          </div>
        ) : (
          <PathwayResults
            result={result}
            budgetUsd={budgetUsd}
            noBudgetLimit={noBudgetLimit}
            region={answers.region}
            subject={answers.subject}
            savedIds={savedIds}
            onSave={saveUni}
            subjectCovered={coveredAnywhere}
            modestGrades={isModestGrade(answers.gradeBand)}
          />
        )}

        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-4 border-t border-border">
          <Button
            variant="outline"
            className="border-border text-foreground"
            onClick={() => {
              setShowResults(false);
              setQuick(false);
              setStep(0);
            }}
          >
            <ArrowLeft className="w-4 h-4" /> Edit all answers
          </Button>
          <div className="flex flex-wrap justify-center gap-2">
            <Link to="/universities">
              <Button variant="outline" className="border-border text-foreground text-sm">
                Browse all universities
              </Button>
            </Link>
            <Button
              onClick={saveMyPath}
              className="bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-sm"
            >
              {user ? "Save my path" : "Save my path & sign in"} <ArrowRight className="w-4 h-4" />
            </Button>
          </div>
        </div>

        <RequestUniversity source="Find My Path results" />

        <div id="counseling" className="scroll-mt-24" />
        <CounselingWaitlist
          defaultEmail={user?.email}
          shortlist={universities.filter((u) => savedIds.has(u.id)).map((u) => u.name)}
          source="Find My Path results"
        />
      </div>
    );
  }

  // Quick mode (default): the four answers that matter most, on one screen.
  // Country, citizenship and preferences can be added from the results page.
  if (quick) {
    const QUICK = ["curriculum", "gradeBand", "subject", "budget"] as const;
    return (
      <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6 page-enter">
        <div className="text-center space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-semibold">
            <Compass className="w-3.5 h-3.5" />
            <span>Find My Path</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-display font-extrabold text-foreground">
            4 questions. Your options.
          </h1>
          <p className="text-sm text-muted-foreground">About 30 seconds.</p>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!answers.gradeBand) {
              toast.error("Add your grades so we can match universities to them.");
              document.getElementById("fmp-grade")?.focus();
              return;
            }
            saveProfile();
            sendLead();
            setShowResults(true);
          }}
          className="bg-card border border-border rounded-2xl p-6 sm:p-8 shadow-sm space-y-5"
        >
          {QUICK.map((k) => {
            const meta = STEPS.find((x) => x.key === k)!;
            const QIcon = meta.icon;
            return (
              <div key={k} className="space-y-1.5">
                <p className="text-sm font-semibold text-foreground flex items-center gap-2">
                  <QIcon className="w-4 h-4 text-primary" />
                  {meta.title}
                </p>
                <StepField stepKey={k} answers={answers} set={set} countries={countries} />
              </div>
            );
          })}
          <LanguageChips value={answers.languages} set={set} options={languageOptions} />
          <Button
            type="submit"
            className="w-full h-11 bg-primary hover:bg-primary/90 text-primary-foreground font-semibold"
          >
            Show my options <ArrowRight className="w-4 h-4" />
          </Button>
          <button
            type="button"
            onClick={() => setQuick(false)}
            className="block mx-auto text-xs font-semibold text-muted-foreground hover:text-primary"
          >
            Add country and citizenship too (better scholarship matches)
          </button>
        </form>
      </div>
    );
  }

  const Step = STEPS[step]!;
  const Icon = Step.icon;

  return (
    <div className="max-w-2xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="text-center space-y-3">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-semibold">
          <Compass className="w-3.5 h-3.5" />
          <span>Find My Path</span>
        </div>
        <h1 className="text-3xl sm:text-4xl font-display font-extrabold text-foreground">
          Tell us a little about yourself.
        </h1>
        <p className="text-sm text-muted-foreground">
          We'll show you where you stand and what looks realistic. Takes about 3 minutes.
        </p>
      </div>

      {/* Step indicator */}
      <div className="flex items-center justify-center gap-1.5">
        {STEPS.map((s, i) => (
          <button
            key={s.key}
            onClick={() => setStep(i)}
            className={`h-1.5 rounded-full transition-all ${
              i === step ? "w-8 bg-primary" : i < step ? "w-4 bg-primary/50" : "w-4 bg-border"
            }`}
            aria-label={`Step ${i + 1}`}
          />
        ))}
      </div>

      <div
        key={step}
        className="bg-card border border-border rounded-2xl p-6 sm:p-8 shadow-sm space-y-6 page-enter"
      >
        <div className="flex items-center gap-3 border-b border-border pb-4">
          <div className="w-9 h-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Icon className="w-4.5 h-4.5" />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Step {step + 1} of {STEPS.length}
            </p>
            <h2 className="font-display font-bold text-lg text-foreground">{Step.title}</h2>
          </div>
        </div>

        <StepField stepKey={Step.key} answers={answers} set={set} countries={countries} />

        <div className="flex items-center justify-between pt-2 border-t border-border">
          <Button
            variant="ghost"
            onClick={back}
            disabled={step === 0}
            className="text-muted-foreground"
          >
            <ArrowLeft className="w-4 h-4" /> Back
          </Button>
          <Button
            onClick={next}
            className="bg-primary hover:bg-primary/90 text-primary-foreground font-semibold"
          >
            {step === STEPS.length - 1 ? (
              <>
                Show My Options <ArrowRight className="w-4 h-4" />
              </>
            ) : (
              <>
                Continue <ArrowRight className="w-4 h-4" />
              </>
            )}
          </Button>
        </div>
      </div>

      <p className="text-center text-[11px] text-muted-foreground">
        Your answers stay on your device for this session. Sign in to save your path permanently.
      </p>
    </div>
  );
}

type SetAnswer = (k: keyof IntakeAnswers, v: string) => void;

const inputCls =
  "w-full h-10 px-3 rounded-lg border border-input bg-background text-sm text-foreground focus:outline-hidden focus:ring-2 focus:ring-primary";

const ANYWHERE = "Open to anywhere";

// Countries come from the live university data, so every country we cover is
// offered. Type to filter, then pick.
function RegionSelect({
  value,
  set,
  countries,
}: {
  value: string;
  set: SetAnswer;
  countries: string[];
}) {
  const list = value === ANYWHERE || countries.includes(value) ? countries : [...countries, value];
  return (
    <SearchSelect
      aria-label="Country"
      options={[ANYWHERE, ...list].map((c) => ({ value: c, label: c, keywords: [c] }))}
      value={value || ANYWHERE}
      onChange={(v) => set("region", v)}
      searchPlaceholder="Type a country…"
      className={inputCls}
    />
  );
}

function BudgetSlider({ value, set }: { value: string; set: SetAnswer }) {
  return (
    <BudgetInput usd={Number(value)} onChange={(v) => set("budget", String(v))} id="fmp-budget" />
  );
}

function ResultsFilters({
  answers,
  set,
  countries,
  languageOptions,
  onEditAll,
}: {
  answers: IntakeAnswers;
  set: SetAnswer;
  countries: string[];
  languageOptions: [string, string][];
  onEditAll: () => void;
}) {
  // On phones the filters fold into one line so the results start on screen one.
  const [open, setOpen] = useState(false);
  const budget = Number(answers.budget);
  const summary = [
    answers.subject || "Any subject",
    answers.gradeBand ? gradeLabel(answers.gradeBand) : "No grades yet",
    budget >= BUDGET_MAX ? "No budget limit" : `$${Math.round(budget / 1000)}k/yr`,
    answers.region === "Open to anywhere" ? "Anywhere" : answers.region,
  ].join(" · ");
  return (
    <div className="bg-card border border-border rounded-2xl shadow-xs">
      {/* Folded to one line so the results start near the top; open to change answers. */}
      <button
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-3 px-4 sm:px-5 py-3 text-left"
      >
        <span className="min-w-0">
          <span className="block text-[10px] uppercase tracking-wider font-semibold text-muted-foreground">
            Your answers
          </span>
          <span className="block text-sm font-semibold text-foreground truncate">{summary}</span>
        </span>
        <span className="inline-flex items-center h-8 px-3 rounded-lg border border-border text-xs font-semibold text-primary shrink-0">
          {open ? "Done" : "Change"}
        </span>
      </button>
      <div className={`${open ? "block" : "hidden"} p-5 space-y-4 border-t border-border`}>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="space-y-2">
            <label className="text-xs font-semibold uppercase text-muted-foreground">Country</label>
            <RegionSelect value={answers.region} set={set} countries={countries} />
          </div>
          <div className="space-y-2">
            <label className="text-xs font-semibold uppercase text-muted-foreground">Subject</label>
            <input
              type="text"
              placeholder="e.g. Economics (leave empty for any)"
              value={answers.subject}
              onChange={(e) => set("subject", e.target.value)}
              className={inputCls}
            />
          </div>
          <BudgetSlider value={answers.budget} set={set} />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="space-y-2">
            <label className="text-xs font-semibold uppercase text-muted-foreground">
              Curriculum
            </label>
            <StepField stepKey="curriculum" answers={answers} set={set} countries={countries} />
          </div>
          <div className="space-y-2 sm:col-span-2">
            <p className="text-xs font-semibold uppercase text-muted-foreground">Your grades</p>
            <GradeField answers={answers} set={set} />
          </div>
        </div>
        <LanguageChips value={answers.languages} set={set} options={languageOptions} />
        <button onClick={onEditAll} className="text-xs font-semibold text-primary hover:underline">
          Edit all my answers (citizenship, preferences…)
        </button>
      </div>
    </div>
  );
}

function LanguageChips({
  value,
  set,
  options,
}: {
  value: string;
  set: SetAnswer;
  options: [string, string][];
}) {
  const chosen = parseLangs(value);
  const toggle = (code: string) => {
    if (code === "en") return; // English is always assumed
    const next = chosen.includes(code) ? chosen.filter((c) => c !== code) : [...chosen, code];
    set("languages", next.join(","));
  };
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-semibold uppercase text-muted-foreground">I can study in</p>
      <div className="flex flex-wrap gap-1.5">
        {options.map(([code, label]) => {
          const on = code === "en" || chosen.includes(code);
          return (
            <button
              key={code}
              type="button"
              onClick={() => toggle(code)}
              aria-pressed={on}
              disabled={code === "en"}
              className={`px-3 py-1 rounded-full text-xs font-medium border transition-colors ${
                on
                  ? "bg-primary/10 text-primary border-primary/40"
                  : "bg-card text-muted-foreground border-border hover:text-foreground"
              } disabled:opacity-100`}
            >
              {on ? "✓ " : ""}
              {label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function StepField({
  stepKey,
  answers,
  set,
  countries,
}: {
  stepKey: string;
  answers: IntakeAnswers;
  set: SetAnswer;
  countries: string[];
}) {
  switch (stepKey) {
    case "curriculum":
      return (
        <select
          value={answers.curriculum}
          onChange={(e) => set("curriculum", e.target.value)}
          className={inputCls}
        >
          {withCurrent(CURRICULA, answers.curriculum).map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      );
    case "gradeBand":
      return <GradeField answers={answers} set={set} />;
    case "subject":
      return (
        <input
          type="text"
          placeholder="e.g. Computer Science, Economics, Aerospace"
          value={answers.subject}
          onChange={(e) => set("subject", e.target.value)}
          className={inputCls}
        />
      );
    case "region":
      return <RegionSelect value={answers.region} set={set} countries={countries} />;
    case "budget":
      return <BudgetSlider value={answers.budget} set={set} />;
    case "citizenship":
      return (
        <>
          <input
            type="text"
            placeholder="e.g. UAE, India, UK, Canada (used for tuition/eligibility modeling)"
            value={answers.citizenship}
            onChange={(e) => set("citizenship", e.target.value)}
            className={inputCls}
          />
          {asksUkHome(answers.citizenship) && (
            <UkHomeCheckbox
              checked={answers.ukHome === "1"}
              onChange={(v) => {
                set("ukHome", v ? "1" : "");
                storeUkHome(v);
              }}
            />
          )}
        </>
      );
    case "preferences":
      return (
        <textarea
          placeholder="City/campus preference, language, degree length, anything else…"
          value={answers.preferences}
          onChange={(e) => set("preferences", e.target.value)}
          rows={4}
          className="w-full px-3 py-2 rounded-lg border border-input bg-background text-sm text-foreground focus:outline-hidden focus:ring-2 focus:ring-primary"
        />
      );
    default:
      return null;
  }
}

const GRADE_INPUT: Record<
  Exclude<GradeKind, "alevel">,
  { label: string; placeholder: string; step: string; min: number; max: number; hint: string }
> = {
  ib: {
    label: "Predicted IB Diploma total",
    placeholder: "e.g. 36",
    step: "1",
    min: 1,
    max: 45,
    hint: "Out of 45, including TOK/EE points.",
  },
  gpa: {
    label: "Unweighted GPA",
    placeholder: "e.g. 3.7",
    step: "0.01",
    min: 0,
    max: 4,
    hint: "On a 4.0 scale, without AP/honours weighting.",
  },
  percent: {
    label: "Overall percentage",
    placeholder: "e.g. 88",
    step: "0.1",
    min: 0,
    max: 100,
    hint: "Your overall (or predicted) final-year average.",
  },
  abitur: {
    label: "Abitur grade (Durchschnittsnote)",
    placeholder: "e.g. 1.7",
    step: "0.1",
    min: 1,
    max: 4,
    hint: "1.0 is the best grade.",
  },
};

// The student's actual (or predicted) result, in their curriculum's own scale,
// so it's compared number for number with each university's published
// requirement. A range is still possible for students who don't know yet.
function GradeField({ answers, set }: { answers: IntakeAnswers; set: SetAnswer }) {
  const kind = gradeKindFor(answers.curriculum);
  const exact = parseExact(answers.gradeBand);
  const current = exact && exact.kind === kind ? exact.value : "";
  const [draft, setDraft] = useState(current);
  const [useBand, setUseBand] = useState(!!answers.gradeBand && !exact);
  // A-level picks, kept while only some of the three are chosen.
  const split = (v: string) => {
    const g = v.match(/A\*|[A-E]/g) ?? [];
    return [g[0] ?? "", g[1] ?? "", g[2] ?? ""];
  };
  const [alPicks, setAlPicks] = useState<string[]>(() => split(current));
  useEffect(() => {
    if (current || kind !== "alevel") setAlPicks(split(current));
  }, [current, kind]);
  // Follow a saved or changed value, but keep what's being typed when it's invalid.
  useEffect(() => {
    if (current) setDraft(current);
  }, [current]);
  useEffect(() => {
    setDraft(current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);
  const commit = (raw: string) => {
    setDraft(raw);
    const v = cleanGrade(kind, raw);
    set("gradeBand", v ? exactBand(kind, v) : "");
  };

  if (useBand)
    return (
      <div className="space-y-1.5">
        <select
          id="fmp-grade"
          value={answers.gradeBand}
          onChange={(e) => set("gradeBand", e.target.value)}
          className={inputCls}
        >
          <option value="">Pick a range…</option>
          {withCurrent(GRADE_BANDS, answers.gradeBand)
            .filter(Boolean)
            .map((g) => (
              <option key={g}>{g}</option>
            ))}
        </select>
        <button
          type="button"
          onClick={() => {
            setUseBand(false);
            set("gradeBand", "");
          }}
          className="text-xs font-semibold text-primary hover:underline"
        >
          Enter my exact grades instead (more accurate)
        </button>
      </div>
    );

  const al = kind === "alevel" ? alPicks : [];
  return (
    <div className="space-y-1.5">
      {kind === "alevel" ? (
        <div
          className="flex items-center gap-2"
          role="group"
          aria-label="Best three A-level grades"
        >
          {[0, 1, 2].map((i) => (
            <select
              key={i}
              id={i === 0 ? "fmp-grade" : undefined}
              aria-label={`A-level grade ${i + 1}`}
              value={al[i] ?? ""}
              onChange={(e) => {
                const g = [...alPicks];
                g[i] = e.target.value;
                setAlPicks(g);
                // Highest first, the way offers are written (A*AA, not AA*A).
                const sorted = g.every(Boolean)
                  ? [...g].sort(
                      (x, y) =>
                        A_LEVEL_GRADES.indexOf(x as (typeof A_LEVEL_GRADES)[number]) -
                        A_LEVEL_GRADES.indexOf(y as (typeof A_LEVEL_GRADES)[number]),
                    )
                  : g;
                if (sorted.every(Boolean)) commit(sorted.join(""));
                else if (answers.gradeBand) set("gradeBand", "");
              }}
              className={`${inputCls} w-20! shrink-0`}
            >
              <option value="">–</option>
              {A_LEVEL_GRADES.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          ))}
          <span className="text-xs text-muted-foreground">Your best three (predicted)</span>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <input
            id="fmp-grade"
            type="number"
            inputMode="decimal"
            aria-label={GRADE_INPUT[kind].label}
            placeholder={GRADE_INPUT[kind].placeholder}
            step={GRADE_INPUT[kind].step}
            min={GRADE_INPUT[kind].min}
            max={GRADE_INPUT[kind].max}
            value={draft}
            onChange={(e) => commit(e.target.value)}
            className={`${inputCls} max-w-40`}
          />
          <span className="text-xs text-muted-foreground">
            {GRADE_INPUT[kind].label}. {GRADE_INPUT[kind].hint}
          </span>
        </div>
      )}
      {draft && !answers.gradeBand && kind !== "alevel" && (
        <p className="text-xs text-destructive">
          Enter a number between {GRADE_INPUT[kind].min} and {GRADE_INPUT[kind].max}.
        </p>
      )}
      <button
        type="button"
        onClick={() => setUseBand(true)}
        className="text-xs font-semibold text-muted-foreground hover:text-primary"
      >
        Not sure yet? Pick a range instead
      </button>
    </div>
  );
}
