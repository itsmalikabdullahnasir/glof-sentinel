import type { MetadataRoute } from "next";
import { lakes } from "@/lib/data";
import { SITE } from "@/lib/site";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const pages = ["", "/play", "/3d", "/flood", "/methods", "/data", ...lakes.flatMap((l) => [`/lakes/${l.slug}`, `/3d/${l.slug}`])];
  return pages.map((path) => ({ url: SITE + path }));
}
