import { useCallback, useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { getUniversities, getUniversityBySlug } from "./universities.functions";
import { getScholarships } from "./scholarships.functions";
import { getFxRates, type FxRates } from "./fx.functions";
import type { Scholarship, University } from "./mock-data";
import { slugify } from "./paths";

// Client-side cache for the public reference data (universities, scholarships,
// FX). It changes rarely, so one fetch per 10 minutes is shared by every page:
// moving between pages is instant instead of refetching the same 50+ records.

const TTL_MS = 10 * 60 * 1000;

// In Cloudflare builds the published data is also a static file made at deploy time
// (scripts/snapshot.ts), served from Cloudflare's edge: the browser loads it directly instead
// of waiting for the worker and Sanity. Any failure falls back to the server function.
const SNAPSHOT = typeof __DATA_SNAPSHOT__ === "string" ? __DATA_SNAPSHOT__ : null;
type Snapshot = { universities: University[]; scholarships: Scholarship[] };
let snapshotP: Promise<Snapshot | null> | null = null;
function snapshot(): Promise<Snapshot | null> {
  if (!SNAPSHOT || typeof window === "undefined") return Promise.resolve(null);
  return (snapshotP ??= fetch(SNAPSHOT)
    .then((r) => (r.ok ? (r.json() as Promise<Snapshot>) : null))
    .then((d) => (d?.universities?.length ? d : null))
    .catch(() => null));
}
const uniFrom =
  <T>(server: () => Promise<T>) =>
  async (): Promise<T> => {
    const d = await snapshot();
    return d ? ({ universities: d.universities, source: "sanity" } as T) : server();
  };
const scholFrom =
  <T>(server: () => Promise<T>) =>
  async (): Promise<T> => {
    const d = await snapshot();
    return d ? ({ scholarships: d.scholarships, source: "sanity" } as T) : server();
  };

function cached<T>(load: () => Promise<T>) {
  let entry: { at: number; p: Promise<T> } | null = null;
  return () => {
    if (!entry || Date.now() - entry.at > TTL_MS) {
      const p = load().catch((err: unknown) => {
        entry = null; // let the next caller retry
        throw err;
      });
      entry = { at: Date.now(), p };
    }
    return entry.p;
  };
}

// The full list once this browser has asked for it (lets single-university pages skip a request).
let uniLoaded: Promise<Awaited<ReturnType<typeof getUniversities>>> | null = null;
let uniCache: ReturnType<typeof cached<Awaited<ReturnType<typeof getUniversities>>>> | null = null;
let scholCache: ReturnType<typeof cached<Awaited<ReturnType<typeof getScholarships>>>> | null =
  null;
let fxCache: ReturnType<typeof cached<FxRates | null>> | null = null;

/** Drop-in for useServerFn(getUniversities), served from the shared cache. */
export function useUniversitiesFn() {
  const fn = useServerFn(getUniversities);
  return useCallback(() => (uniLoaded = (uniCache ??= cached(uniFrom(() => fn())))()), [fn]);
}

/**
 * For route loaders: universities rendered into the server HTML, so crawlers and answer
 * engines see the data. In the browser it shares the cache above; on the server it
 * fetches fresh for each request.
 */
export function loadUniversities() {
  if (typeof window === "undefined") return getUniversities();
  return (uniLoaded = (uniCache ??= cached(uniFrom(() => getUniversities())))());
}

/**
 * For the university and course pages: one university. Uses the full list when this browser
 * already has it (no request at all); otherwise asks the server for that university only.
 * Null when it isn't in the verified data (the page shows "not found").
 */
export async function loadUniversity(slug: string): Promise<University | null> {
  if (typeof window !== "undefined" && uniLoaded) {
    const d = await uniLoaded;
    return d.source === "sanity"
      ? (d.universities.find((x) => slugify(x.name) === slug) ?? null)
      : null;
  }
  return getUniversityBySlug({ data: slug });
}

/** Drop-in for useServerFn(getScholarships), served from the shared cache. */
export function useScholarshipsFn() {
  const fn = useServerFn(getScholarships);
  return useCallback(() => (scholCache ??= cached(scholFrom(() => fn())))(), [fn]);
}

// Exchange rates are kept on this device for 6 hours (the ECB publishes once a day), so a
// returning visitor doesn't wait for the rate sources. Shown with their date as before.
const FX_KEY = "evidapath.fx";
const FX_KEEP_MS = 6 * 60 * 60 * 1000;
const fxFrom = (server: () => Promise<FxRates | null>) => async (): Promise<FxRates | null> => {
  try {
    const saved = JSON.parse(localStorage.getItem(FX_KEY) ?? "null") as {
      at: number;
      value: FxRates;
    } | null;
    if (saved?.value?.rates && Date.now() - saved.at < FX_KEEP_MS) return saved.value;
  } catch {
    /* storage unavailable */
  }
  const value = await server();
  try {
    if (value?.rates) localStorage.setItem(FX_KEY, JSON.stringify({ at: Date.now(), value }));
  } catch {
    /* storage unavailable */
  }
  return value;
};

/** Drop-in for useServerFn(getFxRates), served from the shared cache. */
export function useFxRatesFn() {
  const fn = useServerFn(getFxRates);
  return useCallback(() => (fxCache ??= cached(fxFrom(() => fn())))(), [fn]);
}

/**
 * Start loading the data a tool page needs, without waiting (route loaders call this, so
 * hovering a link to the page starts the download before the click).
 */
export function warmData() {
  if (typeof window === "undefined") return;
  void loadUniversities().catch(() => {});
  void loadScholarships().catch(() => {});
  void loadFx();
}

/** Route-loader twins of the hooks above: data rendered into the server HTML. */
export function loadScholarships() {
  if (typeof window === "undefined") return getScholarships();
  return (scholCache ??= cached(scholFrom(() => getScholarships())))();
}
export function loadFx(): Promise<FxRates | null> {
  if (typeof window === "undefined") return getFxRates().catch(() => null);
  return (fxCache ??= cached(fxFrom(() => getFxRates())))().catch(() => null);
}
export async function loadLive(): Promise<LiveData> {
  const [u, s, fx] = await Promise.all([loadUniversities(), loadScholarships(), loadFx()]);
  return { universities: u.universities, scholarships: s.scholarships, fx, source: u.source };
}

export interface LiveData {
  universities: University[];
  scholarships: Scholarship[];
  fx: FxRates | null;
  source: "sanity" | "mock";
}

export function useLiveData(): { data: LiveData | null; loading: boolean } {
  const [data, setData] = useState<LiveData | null>(null);
  const [loading, setLoading] = useState(true);
  const fetchUnis = useUniversitiesFn();
  const fetchSchols = useScholarshipsFn();
  const fetchFx = useFxRatesFn();

  useEffect(() => {
    let live = true;
    Promise.all([fetchUnis(), fetchSchols(), fetchFx().catch(() => null)])
      .then(([u, s, fx]) => {
        if (live)
          setData({
            universities: u.universities,
            scholarships: s.scholarships,
            fx,
            source: u.source,
          });
      })
      .catch(() => {})
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [fetchUnis, fetchSchols, fetchFx]);

  return { data, loading };
}
