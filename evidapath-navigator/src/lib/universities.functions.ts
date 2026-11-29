import { createServerFn } from "@tanstack/react-start";
import { getUniversitiesFromSanity } from "./sanity.server";
import { UNIVERSITIES_DATA } from "./mock-data";
import type { University } from "./mock-data";
import { slugify } from "./paths";

// Reads verified university intelligence from Sanity (server-side). Falls back to
// the illustrative mock set only if Sanity is unreachable/misconfigured, so a
// data outage degrades to clearly-labeled placeholders rather than a broken page.
export const getUniversities = createServerFn({ method: "GET" }).handler(
  async (): Promise<{ universities: University[]; source: "sanity" | "mock" }> => {
    try {
      const universities = await getUniversitiesFromSanity();
      if (universities.length > 0) return { universities, source: "sanity" };
      return { universities: UNIVERSITIES_DATA, source: "mock" };
    } catch (err) {
      console.error("[universities] Sanity fetch failed, using mock fallback:", err);
      return { universities: UNIVERSITIES_DATA, source: "mock" };
    }
  },
);

// One university by its page slug, for the university and course pages: the browser
// downloads that university only, not the whole list. Null when it isn't in Sanity.
export const getUniversityBySlug = createServerFn({ method: "GET" })
  .validator((slug: unknown) => String(slug).slice(0, 200))
  .handler(async ({ data: slug }): Promise<University | null> => {
    const universities = await getUniversitiesFromSanity();
    return universities.find((u) => slugify(u.name) === slug) ?? null;
  });
