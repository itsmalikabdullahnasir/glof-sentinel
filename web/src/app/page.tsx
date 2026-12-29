import type { Metadata } from "next";
import Link from "next/link";
import { Change } from "@/components/Change";
import { LakeMap } from "@/components/LakeMap";
import { Silhouette } from "@/components/Silhouette";
import { getViews, lakes, lastRun, years } from "@/lib/data";
import { formatArea, formatDate } from "@/lib/format";
import { SITE } from "@/lib/site";
import type { Lake } from "@/lib/types";

export const metadata: Metadata = { alternates: { canonical: SITE } };

const regions = [...new Set(lakes.map((l) => l.region))].sort();

function Row({ lake }: { lake: Lake }) {
  const views = getViews(lake.slug);
  const [first, last] = years.map((y) => views[y]);
  return (
    <tr className="relative border-t border-line hover:bg-milk/40">
      <td className="hidden py-2 pl-4 sm:table-cell">
        {first && last && <Silhouette before={first} after={last} />}
      </td>
      <th scope="row" className="py-3 pr-2 pl-4 text-left font-semibold sm:px-4">
        <Link href={`/lakes/${lake.slug}`} className="after:absolute after:inset-0 hover:text-lake">
          {lake.name}
        </Link>
        {lake.is_control && <span className="block font-normal text-muted">Control lake</span>}
      </th>
      <td className="px-2 py-3 whitespace-nowrap sm:px-4">
        {lake.latest ? (
          <>
            {lake.latest.area > 0 ? `${formatArea(lake.latest.area)} km²` : "No lake"}
            <span className="block text-[0.95rem] text-muted">{formatDate(lake.latest.date)}</span>
          </>
        ) : (
          <span className="text-muted">None yet</span>
        )}
      </td>
      <td className="px-2 py-3 sm:px-4">
        <Change change={lake.change} />
      </td>
    </tr>
  );
}

export default function Home() {
  const changed = lakes.filter((l) => /^(grew|shrank)/.test(l.change));
  const points = lakes.map((l) => ({
    id: l.slug,
    name: l.name,
    lon: l.seed_lon,
    lat: l.seed_lat,
    area: l.seasons[years[1]]?.area ?? l.latest?.area ?? 0,
  }));
  return (
    <div className="mx-auto max-w-6xl px-4 sm:px-6">
      <section className="grid items-end gap-x-12 gap-y-6 pt-12 pb-8 lg:grid-cols-[3fr_2fr]">
        <h1 className="text-4xl font-bold sm:text-5xl">
          {lakes.length} mountain lakes, measured from space every week
        </h1>
        <div className="space-y-3">
          <p>
            Glacial lakes in Gilgit-Baltistan and Chitral can burst and flood the valleys below. This
            site shows how large each one is, and how far each measurement can be trusted.
          </p>
          <p className="text-muted">
            Newest image: {formatDate(lastRun.newest_image)}. Last checked:{" "}
            {formatDate(lastRun.finished_at)}.
          </p>
        </div>
      </section>
      <LakeMap
        label="Map of the tracked lakes. The same lakes are listed in the table below."
        lakes={points}
        className="h-[26rem] sm:h-[34rem]"
      />
      <section className="mt-14">
        <h2 className="text-2xl font-bold">What changed from {years[0]} to {years[1]}</h2>
        <p className="mt-3 max-w-3xl">
          {changed.length > 0 ? (
            <>
              {changed.map((l, i) => (
                <span key={l.slug}>
                  {i > 0 && ", "}
                  <Link href={`/lakes/${l.slug}`} className="link">
                    {l.name}
                  </Link>{" "}
                  {l.change.replace(/[+-]/, "")}
                </span>
              ))}
              . No other lake had a change larger than the measurement uncertainty.
            </>
          ) : (
            "No lake had a change larger than the measurement uncertainty."
          )}{" "}
          Lakes swell every summer, so each is compared with itself in the same season, 1 August to
          15 October.
        </p>
      </section>
      {regions.map((region) => (
        <section key={region} className="mt-12">
          <h2 className="text-2xl font-bold">{region}</h2>
          <div className="mt-4 overflow-x-auto rounded-lg border border-line bg-card">
            <table className="w-full">
              <thead className="text-left text-[0.95rem] text-muted">
                <tr>
                  <th scope="col" className="hidden w-28 py-3 pl-4 font-normal sm:table-cell">
                    Shape
                  </th>
                  <th scope="col" className="py-3 pr-2 pl-4 font-normal sm:px-4">Lake</th>
                  <th scope="col" className="px-2 py-3 font-normal sm:px-4">Latest trusted area</th>
                  <th scope="col" className="px-2 py-3 font-normal sm:px-4">
                    Late summer {years[0]} to {years[1]}
                  </th>
                </tr>
              </thead>
              <tbody>
                {lakes
                  .filter((l) => l.region === region)
                  .sort((a, b) => a.name.localeCompare(b.name))
                  .map((l) => (
                    <Row key={l.slug} lake={l} />
                  ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
      <p className="mt-4 text-[0.95rem] text-muted">
        Shapes: the dark line is late summer {years[0]} and the filled area is {years[1]}. They are
        not drawn to a common scale. From December to April most lakes are frozen, cloudy or in
        mountain shadow, so the latest area can be months old.
      </p>
    </div>
  );
}
