import type { MetadataRoute } from "next";
import { lakes } from "@/lib/data";
import { SITE } from "@/lib/site";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const pages = ["", "/play", "/methods", "/data", ...lakes.map((l) => `/lakes/${l.slug}`)];
  return pages.map((path) => ({ url: SITE + path }));
}
