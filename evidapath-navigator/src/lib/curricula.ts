// The curricula and grade bands students choose from, shared by every form so
// the decision engine always receives the same labels.

export const CURRICULA = [
  "IB Diploma",
  "A-Levels (GCE, Edexcel, Cambridge)",
  "US High School Diploma + APs",
  "UAE Ministry of Education (Emirati Secondary)",
  "Indian CBSE / ISC (Class XII)",
  "German Abitur",
  "National Curriculum / Other",
] as const;

// Each band is described in every scale we compare against. Percentages are for
// percentage-graded curricula (UAE MoE, Indian CBSE/ISC).
export const GRADE_BANDS = [
  "Top Tier: IB 40+ / A*A*A / GPA 4.0 / 95%+ / Abitur 1.0-1.3",
  "Strong: IB 37-39 / A*AA / GPA 3.8-3.9 / 90-94% / Abitur 1.4-1.9",
  "Competitive: IB 34-36 / AAA-AAB / GPA 3.6-3.7 / 85-89% / Abitur 2.0-2.4",
  "Foundation: IB 30-33 / ABB-BBB / GPA 3.3-3.5 / 75-84% / Abitur 2.5-3.0",
  "Developing: IB 24-29 / BBC-CCC or below / GPA 2.5-3.2 / 60-74% / Abitur 3.1-4.0",
] as const;

// Labels saved by earlier versions of the forms, mapped to today's.
const LEGACY_CURRICULA: Record<string, string> = {
  "Cambridge A-Levels": "A-Levels (GCE, Edexcel, Cambridge)",
  "A-Levels (GCE: Edexcel, Cambridge)": "A-Levels (GCE, Edexcel, Cambridge)",
};

/** Today's label for a saved curriculum (older profiles may say "Cambridge A-Levels"). */
export function currentCurriculum<T extends string | null | undefined>(v: T): T | string {
  return (v && LEGACY_CURRICULA[v]) || v;
}

const LANGUAGE_NAMES: Record<string, string> = {
  en: "English",
  de: "German",
  nl: "Dutch",
  fr: "French",
  ar: "Arabic",
  ms: "Malay",
  zh: "Chinese",
  ja: "Japanese",
  ko: "Korean",
  es: "Spanish",
  it: "Italian",
  el: "Greek",
  fi: "Finnish",
  sv: "Swedish",
  no: "Norwegian",
  da: "Danish",
  cs: "Czech",
  hu: "Hungarian",
  tr: "Turkish",
  he: "Hebrew",
  pt: "Portuguese",
  ru: "Russian",
  pl: "Polish",
};

/** English name of a language from its ISO code ("zh" -> "Chinese"). */
export function languageName(code: string): string {
  const c = code.toLowerCase();
  if (LANGUAGE_NAMES[c]) return LANGUAGE_NAMES[c]!;
  try {
    return new Intl.DisplayNames(["en"], { type: "language" }).of(c) ?? c.toUpperCase();
  } catch {
    return c.toUpperCase();
  }
}

/** Languages a student can say they're able to study in (ISO code, label). */
export const STUDY_LANGUAGES: [string, string][] = [
  ["en", "English"],
  ["de", "German"],
  ["nl", "Dutch"],
  ["fr", "French"],
  ["ar", "Arabic"],
];

/**
 * Every language a programme in our data is taught in (plus the usual ones),
 * English first, then by how many programmes use it, so the student can say
 * which they can study in.
 */
export function studyLanguages(
  universities: { programDetails?: { languages?: string[] }[] }[],
): [string, string][] {
  const count = new Map<string, number>();
  for (const u of universities)
    for (const p of u.programDetails ?? [])
      for (const l of p.languages ?? []) {
        const c = l.toLowerCase();
        count.set(c, (count.get(c) ?? 0) + 1);
      }
  for (const [c] of STUDY_LANGUAGES) if (!count.has(c)) count.set(c, 0);
  return [...count]
    .sort((a, b) => Number(b[0] === "en") - Number(a[0] === "en") || b[1] - a[1])
    .map(([c]) => [c, languageName(c)]);
}

/** Sensible default: English, plus German for Abitur students. */
export function defaultLanguages(curriculum: string): string[] {
  return /abitur/i.test(curriculum) ? ["en", "de"] : ["en"];
}

/** "en,de" ⇄ ["en","de"] (stored as a short string in answers). */
export const parseLangs = (v: string | undefined | null): string[] =>
  (v ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);

/** Percentage range for a band, also for bands saved before % was added. */
export function bandPercent(band: string): { lo: number; hi: number } | null {
  const m = band.match(/(\d{2})\s*-\s*(\d{2})\s*%|(\d{2})\s*%\+/);
  if (m) return m[3] ? { lo: Number(m[3]), hi: 100 } : { lo: Number(m[1]), hi: Number(m[2]) };
  if (/^top/i.test(band)) return { lo: 95, hi: 100 };
  if (/^strong/i.test(band)) return { lo: 90, hi: 94 };
  if (/^competitive/i.test(band)) return { lo: 85, hi: 89 };
  if (/^foundation/i.test(band)) return { lo: 75, hi: 84 };
  if (/^developing/i.test(band)) return { lo: 60, hi: 74 };
  return null;
}

/** Show a saved value even if it predates the current list. */
export function withCurrent<T extends string>(list: readonly T[], current: string): string[] {
  return list.includes(current as T) ? [...list] : [current, ...list];
}
