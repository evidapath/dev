import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  LayoutDashboard,
  Compass,
  BarChart3,
  CalendarCheck,
  PiggyBank,
  GraduationCap,
  ArrowRight,
  ShieldCheck,
  Sparkles,
  Vault,
  Scale,
  ClipboardList,
  CheckCircle2,
  Circle,
  MessageCircle,
  ChevronDown,
} from "lucide-react";
import { Button } from "../components/ui/button";
import { useAuth } from "../components/AuthContext";
import { requireAuth } from "../lib/route-guard";
import { DataStatus } from "../components/DataStatus";
import { CounselingWaitlist } from "../components/CounselingWaitlist";
import { useUniversitiesFn, warmData } from "../lib/use-live-data";
import { formatCost } from "../lib/format";
import type { University } from "../lib/mock-data";
import {
  getProfile,
  listSavedUniversities,
  removeSavedUniversity,
  saveUniversity,
} from "../lib/profile.functions";
import type { SavedUniversity } from "../lib/profile.types";
import { listApplications, listOfferComposites } from "../lib/offer-vault.functions";

export const Route = createFileRoute("/dashboard")({
  // Hovering a link here starts loading the data (see warmData).
  loader: () => warmData(),
  beforeLoad: ({ context, location }) => requireAuth(context, location.pathname),
  head: () => ({
    meta: [
      { title: "My EvidaPath — Dashboard" },
      {
        name: "description",
        content:
          "Your personal EvidaPath member area: what to do next, applications, offers, and funding.",
      },
      { property: "og:title", content: "My EvidaPath — Dashboard" },
      {
        property: "og:description",
        content: "Your continuous education decision-intelligence roadmap.",
      },
    ],
  }),
  component: DashboardPage,
});

// Next-step logic — answers "What should I do next?" from the student's real
// progress: profile → shortlist → applications → offers → compare & fund.
const JOURNEY = [
  {
    step: 1,
    label: "Tell us about you",
    desc: "Answer a few questions (grades, subject, budget) so every page can tailor results to you.",
    href: "/find-my-path",
    icon: Sparkles,
  },
  {
    step: 2,
    label: "Shortlist universities",
    desc: "Save 3–5 universities to your path. Use “Analyze my fit” to check each one.",
    href: "/find-my-path",
    icon: Compass,
  },
  {
    step: 3,
    label: "Track your applications",
    desc: "Add each university you apply to, and update the status when you hear back.",
    href: "/applications",
    icon: ClipboardList,
  },
  {
    step: 4,
    label: "Record your offers",
    desc: "When an application is admitted, add the offer and any scholarship in it.",
    href: "/offer-vault",
    icon: Vault,
  },
  {
    step: 5,
    label: "Compare & fund",
    desc: "Compare offers side by side and check what your family can afford.",
    href: "/compare-offers",
    icon: PiggyBank,
  },
];

function DashboardPage() {
  const { user } = useAuth();

  // Real progress: each step is done when its data exists in the account.
  const fetchProfile = useServerFn(getProfile);
  const fetchSaved = useServerFn(listSavedUniversities);
  const fetchApps = useServerFn(listApplications);
  const fetchOffers = useServerFn(listOfferComposites);
  const [doneFlags, setDoneFlags] = useState<boolean[] | null>(null);
  // Applications sent but none admitted yet: step 4 is "wait", not "record an offer".
  const [awaiting, setAwaiting] = useState(0);
  useEffect(() => {
    let live = true;
    Promise.all([
      fetchProfile().catch(() => null),
      fetchSaved().catch(() => []),
      fetchApps().catch(() => []),
      fetchOffers().catch(() => []),
    ]).then(([p, saved, apps, offers]) => {
      if (!live) return;
      setDoneFlags([!!p, saved.length > 0, apps.length > 0, offers.length > 0, false]);
      const admitted = apps.some((a) => a.status === "admitted");
      setAwaiting(
        admitted
          ? 0
          : apps.filter((a) => ["submitted", "in_review", "waitlisted"].includes(a.status)).length,
      );
    });
    return () => {
      live = false;
    };
  }, [fetchProfile, fetchSaved, fetchApps, fetchOffers]);
  const firstOpen = doneFlags ? doneFlags.findIndex((d) => !d) : 0;
  const currentStep = firstOpen === -1 ? JOURNEY.length - 1 : firstOpen;
  const current =
    currentStep === 3 && awaiting > 0
      ? {
          ...JOURNEY[3]!,
          label: "Wait for decisions",
          desc: `You've sent ${awaiting} application${awaiting === 1 ? "" : "s"}. When a university says yes, mark it admitted and add the offer and any scholarship.`,
          href: "/applications",
        }
      : JOURNEY[currentStep]!;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-10">
      {/* Welcome header */}
      <div className="space-y-3 max-w-3xl">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 text-primary text-xs font-semibold">
          <LayoutDashboard className="w-3.5 h-3.5" />
          <span>My EvidaPath</span>
        </div>
        <h1 className="text-3xl sm:text-5xl font-display font-extrabold text-foreground">
          What should I do next?
        </h1>
        <p className="text-sm sm:text-base text-muted-foreground leading-relaxed">
          Signed in as{" "}
          <span className="font-medium text-foreground">{user?.email ?? "EvidaPath member"}</span>.
          Follow your path one step at a time — complexity appears only when you need it.
        </p>
      </div>

      {/* Next Step panel — dominant, action-oriented */}
      <div className="relative overflow-hidden rounded-3xl bg-[linear-gradient(135deg,oklch(0.24_0.06_248),oklch(0.32_0.09_200)_60%,oklch(0.45_0.13_160))] text-white p-6 sm:p-8 shadow-lg">
        <div
          aria-hidden
          className="absolute -right-16 -top-16 w-64 h-64 rounded-full bg-[radial-gradient(closest-side,oklch(0.7_0.17_155/0.35),transparent)]"
        />
        <div className="relative flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-2 max-w-xl">
            <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
              Your next step · {currentStep + 1} of {JOURNEY.length}
            </p>
            <h2 className="text-2xl sm:text-3xl font-display font-bold">{current.label}</h2>
            <p className="text-sm text-white/75">{current.desc}</p>
          </div>
          <Link to={current.href} className="shrink-0">
            <Button className="bg-white hover:bg-white/90 text-navy font-semibold px-6 h-11 rounded-xl flex items-center gap-2 shadow-md">
              Continue <ArrowRight className="w-4 h-4" />
            </Button>
          </Link>
        </div>
        <div className="relative mt-6 h-1.5 rounded-full bg-white/15 overflow-hidden">
          <div
            className="h-full rounded-full bg-emerald-300 transition-all duration-500"
            style={{ width: `${(currentStep / JOURNEY.length) * 100}%` }}
          />
        </div>
      </div>

      {/* Journey progress — what comes next */}
      <div className="space-y-4">
        <h3 className="font-display font-bold text-base text-foreground">Your path</h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {JOURNEY.map((j, i) => {
            const Icon = j.icon;
            const done = !!doneFlags?.[i];
            const active = i === currentStep;
            return (
              <Link
                key={j.step}
                to={j.href}
                className={`rounded-xl border p-4 flex flex-col gap-2 transition-all hover:-translate-y-0.5 hover:shadow-md ${
                  active
                    ? "border-primary/60 bg-card shadow-md ring-2 ring-primary/15"
                    : done
                      ? "border-primary/20 bg-accent/60 shadow-xs"
                      : "border-border bg-card shadow-xs"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-mono font-bold text-muted-foreground">
                    {String(j.step).padStart(2, "0")}
                  </span>
                  {done ? (
                    <CheckCircle2 className="w-4 h-4 text-primary" />
                  ) : active ? (
                    <Circle className="w-4 h-4 text-primary fill-primary/20" />
                  ) : (
                    <Circle className="w-4 h-4 text-border" />
                  )}
                </div>
                <Icon
                  className={`w-4 h-4 ${active || done ? "text-primary" : "text-muted-foreground"}`}
                />
                <span className="text-xs font-semibold text-foreground leading-snug">
                  {j.label}
                </span>
              </Link>
            );
          })}
        </div>
      </div>

      {/* Saved universities — the student's persisted "My Path" picks */}
      <SavedUniversitiesSection />

      {/* Quick access to product modules (secondary) */}
      <div className="space-y-4">
        <h3 className="font-display font-bold text-base text-foreground">Quick access</h3>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
          {[
            {
              label: "Analyze My Fit",
              desc: "Where you stand vs. evidence",
              href: "/analyze",
              icon: BarChart3,
            },
            {
              label: "My Plan",
              desc: "Actions by timing & control",
              href: "/plan",
              icon: CalendarCheck,
            },
            {
              label: "Offer Vault",
              desc: "Store offers & awards",
              href: "/offer-vault",
              icon: Vault,
            },
            {
              label: "Compare Offers",
              desc: "Side-by-side net cost",
              href: "/compare-offers",
              icon: Scale,
            },
            { label: "Funding", desc: "Family capital plan", href: "/fund", icon: PiggyBank },
            {
              label: "Universities",
              desc: "Browse the database",
              href: "/universities",
              icon: GraduationCap,
            },
            {
              label: "Scholarships",
              desc: "Eligibility-based search",
              href: "/scholarships",
              icon: ShieldCheck,
            },
            {
              label: "Account & Data",
              desc: "Session & deletion",
              href: "/account",
              icon: ShieldCheck,
            },
          ].map((m) => {
            const Icon = m.icon;
            return (
              <Link
                key={m.href}
                to={m.href}
                className="group rounded-xl border border-border bg-card p-4 shadow-xs hover:border-primary/30 hover:shadow-md hover:-translate-y-0.5 transition-all flex flex-col gap-2"
              >
                <div className="w-11 h-11 rounded-full bg-primary/10 text-primary flex items-center justify-center ring-4 ring-primary/5 group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
                  <Icon className="w-5 h-5" />
                </div>
                <span className="text-sm font-semibold text-foreground mt-1">{m.label}</span>
                <span className="text-[11px] text-muted-foreground">{m.desc}</span>
              </Link>
            );
          })}
        </div>
      </div>

      {/* Trust footer — single status treatment */}
      <DataStatus level="illustrative">
        Your saved universities, notes and applications are private to your account: they're
        accessed only through your signed-in session and protected by Row Level Security.
      </DataStatus>
    </div>
  );
}

// The student's persisted "My Path" universities (Supabase, RLS-scoped).
function SavedUniversitiesSection() {
  const listFn = useServerFn(listSavedUniversities);
  const removeFn = useServerFn(removeSavedUniversity);
  const [saved, setSaved] = useState<SavedUniversity[]>([]);
  const [loading, setLoading] = useState(true);
  const universitiesFn = useUniversitiesFn();
  const [unis, setUnis] = useState<Record<string, University>>({});
  const [counselOpen, setCounselOpen] = useState(false);

  useEffect(() => {
    let active = true;
    universitiesFn()
      .then((list) => {
        if (active) setUnis(Object.fromEntries(list.universities.map((u) => [u.id, u])));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [universitiesFn]);

  useEffect(() => {
    let active = true;
    listFn()
      .then((rows) => {
        if (active) setSaved(rows);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [listFn]);

  const remove = (sanityId: string) => {
    removeFn({ data: { sanity_university_id: sanityId } })
      .then(() => setSaved((s) => s.filter((u) => u.sanity_university_id !== sanityId)))
      .catch(() => toast.error("Could not remove."));
  };

  // Private per-university notes (student_saved_universities.note, RLS-scoped).
  const saveFn = useServerFn(saveUniversity);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const startEdit = (u: SavedUniversity) => {
    setEditingId(u.sanity_university_id);
    setDraft(u.note ?? "");
  };
  const saveNote = (u: SavedUniversity) => {
    const note = draft.trim() === "" ? null : draft.trim();
    setSavingNote(true);
    saveFn({
      data: {
        sanity_university_id: u.sanity_university_id,
        university_name: u.university_name,
        note,
      },
    })
      .then(() => {
        setSaved((s) =>
          s.map((x) => (x.sanity_university_id === u.sanity_university_id ? { ...x, note } : x)),
        );
        setEditingId(null);
        toast.success("Note saved.");
      })
      .catch((err: Error) => {
        console.error("[dashboard] save note failed:", err);
        toast.error("Could not save note — please try again.");
      })
      .finally(() => setSavingNote(false));
  };

  const { user } = useAuth();

  if (loading) return null;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-display font-bold text-base text-foreground">
          Your saved universities
        </h3>
        <div className="flex items-center gap-4">
          {saved.length > 1 && (
            <Link to="/compare" className="text-xs text-primary font-semibold">
              Compare these →
            </Link>
          )}
          <Link to="/discover" className="text-xs text-primary font-semibold">
            Add more →
          </Link>
        </div>
      </div>
      {saved.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-6 text-sm text-muted-foreground">
          No saved universities yet. Add the ones you're considering from{" "}
          <Link to="/discover" className="text-primary font-semibold">
            Discover
          </Link>
          .
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {saved.map((u) => (
            <div
              key={u.id}
              className="rounded-2xl border border-border bg-card p-4 space-y-2 shadow-sm"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-sm text-foreground truncate">
                    {u.university_name ?? u.sanity_university_id}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {unis[u.sanity_university_id]
                      ? `${unis[u.sanity_university_id]!.city}, ${unis[u.sanity_university_id]!.country}`
                      : "Saved to your path"}
                  </p>
                </div>
                <button
                  onClick={() => remove(u.sanity_university_id)}
                  className="text-[11px] text-muted-foreground hover:text-destructive shrink-0"
                >
                  Remove
                </button>
              </div>
              <SavedKeyNumbers uni={unis[u.sanity_university_id]} />
              {editingId === u.sanity_university_id ? (
                <div className="space-y-2">
                  <textarea
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    maxLength={2000}
                    rows={3}
                    aria-label={`Note for ${u.university_name ?? "this university"}`}
                    placeholder="e.g. Need IB HL Maths 6. Ask about scholarship deadline."
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground"
                  />
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      onClick={() => saveNote(u)}
                      disabled={savingNote}
                      className="text-xs"
                    >
                      {savingNote ? "Saving…" : "Save note"}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setEditingId(null)}
                      className="text-xs"
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  {u.note && (
                    <p className="text-xs text-foreground whitespace-pre-wrap break-words">
                      {u.note}
                    </p>
                  )}
                  <div className="flex items-center justify-between">
                    <button
                      onClick={() => startEdit(u)}
                      className="text-[11px] text-primary font-semibold"
                    >
                      {u.note ? "Edit note" : "Add note"}
                    </button>
                    <Link to="/applications" className="text-[11px] text-primary font-semibold">
                      Track application →
                    </Link>
                  </div>
                </>
              )}
            </div>
          ))}
        </div>
      )}
      <div className="rounded-2xl border border-border bg-card shadow-xs">
        <button
          type="button"
          onClick={() => setCounselOpen((o) => !o)}
          aria-expanded={counselOpen}
          className="w-full flex items-center gap-3 px-5 py-4 text-left"
        >
          <span className="w-9 h-9 rounded-full bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <MessageCircle className="w-4 h-4" />
          </span>
          <span className="flex-1 min-w-0">
            <span className="block text-sm font-semibold text-foreground">
              Talk to a counsellor about your options
            </span>
            <span className="block text-[11px] text-muted-foreground">
              Join the waitlist for one-to-one help. Your saved universities are shared, so you
              don't repeat yourself.
            </span>
          </span>
          <ChevronDown
            className={`w-4 h-4 text-muted-foreground transition-transform ${counselOpen ? "rotate-180" : ""}`}
          />
        </button>
        {counselOpen && (
          <div className="px-2 pb-2">
            <CounselingWaitlist
              defaultEmail={user?.email}
              shortlist={saved.map((u) => u.university_name ?? u.sanity_university_id)}
              source="My Path dashboard"
            />
          </div>
        )}
      </div>
    </div>
  );
}

/** Tuition, living cost and the next deadline for a saved university, at a glance. */
function SavedKeyNumbers({ uni }: { uni: University | undefined }) {
  if (!uni) return null;
  const c = uni.costs;
  const today = new Date().toISOString().slice(0, 10);
  const next = (uni.deadlines ?? [])
    .map((d) => d.deadline)
    .filter((d): d is string => !!d && /^\d{4}-\d{2}-\d{2}/.test(d) && d >= today)
    .sort()[0];
  const rows: [string, string][] = [
    ["Tuition / year", formatCost(c.tuitionPerYear, c.currency)],
    ["Living / year", formatCost(c.livingPerYear, c.currency)],
    [
      "Next deadline",
      next
        ? new Date(next.slice(0, 10) + "T00:00:00").toLocaleDateString("en-GB", {
            day: "numeric",
            month: "short",
            year: "numeric",
          })
        : "Not published",
    ],
  ];
  return (
    <dl className="grid grid-cols-3 gap-2 rounded-xl bg-secondary/50 px-3 py-2">
      {rows.map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-[10px] text-muted-foreground">{k}</dt>
          <dd className="text-xs font-semibold text-foreground tabular-nums truncate" title={v}>
            {v}
          </dd>
        </div>
      ))}
    </dl>
  );
}
