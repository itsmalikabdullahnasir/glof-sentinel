/** Set only for the copy on GitHub Pages, which lives under a folder. Empty on Vercel. */
export const BASE = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** The main address. Every copy of the site names this one as the original. */
export const MAIN_SITE = "https://glof-sentinel.vercel.app";

/** Vercel sets the variable while it builds. */
const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
export const SITE = host ? `https://${host}` : MAIN_SITE;

/** Address of a file in public/. Next.js adds the folder to links, but not to files. */
export const file = (path: string) => `${BASE}/files/${path}`;
