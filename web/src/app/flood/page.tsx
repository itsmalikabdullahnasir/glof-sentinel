import type { Metadata } from "next";
import Link from "next/link";
import { FloodGame, type FloodLake } from "@/components/FloodGame";
import levels from "@/flood/levels.json";
import type { Level } from "@/flood/rules";
import { getLand, lakes } from "@/lib/data";
import { SITE } from "@/lib/site";

const description = "A glacier lake breaks out over real mountains in 3D. Draw walls and dig channels to turn the water away from the homes.";
export const metadata: Metadata = {
  title: "Turn the water",
  description,
  openGraph: { title: "Turn the water", description, images: [{ url: `${SITE}/flood.webp`, width: 1600, height: 600 }] },
  alternates: { canonical: `${SITE}/flood` },
};

export default function Page() {
  const list = Object.entries(levels as Record<string, Level>).map(([slug, level]): FloodLake => {
    const { km, spot } = getLand(slug);
    return { slug, name: lakes.find((l) => l.slug === slug)!.name, land: { km, spot }, level };
  });
  return (
    <>
      <FloodGame lakes={list} />
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <section className="mt-14 grid gap-x-12 gap-y-6 md:grid-cols-2">
          <div>
            <h2 className="text-2xl font-bold">What is real</h2>
            <p className="mt-4">
              The mountains, from the Copernicus elevation model, one height every 47 m. The water moves by the
              equations of a flood model that researchers use,{" "}
              <a className="link" href="https://gmd.copernicus.org/articles/14/3577/2021/">LISFLOOD-FP</a>. It runs in your
              browser, about 80 times faster than time.
            </p>
          </div>
          <div>
            <h2 className="text-2xl font-bold">What is made up</h2>
            <p className="mt-4">
              The homes, and the flood itself. Every lake here lets out the same 6 million cubic metres in 20 minutes. Nobody
              says that these lakes will do that. A wall is 10 m high and stands at once. Water, walls and homes are drawn
              taller, so that you can see them. For real advice follow the NDMA, GBDMA and PMD.
            </p>
          </div>
        </section>
        <p className="mt-10"><Link href="/play" className="link">In the other game you have a radio in place of walls</Link></p>
      </div>
    </>
  );
}
