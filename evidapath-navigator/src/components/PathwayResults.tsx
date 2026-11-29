import { useEffect, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  BadgeCheck,
  CalendarDays,
  Check,
  ChevronDown,
  LayoutGrid,
  List,
  Gem,
  Globe2,
  GraduationCap,
  Save,
  Sparkles,
  Trophy,
  Wallet,
} from "lucide-react";
import type { PathwayGroup, PathwayResult, PathwayRow } from "../lib/pathways";
import { fmtDate, gradeMatch as gradeMatchOf, type DecisionAnalysis } from "../lib/decision-engine";
import { LocalAmount } from "./LocalAmount";
import {
  costAnswer,
  entryAnswer,
  money,
  TONE_CLASS,
  verdictFor,
  type Answer,
  type Tone,
} from "../lib/verdict";
import type { University } from "../lib/mock-data";
import { CostBar } from "./CostBar";
import { CostSplit } from "./CostSplit";
import { Illustration } from "./Illustration";

// Find My Path results, built for a quick read: a top-3 strip, then compact
// cards (verdict + tags + cost bar). Everything else is behind "Why?".

const HEADLINE_TONE: Record<Tone, string> = {
  good: "text-primary",
  warn: "text-bronze",
  bad: "text-destructive",
  neutral: "text-foreground",
};

interface Ctx {
  view: ResultView;
  budgetUsd: number;
  noLimit: boolean;
  regionLabel: string | null;
  savedIds: Set<string>;
  onSave: (u: University) => void;
}

// Top picks, the way a student would choose: stay in their country and in a
// language they can study in; only call something a "grade match" when the
// grades really meet the published requirement; with no budget limit, rank by
// academic fit instead of price.
function pickTop3(
  r: PathwayResult,
  noLimit: boolean,
  modestGrades = false,
): { label: string; icon: typeof Trophy; row: PathwayRow }[] {
  const { within, stretch, unpriced } = r.groups;
  const all = [...within, ...stretch, ...unpriced];
  const ok = (x: PathwayRow) => !x.a.taughtIn;
  const home = (x: PathwayRow) => x.inRegion && ok(x);
  const used = new Set<string>();
  const take = (label: string, icon: typeof Trophy, row: PathwayRow | undefined) => {
    if (!row || used.has(row.u.id)) return null;
    used.add(row.u.id);
    return { label, icon, row };
  };
  const free = (x: PathwayRow) => !used.has(x.u.id);
  // A grade match meets a published requirement close to the student's level;
  // one they clear by a wide margin is a safety, not a match for these grades.
  const strong = (x: PathwayRow) => gradeMatchOf(x.a.academic) === "match";
  const byDemand = (x: PathwayRow, y: PathwayRow) =>
    (y.a.academic.reqLevel ?? 0) - (x.a.academic.reqLevel ?? 0);
  const byNet = (x: PathwayRow, y: PathwayRow) =>
    (x.netAnnualUsd ?? Infinity) - (y.netAnnualUsd ?? Infinity);

  // Universities whose own aid records say they meet full (100% of demonstrated) need.
  const fullNeed = (x: PathwayRow) =>
    x.a.financial.funding.some((f) =>
      /100% of demonstrated|full(?:y)? (?:demonstrated )?need/i.test(`${f.name} ${f.award}`),
    );

  if (noLimit) {
    const matches = all.filter((x) => home(x) && strong(x)).sort(byDemand);
    // Holistic universities (no grade cut-off): those that meet full financial
    // need first, then fully priced, then cheapest. Those meeting full need are
    // mostly the most selective, so for modest grades it's cheapest first.
    const holistic = all
      .filter((x) => home(x) && x.a.academic.level === "unknown")
      .sort(
        (x, y) =>
          (modestGrades ? 0 : Number(fullNeed(y)) - Number(fullNeed(x))) ||
          Number(!x.a.financial.annualComplete) - Number(!y.a.financial.annualComplete) ||
          byNet(x, y),
      );
    if (matches.length) {
      const out = [take("Strongest match for your grades", Trophy, matches[0])];
      out.push(
        take("Also a strong match", Trophy, matches.filter(free)[0] ?? holistic.filter(free)[0]),
      );
      out.push(take("Best value among your matches", Gem, matches.filter(free).sort(byNet)[0]));
      return out.filter((x): x is NonNullable<typeof x> => !!x);
    }
    const out = [
      take(
        modestGrades ? "Lowest cost — holistic admissions" : "Top pick — holistic admissions",
        Trophy,
        holistic[0],
      ),
    ];
    if (modestGrades) {
      // Already cheapest first, so the next picks can't be "best value": offer
      // one that meets full need (it may end up costing less), then the next.
      out.push(take("Meets full financial need", Gem, holistic.filter(free).find(fullNeed)));
      out.push(take("Also worth a look", Trophy, holistic.filter(free)[0]));
    } else {
      out.push(take("Also worth a look", Trophy, holistic.filter(free)[0]));
      out.push(take("Best value", Gem, holistic.filter(free).sort(byNet)[0]));
    }
    return out.filter((x): x is NonNullable<typeof x> => !!x);
  }

  // Leave out schools whose published grades the student falls below, unless
  // nothing else in their region is left.
  const reach = (x: PathwayRow) => x.a.academic.level !== "gap";
  const fine = all.some((x) => home(x) && reach(x)) ? reach : () => true;
  const affordable =
    within.filter(home).find((x) => !x.nearMiss && fine(x)) ??
    within.filter(home).find(fine) ??
    // In the chosen country with tuition that fits (living cost unpublished)
    // before anything abroad.
    unpriced.filter((x) => home(x) && fine(x))[0] ??
    within.filter((x) => ok(x) && !x.inRegion && reach(x))[0];
  const out = [
    take(
      affordable?.group === "unpriced"
        ? "Tuition fits your budget"
        : affordable && !affordable.inRegion
          ? "Best you can afford elsewhere"
          : "Best you can afford",
      Wallet,
      affordable,
    ),
  ];
  const above = stretch
    .filter((x) => home(x) && fine(x))
    .sort((x, y) => (x.gapPerYear ?? 0) - (y.gapPerYear ?? 0));
  const gradeMatch = all
    .filter((x) => home(x) && strong(x) && free(x))
    .sort((x, y) => (x.gapPerYear ?? 0) - (y.gapPerYear ?? 0) || byDemand(x, y))[0];
  out.push(
    gradeMatch
      ? take("Best match for your grades", Trophy, gradeMatch)
      : take("Closest option above budget", Trophy, above.filter(free)[0]),
  );
  const cheapest = [...within, ...unpriced]
    .filter((x) => home(x) && fine(x) && free(x) && x.netAnnualUsd != null)
    .sort(
      (x, y) =>
        Number(!x.a.financial.annualComplete) - Number(!y.a.financial.annualComplete) ||
        byNet(x, y),
    )[0];
  // Only "Lowest cost" when it is fully priced and cheaper than the picks already shown.
  const shown = out.flatMap((x) => (x && x.row.netAnnualUsd != null ? [x.row.netAnnualUsd] : []));
  const lowest =
    cheapest?.a.financial.annualComplete &&
    shown.every((n) => (cheapest.netAnnualUsd ?? Infinity) < n);
  out.push(
    cheapest
      ? take(
          lowest
            ? "Lowest cost"
            : cheapest.a.financial.annualComplete
              ? "Also fits your budget"
              : "Tuition fits your budget",
          Gem,
          cheapest,
        )
      : take("Also close to your budget", Gem, above.filter(free)[0]),
  );
  // A low budget shouldn't hide universities that meet full financial need: their
  // published price is far above what many admitted students pay. Strong grades only,
  // since these are among the most selective; the card says why it's shown.
  if (!modestGrades)
    out.push(
      take(
        "Could cost far less: meets full financial need",
        Gem,
        [...all, ...r.groups.reach].filter(
          (x) => home(x) && free(x) && fullNeed(x) && x.a.academic.level !== "gap",
        )[0],
      ),
    );
  return out.filter((x): x is NonNullable<typeof x> => !!x);
}

export function PathwayResults({
  result,
  budgetUsd,
  noBudgetLimit,
  region,
  subject,
  savedIds,
  onSave,
  subjectCovered = true,
  modestGrades = false,
}: {
  result: PathwayResult;
  budgetUsd: number;
  noBudgetLimit: boolean;
  region: string;
  subject: string;
  savedIds: Set<string>;
  onSave: (u: University) => void;
  /** False when no university in EvidaPath offers this subject at all. */
  subjectCovered?: boolean;
  /** Foundation band or below. */
  modestGrades?: boolean;
}) {
  const { groups } = result;
  const total =
    groups.within.length + groups.stretch.length + groups.unpriced.length + groups.reach.length;
  const [view, setView] = useResultView();
  const ctx: Ctx = {
    view,
    budgetUsd,
    noLimit: noBudgetLimit,
    regionLabel: result.regionLimited ? region : null,
    savedIds,
    onSave,
  };
  const top = pickTop3(result, noBudgetLimit, modestGrades);
  // Fits that need a language the student hasn't said they have.
  const fitsIn = groups.within.filter((x) => x.inRegion);
  const fitsOk = fitsIn.filter((x) => !x.a.taughtIn).length;
  const needLang = fitsIn.find((x) => x.a.taughtIn)?.a.taughtIn;
  const fitsOther = fitsIn.length - fitsOk;
  const where = result.regionLimited ? ` in ${region}` : "";
  // When nothing in the chosen country is fully priced within budget, its
  // tuition-fits options come before the fits from other countries.
  const unpricedFirst =
    result.regionLimited && result.withinInRegion === 0 && groups.unpriced.some((x) => x.inRegion);
  const unpricedGroup = (
    <Group
      id="unpriced"
      title="Tuition fits — living cost unknown"
      note="Budget a margin before relying on these."
      rows={groups.unpriced}
      ctx={ctx}
    />
  );

  if (total === 0)
    return (
      <div className="rounded-2xl border border-border bg-card p-8 text-center text-sm text-muted-foreground flex flex-col items-center gap-2">
        <Illustration name="search" />
        {subjectCovered ? (
          <p>
            Nothing for {subject || "that subject"}
            {where} yet. Try “Open to anywhere”, or{" "}
            <Link to="/universities" className="text-primary font-semibold">
              browse all universities
            </Link>
            .
          </p>
        ) : (
          <div className="space-y-3 max-w-md">
            <p className="text-base font-semibold text-foreground">
              We don't cover {subject || "that subject"} yet.
            </p>
            <p>
              EvidaPath currently covers{" "}
              <strong>Computer Science, Engineering, Business and Economics</strong> at 51
              universities. More subjects are coming.
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              <a
                href="#counseling"
                className="inline-flex items-center h-9 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90"
              >
                Tell us you want {subject || "it"}
              </a>
              <Link
                to="/universities"
                className="inline-flex items-center h-9 px-4 rounded-lg border border-border text-sm font-semibold text-foreground hover:bg-secondary"
              >
                Browse what we cover
              </Link>
            </div>
          </div>
        )}
      </div>
    );

  return (
    <div className="space-y-8">
      {/* The deal, in one line */}
      <p className="text-base font-semibold text-foreground">
        {noBudgetLimit
          ? `${total} options${where} — ranked by how well your grades match.`
          : fitsOk > 0
            ? `${fitsOk} fit${fitsOk === 1 ? "s" : ""} your budget${where}.${fitsOther > 0 ? ` ${fitsOther} more if you study in ${needLang}.` : ""}`
            : fitsOther > 0
              ? `Nothing${where} taught in your languages fits ${money(budgetUsd)}/yr. ${fitsOther} would if you study in ${needLang}.`
              : `Nothing${where} fits ${money(budgetUsd)}/yr on published costs.`}{" "}
        <span className="font-normal text-muted-foreground">
          {groups.stretch.length > 0 && `${groups.stretch.length} more cost a bit more. `}
          {result.withinElsewhere > 0 &&
            `${result.withinElsewhere} cheaper option${result.withinElsewhere === 1 ? "" : "s"} elsewhere.`}
        </span>
      </p>

      {top.length > 0 && (
        <section aria-labelledby="top3" className="space-y-3">
          <h2 id="top3" className="font-display font-bold text-xl text-foreground">
            Your top {top.length}
          </h2>
          <div
            className={`grid grid-cols-1 gap-3 ${top.length > 3 ? "md:grid-cols-2 xl:grid-cols-4" : "md:grid-cols-3"}`}
          >
            {top.map(({ label, icon: Icon, row }) => (
              <TopCard key={row.u.id} label={label} Icon={Icon} row={row} ctx={ctx} />
            ))}
          </div>
        </section>
      )}

      {/* Jump to a section, and switch between cards and a compact list. */}
      <div className="sticky top-16 z-10 -mx-1 px-1 py-2 bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/75 flex flex-wrap items-center justify-between gap-2">
        <nav aria-label="Result sections" className="flex flex-wrap gap-1.5">
          {(
            [
              [
                "within",
                noBudgetLimit ? "Fully priced" : "Fits budget",
                groups.within.length,
                "good",
              ],
              ["stretch", "A bit over", groups.stretch.length, "warn"],
              ["unpriced", "Tuition fits", groups.unpriced.length, "warn"],
              ["reach", "Reach", groups.reach.length, "neutral"],
            ] as const
          )
            .filter(([, , n]) => n > 0)
            .map(([id, label, n, tone]) => (
              <a
                key={id}
                href={`#group-${id}`}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-full border border-border bg-card text-xs font-semibold text-foreground hover:border-primary/50"
              >
                <span className={`w-2 h-2 rounded-full ${DOT[tone]}`} aria-hidden />
                {label}
                <span className="text-muted-foreground font-normal">{n}</span>
              </a>
            ))}
        </nav>
        <div
          role="group"
          aria-label="Show results as"
          className="inline-flex rounded-lg border border-border bg-card p-0.5"
        >
          {(
            [
              ["cards", "Cards", LayoutGrid],
              ["list", "List", List],
            ] as const
          ).map(([v, label, Icon]) => (
            <button
              key={v}
              onClick={() => setView(v)}
              aria-pressed={view === v}
              className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-md text-xs font-semibold transition-colors ${
                view === v
                  ? "bg-primary/15 text-primary"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {label}
            </button>
          ))}
        </div>
      </div>

      {unpricedFirst && unpricedGroup}
      <Group
        id="within"
        title={noBudgetLimit ? "Fully priced" : "Fits your budget"}
        note="After any guaranteed scholarship. English-taught first."
        rows={groups.within}
        ctx={ctx}
        empty={`Nothing fits ${money(budgetUsd)}/yr once living costs are included.`}
      />
      <Group
        id="stretch"
        title={`A bit over budget${where}`}
        note="Smallest gap first — tap “Why?” to see how to close it."
        rows={groups.stretch}
        ctx={{ ...ctx, regionLabel: null }}
      />
      {!unpricedFirst && unpricedGroup}
      <Group
        id="reach"
        title={`Reach options${where}`}
        note="Big gap or grades below. Good to know, not to plan around."
        rows={groups.reach}
        ctx={{ ...ctx, regionLabel: null }}
        collapsed
      />

      <p className="text-[11px] text-muted-foreground">
        USD at European Central Bank rates. No admission chances — only published data.
      </p>
    </div>
  );
}

function TopCard({
  label,
  Icon,
  row,
  ctx,
}: {
  label: string;
  Icon: typeof Trophy;
  row: PathwayRow;
  ctx: Ctx;
}) {
  const v = verdictFor(row.a, ctx.budgetUsd, ctx.noLimit);
  const f = row.a.financial;
  return (
    <Link
      to="/analyze"
      search={{ uni: row.u.id }}
      className="group rounded-2xl border border-border bg-card p-4 space-y-3 hover:border-primary/50 hover:shadow-sm transition-all"
    >
      <p className="text-[11px] font-bold uppercase tracking-wider text-primary flex items-center gap-1.5">
        <Icon className="w-3.5 h-3.5" /> {label}
      </p>
      <div>
        <p className="font-display font-bold text-foreground leading-snug">
          {row.u.flag} {row.u.name}
        </p>
      </div>
      <div className="space-y-1 text-xs font-medium">
        {[entryAnswer(row.a), costAnswer(row.a, ctx.budgetUsd, ctx.noLimit)].map((x) => (
          <p key={x.text} className={`flex items-start gap-1.5 ${HEADLINE_TONE[x.tone]}`}>
            <span className={`mt-1 w-2 h-2 rounded-full shrink-0 ${DOT[x.tone]}`} aria-hidden />
            {x.text}
          </p>
        ))}
      </div>
      <CostBar
        cost={f.annualUsd}
        aid={f.guaranteedAnnualUsd}
        budget={ctx.budgetUsd}
        complete={f.annualComplete}
        noLimit={ctx.noLimit}
        compact
      />
      <p className="text-xs text-muted-foreground flex items-center justify-between">
        <span className="font-mono text-foreground">
          {money(row.netAnnualUsd)}/yr{f.annualComplete ? "" : " tuition"}
        </span>
        <span className="text-primary font-semibold inline-flex items-center gap-1 group-hover:gap-1.5 transition-all">
          See analysis <ArrowRight className="w-3 h-3" />
        </span>
      </p>
    </Link>
  );
}

function Group({
  id,
  title,
  note,
  rows,
  ctx,
  empty,
  collapsed = false,
}: {
  id: PathwayGroup;
  title: string;
  note: string;
  rows: PathwayRow[];
  ctx: Ctx;
  empty?: string;
  collapsed?: boolean;
}) {
  const [open, setOpen] = useState(!collapsed);
  const [showAll, setShowAll] = useState(false);
  if (rows.length === 0 && !empty) return null;
  const shown = showAll ? rows : rows.slice(0, ctx.view === "list" ? 12 : 5);
  return (
    <section id={`group-${id}`} className="space-y-3 scroll-mt-24" aria-labelledby={`g-${id}`}>
      <button
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="w-full text-left flex items-end justify-between gap-3"
      >
        <span>
          <h2 id={`g-${id}`} className="font-display font-bold text-lg text-foreground">
            {title} <span className="text-muted-foreground font-normal">({rows.length})</span>
          </h2>
          <span className="text-xs text-muted-foreground">{note}</span>
        </span>
        <ChevronDown
          className={`w-4 h-4 text-muted-foreground mb-1 shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>
      {open &&
        (rows.length === 0 ? (
          <p className="text-sm text-muted-foreground rounded-xl border border-dashed border-border p-4">
            {empty}
          </p>
        ) : (
          <div
            className={
              ctx.view === "list"
                ? "rounded-xl border border-border bg-card divide-y divide-border overflow-hidden"
                : "space-y-2"
            }
          >
            {ctx.view === "list" && (
              <div className="hidden sm:grid grid-cols-[minmax(0,2.2fr)_minmax(0,1.6fr)_minmax(0,1.6fr)_auto] gap-x-4 px-4 py-2 bg-secondary/40 text-[10px] uppercase tracking-wider font-semibold text-muted-foreground">
                <span>University</span>
                <span>Entry</span>
                <span>Cost</span>
                <span className="text-right pr-10">Per year</span>
              </div>
            )}
            {shown.map((r) =>
              ctx.view === "list" ? (
                <ListRow key={r.u.id} row={r} ctx={ctx} />
              ) : (
                <CompactCard key={r.u.id} row={r} ctx={ctx} />
              ),
            )}
            {rows.length > shown.length && (
              <button
                onClick={() => setShowAll(true)}
                className="text-sm font-semibold text-primary hover:underline pt-1"
              >
                Show {rows.length - shown.length} more
              </button>
            )}
          </div>
        ))}
    </section>
  );
}

function CompactCard({ row, ctx }: { row: PathwayRow; ctx: Ctx }) {
  const { u, a } = row;
  const [why, setWhy] = useState(false);
  const v = verdictFor(a, ctx.budgetUsd, ctx.noLimit);
  const f = a.financial;
  const saved = ctx.savedIds.has(u.id);
  const toApply = f.funding.filter((x) => x.basis !== "guaranteed");
  const guaranteed = f.funding.filter((x) => x.basis === "guaranteed" && x.eligible === "yes");
  const outside = ctx.regionLabel && !row.inRegion;
  // Money and grade tags are shown as the two answers above; keep the rest (aid, language,
  // deadline passed, scholarships to try).
  const extras = v.tags.slice(2);
  const bar = (compact: boolean) => (
    <CostBar
      cost={f.annualUsd}
      aid={f.guaranteedAnnualUsd}
      budget={ctx.budgetUsd}
      complete={f.annualComplete}
      noLimit={ctx.noLimit}
      compact={compact}
    />
  );

  return (
    <article className="rounded-xl border border-border bg-card p-4 space-y-3 hover:border-primary/40 transition-colors">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-display font-bold text-[15px] text-foreground leading-snug">
            {u.flag} {u.name}
          </h3>
          <p className="text-xs text-muted-foreground">
            {u.city} · {a.programName.split(" (")[0]}
            {f.years ? ` · ${f.years} yrs` : ""}
            {outside && (
              <span className="ml-1.5 inline-flex items-center gap-0.5 text-bronze font-medium">
                <Globe2 className="w-3 h-3" /> outside {ctx.regionLabel}
              </span>
            )}
          </p>
        </div>
        <div className="text-right shrink-0">
          <p className="font-mono font-bold text-foreground">{money(row.netAnnualUsd)}</p>
          <LocalAmount usd={row.netAnnualUsd} />
          <p className="text-[10px] text-muted-foreground">
            {f.annualComplete ? "per year, all-in" : "tuition / yr"}
          </p>
        </div>
      </div>

      {/* The two questions a student asks first, answered side by side. */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <AnswerTile Icon={GraduationCap} label="Entry" answer={entryAnswer(a)} />
        <AnswerTile Icon={Wallet} label="Cost" answer={costAnswer(a, ctx.budgetUsd, ctx.noLimit)} />
      </div>
      {(extras.length > 0 || a.admissions.nextDeadline) && (
        <div className="flex flex-wrap gap-1.5">
          {a.admissions.nextDeadline && (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full border border-border text-muted-foreground">
              <CalendarDays className="w-3 h-3" /> Apply by{" "}
              {fmtDate(a.admissions.nextDeadline.date)}
            </span>
          )}
          {extras.map((t) => (
            <span
              key={t.text}
              className={`text-[11px] font-medium px-2 py-0.5 rounded-full border ${TONE_CLASS[t.tone]}`}
            >
              {t.text}
            </span>
          ))}
        </div>
      )}
      {bar(true)}

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          onClick={() => setWhy(!why)}
          aria-expanded={why}
          className="inline-flex items-center gap-1 h-8 px-3 rounded-lg border border-border text-xs font-semibold text-foreground hover:bg-secondary"
        >
          Why? <ChevronDown className={`w-3 h-3 transition-transform ${why ? "rotate-180" : ""}`} />
        </button>
        <button
          onClick={() => ctx.onSave(u)}
          disabled={saved}
          className="inline-flex items-center gap-1 h-8 px-3 rounded-lg border border-border text-xs font-semibold text-foreground hover:bg-secondary disabled:opacity-60"
        >
          {saved ? <Check className="w-3 h-3" /> : <Save className="w-3 h-3" />}
          {saved ? "Saved" : "Save"}
        </button>
        <Link
          to="/analyze"
          search={{ uni: u.id }}
          className="inline-flex items-center gap-1 h-8 px-3 rounded-lg text-xs font-semibold text-primary hover:bg-primary/10"
        >
          Full analysis <ArrowRight className="w-3 h-3" />
        </Link>
      </div>

      {why && (
        <div className="rounded-lg bg-secondary/40 p-3 space-y-3 text-xs text-foreground motion-safe:animate-in motion-safe:fade-in duration-200">
          {f.breakdown ? (
            <CostSplit
              split={f.breakdown}
              aid={f.guaranteedAnnualUsd}
              budget={ctx.budgetUsd}
              noLimit={ctx.noLimit}
            />
          ) : (
            bar(false)
          )}

          <div className="grid grid-cols-2 gap-1.5">
            <Tile Icon={GraduationCap} label="Grades">
              <span className={`font-semibold ${LEVEL_TONE[a.academic.level]}`}>
                {LEVEL_WORD[a.academic.level]}
              </span>
              <span className="block text-muted-foreground">{a.academic.headline}</span>
            </Tile>
            <Tile Icon={CalendarDays} label="Next deadline">
              {a.admissions.nextDeadline ? (
                <>
                  <span className="font-semibold">{fmtDate(a.admissions.nextDeadline.date)}</span>
                  <span className="block text-muted-foreground">
                    {a.admissions.nextDeadline.label}
                  </span>
                </>
              ) : (
                <span className="text-muted-foreground">
                  {a.admissions.pastDeadlines ? "Closed this cycle" : "Not published"}
                </span>
              )}
            </Tile>
            {a.feeTier && (
              <Tile Icon={BadgeCheck} label="Your fee">
                <span className="font-semibold text-primary">{a.feeTier}</span>
              </Tile>
            )}
            {guaranteed.length > 0 && (
              <Tile Icon={Gem} label="Guaranteed aid">
                {guaranteed.map((g) => (
                  <span key={g.name} className="block font-semibold text-sky-600 dark:text-sky-400">
                    {g.name}
                  </span>
                ))}
              </Tile>
            )}
          </div>

          {row.group === "stretch" && (
            <div className="space-y-1.5">
              <p className="text-[10px] uppercase font-semibold text-muted-foreground">
                Ways to close the gap
              </p>
              {toApply.slice(0, 2).map((s) => (
                <div
                  key={s.name}
                  className="flex items-start gap-2 rounded-md bg-background border border-border px-2 py-1.5"
                >
                  <Sparkles className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
                  <span className="flex-1">
                    <span className="font-semibold">{s.name}</span>
                    <span className="block text-muted-foreground">{s.award}</span>
                  </span>
                  {s.deadline && /^\d{4}-\d{2}-\d{2}/.test(s.deadline) && (
                    <span className="shrink-0 rounded-full bg-bronze/10 px-2 py-0.5 text-[10px] font-semibold text-bronze">
                      by {fmtDate(s.deadline)}
                    </span>
                  )}
                </div>
              ))}
              {toApply.length === 0 && (
                <p className="text-muted-foreground">
                  No scholarship you qualify for in our data — ask the university's aid office.
                </p>
              )}
              {a.alternatives[0] && (
                <div className="flex items-center gap-2 rounded-md bg-background border border-border px-2 py-1.5">
                  <ArrowRight className="w-3.5 h-3.5 text-primary shrink-0" />
                  <span className="flex-1">
                    Cheaper: {a.alternatives[0].flag} {a.alternatives[0].name}
                  </span>
                  <span className="font-mono font-semibold">
                    {money(a.alternatives[0].annualUsd)}/yr
                    {a.alternatives[0].complete ? "" : " tuition"}
                  </span>
                </div>
              )}
            </div>
          )}

          {a.academic.requirement && (
            <details>
              <summary className="cursor-pointer select-none text-[11px] font-semibold text-primary">
                Published entry requirement
              </summary>
              <p className="mt-1 text-muted-foreground">“{a.academic.requirement}”</p>
            </details>
          )}
          {f.livingSource && (
            <p className="text-[10px] text-muted-foreground">Living cost: {f.livingSource}</p>
          )}
        </div>
      )}
    </article>
  );
}

const LEVEL_WORD: Record<DecisionAnalysis["academic"]["level"], string> = {
  strong: "Meets the requirement",
  edge: "On the edge",
  gap: "Below the requirement",
  unknown: "Not comparable",
};
const LEVEL_TONE: Record<DecisionAnalysis["academic"]["level"], string> = {
  strong: "text-primary",
  edge: "text-bronze",
  gap: "text-destructive",
  unknown: "text-foreground",
};

function Tile({
  Icon,
  label,
  children,
}: {
  Icon: typeof Trophy;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="rounded-md bg-background border border-border px-2 py-1.5 space-y-0.5">
      <p className="flex items-center gap-1 text-[10px] uppercase font-semibold text-muted-foreground">
        <Icon className="w-3 h-3 text-primary" />
        {label}
      </p>
      <div className="text-[11px] leading-snug">{children}</div>
    </div>
  );
}

const DOT: Record<Tone, string> = {
  good: "bg-primary",
  warn: "bg-bronze",
  bad: "bg-destructive",
  neutral: "bg-muted-foreground/50",
};

function AnswerTile({
  Icon,
  label,
  answer,
}: {
  Icon: typeof Trophy;
  label: string;
  answer: Answer;
}) {
  return (
    <div className="rounded-lg bg-secondary/40 px-3 py-2">
      <p className="flex items-center gap-1 text-[10px] uppercase tracking-wider font-semibold text-muted-foreground">
        <Icon className="w-3 h-3" /> {label}
      </p>
      <p
        className={`mt-0.5 flex items-start gap-1.5 text-sm font-semibold ${HEADLINE_TONE[answer.tone]}`}
      >
        <span className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${DOT[answer.tone]}`} aria-hidden />
        <span>{answer.text}</span>
      </p>
    </div>
  );
}

// List view: one line per university, for scanning many options at once.
function ListRow({ row, ctx }: { row: PathwayRow; ctx: Ctx }) {
  const { u, a } = row;
  const entry = entryAnswer(a);
  const cost = costAnswer(a, ctx.budgetUsd, ctx.noLimit);
  const saved = ctx.savedIds.has(u.id);
  const f = a.financial;
  return (
    <div className="grid grid-cols-[1fr_auto] sm:grid-cols-[minmax(0,2.2fr)_minmax(0,1.6fr)_minmax(0,1.6fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3 hover:bg-secondary/30 transition-colors">
      <div className="min-w-0">
        <Link
          to="/analyze"
          search={{ uni: u.id }}
          className="font-semibold text-sm text-foreground hover:text-primary truncate block"
        >
          {u.flag} {u.name}
        </Link>
        <p className="text-xs text-muted-foreground truncate">
          {a.programName.split(" (")[0]} · {u.city}
          {f.years ? ` · ${f.years} yrs` : ""}
        </p>
      </div>
      <p
        className={`hidden sm:flex items-start gap-1.5 text-xs font-medium ${HEADLINE_TONE[entry.tone]}`}
      >
        <span className={`mt-1 w-2 h-2 rounded-full shrink-0 ${DOT[entry.tone]}`} aria-hidden />
        {entry.text}
      </p>
      <p
        className={`hidden sm:flex items-start gap-1.5 text-xs font-medium ${HEADLINE_TONE[cost.tone]}`}
      >
        <span className={`mt-1 w-2 h-2 rounded-full shrink-0 ${DOT[cost.tone]}`} aria-hidden />
        {cost.text}
      </p>
      <div className="flex items-center gap-2 justify-end">
        <span className="text-right">
          <span className="block font-mono font-bold text-sm text-foreground">
            {money(row.netAnnualUsd)}
          </span>
          <span className="block text-[10px] text-muted-foreground">
            {f.annualComplete ? "per year" : "tuition/yr"}
          </span>
        </span>
        <button
          onClick={() => ctx.onSave(u)}
          disabled={saved}
          aria-label={saved ? `${u.name} saved` : `Save ${u.name}`}
          className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-border text-foreground hover:bg-secondary disabled:opacity-60"
        >
          {saved ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
        </button>
      </div>
      {/* Phones: the two answers under the name. */}
      <div className="sm:hidden col-span-2 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] font-medium">
        <span className={HEADLINE_TONE[entry.tone]}>{entry.text}</span>
        <span className={HEADLINE_TONE[cost.tone]}>{cost.text}</span>
      </div>
    </div>
  );
}

type ResultView = "cards" | "list";
const VIEW_KEY = "evidapath.fmpView";

/** Cards or list, remembered on this device. */
function useResultView(): [ResultView, (v: ResultView) => void] {
  const [view, setView] = useState<ResultView>("cards");
  useEffect(() => {
    try {
      const v = localStorage.getItem(VIEW_KEY);
      if (v === "list" || v === "cards") setView(v);
    } catch {
      /* storage unavailable */
    }
  }, []);
  return [
    view,
    (v) => {
      setView(v);
      try {
        localStorage.setItem(VIEW_KEY, v);
      } catch {
        /* storage unavailable */
      }
    },
  ];
}
