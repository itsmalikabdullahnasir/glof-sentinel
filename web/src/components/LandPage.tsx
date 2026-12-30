import Link from "next/link";
import { LandView } from "@/components/LandView";
import { filmDays, getFilm, getLand, lakes } from "@/lib/data";
import { formatDate } from "@/lib/format";

export function LandPage({ slug }: { slug: string }) {
  const lake = lakes.find((l) => l.slug === slug)!;
  const land = getLand(slug);
  const rows = lakes.map((l) => ({ slug: l.slug, name: l.name }));
  return (
    <>
      <LandView key={slug} slug={slug} name={lake.name} region={lake.region} land={land} film={getFilm(lake)} from={filmDays[0]} to={filmDays[1]} lakes={rows} />
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <section className="mt-14 grid gap-x-12 gap-y-6 md:grid-cols-2">
          <div>
            <h2 className="text-2xl font-bold">What you are looking at</h2>
            <p className="mt-4">
              A square of real ground, {land.km.toFixed(0)} km wide, from {land.low.toLocaleString("en")} m up to{" "}
              {land.high.toLocaleString("en")} m. Heights are true to scale. The mountains really are this steep.
            </p>
          </div>
          <div>
            <h2 className="text-2xl font-bold">What it is made from</h2>
            <p className="mt-4">
              Heights from the Copernicus elevation model of 2010 to 2015. Colours from the Sentinel-2 image of{" "}
              {formatDate(land.date)}. The lake follows our own measurements, drawn as flat water. White in place of blue
              means there was no trusted reading. Credits are on the <Link href="/data" className="link">data page</Link>.
            </p>
          </div>
        </section>
        <section className="mt-14">
          <h2 className="text-2xl font-bold">All {rows.length} lakes in 3D</h2>
          <ul className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {rows.map((l) => (
              <li key={l.slug}>
                <Link href={`/3d/${l.slug}`} aria-current={l.slug === slug ? "page" : undefined} className="group block overflow-hidden rounded-lg bg-ink text-white aria-[current]:outline-3 aria-[current]:outline-offset-2 aria-[current]:outline-lake">
                  {/* eslint-disable-next-line @next/next/no-img-element -- static export, already sized */}
                  <img src={getThumb(l.slug)} alt="" width={256} height={256} loading="lazy" className="aspect-[4/3] w-full object-cover transition-transform duration-500 group-hover:scale-105 motion-reduce:transition-none" />
                  <span className="block px-3 py-2.5 leading-snug">{l.name}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
const getThumb = (slug: string) => `${process.env.NEXT_PUBLIC_BASE_PATH ?? ""}/files/land/${slug}-small.webp`;
