import type { Metadata } from "next";
import Link from "next/link";
import { Change } from "@/components/Change";
import { LakeMap } from "@/components/LakeMap";
import { LakePlate } from "@/components/LakePlate";
import { Silhouette } from "@/components/Silhouette";
import { filmDays, getFilm, getViews, lakes, lastRun, years } from "@/lib/data";
import { formatArea, formatDate } from "@/lib/format";
import { BASE, SITE } from "@/lib/site";
import type { Lake } from "@/lib/types";

export const metadata: Metadata = { alternates: { canonical: SITE } };

const films = lakes.map(getFilm).filter((f) => f !== null);
const PLATE_NOTE = `The film shows two years of readings, with every lake at the same scale. Between two readings the shore is filled in evenly. Pale ice means no trusted reading: most lakes freeze or fall into mountain shadow in winter. ${lakes
  .filter((l) => !films.some((f) => f.slug === l.slug))
  .map((l) => l.name)
  .join(" and ")} had no trusted reading with water, so they are not drawn.`;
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
    <>
      <section className="bg-ink text-white">
        <div className="mx-auto grid max-w-[88rem] gap-x-14 gap-y-8 px-4 pt-10 pb-10 sm:px-6 lg:grid-cols-[21rem_1fr] lg:pt-14 xl:grid-cols-[25rem_1fr]">
          <div>
            <h1 className="text-4xl font-bold sm:text-5xl">
              {lakes.length} mountain lakes, measured from space every week
            </h1>
            <p className="mt-5 text-milk">
              Glacial lakes in Gilgit-Baltistan and Chitral can burst and flood the valleys below.
              This site shows how large each one is, and how far each measurement can be trusted.
            </p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link
                href="/play"
                className="rounded-md bg-amber px-5 py-3 font-semibold text-umber hover:bg-white"
              >
                Play: The valley below
              </Link>
              <a href="#map" className="rounded-md border border-milk/40 px-5 py-3 hover:border-white">
                See the map
              </a>
            </div>
            <p className="mt-7 text-[0.95rem] text-milk/75">
              Newest image: {formatDate(lastRun.newest_image)}. Last checked:{" "}
              {formatDate(lastRun.finished_at)}.
            </p>
            <p className="mt-5 max-w-md text-[0.95rem] text-milk/75 max-lg:hidden">{PLATE_NOTE}</p>
          </div>
          <LakePlate films={films} from={filmDays[0]} to={filmDays[1]} />
          <p className="text-[0.95rem] text-milk/75 lg:hidden">{PLATE_NOTE}</p>
        </div>
      </section>
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
      <h2 id="map" className="scroll-mt-6 pt-14 pb-5 text-2xl font-bold">Where they are</h2>
      <LakeMap
        label="Map of the tracked lakes. The same lakes are listed in the table below."
        lakes={points}
        className="h-[26rem] sm:h-[34rem]"
      />
      <section className="relative mt-14 overflow-hidden rounded-lg bg-ink text-white">
        {/* eslint-disable-next-line @next/next/no-img-element -- static export, already sized */}
        <img
          src={`${BASE}/flood.webp`}
          alt="A flood runs through a real mountain valley in 3D. Some of the small red houses are already under water."
          width={1600}
          height={600}
          loading="lazy"
          className="h-64 w-full object-cover object-[60%_50%] sm:h-[27rem]"
        />
        <div className="p-5 sm:absolute sm:inset-x-0 sm:bottom-0 sm:flex sm:items-end sm:justify-between sm:gap-10 sm:bg-ink/85 sm:px-8 sm:py-6">
          <div>
            <h2 className="text-2xl font-bold sm:text-3xl">Turn the water</h2>
            <p className="mt-2 max-w-2xl text-milk">
              A lake breaks out over real mountains. Draw walls, dig channels and keep the homes dry. Or just
              hold your finger on a peak and watch where the water goes.
            </p>
          </div>
          <Link
            href="/flood"
            className="mt-4 inline-block shrink-0 rounded-md bg-amber px-6 py-3 font-semibold text-umber hover:bg-white sm:mt-0"
          >
            Stop the flood
          </Link>
        </div>
      </section>
      <section className="relative mt-6 overflow-hidden rounded-lg bg-ink text-white">
        {/* eslint-disable-next-line @next/next/no-img-element -- static export, already sized */}
        <img
          src={`${BASE}/lakes3d.webp`}
          alt="The lake of Bashkar Gol in 3D, blue between steep brown mountains."
          width={1600}
          height={600}
          loading="lazy"
          className="h-64 w-full object-cover object-[48%_40%] sm:h-[27rem]"
        />
        <div className="p-5 sm:absolute sm:inset-x-0 sm:bottom-0 sm:flex sm:items-end sm:justify-between sm:gap-10 sm:bg-ink/85 sm:px-8 sm:py-6">
          <div>
            <h2 className="text-2xl font-bold sm:text-3xl">Fly to the lakes</h2>
            <p className="mt-2 max-w-2xl text-milk">
              The real mountains around all {lakes.length} lakes in 3D, true to scale. Turn them, go down to the
              shore and watch two years of water pass.
            </p>
          </div>
          <Link
            href="/3d"
            className="mt-4 inline-block shrink-0 rounded-md bg-amber px-6 py-3 font-semibold text-umber hover:bg-white sm:mt-0"
          >
            Open the 3D lakes
          </Link>
        </div>
      </section>
      <section className="relative mt-6 overflow-hidden rounded-lg bg-ink text-white">
        {/* eslint-disable-next-line @next/next/no-img-element -- static export, already sized */}
        <img
          src={`${BASE}/valley.webp`}
          alt="The valley of the game at night: a flood comes out of the cloud towards a village with lit windows and a bridge."
          width={1600}
          height={600}
          loading="lazy"
          className="h-64 w-full object-cover object-[35%_50%] sm:h-[27rem]"
        />
        <div className="p-5 sm:absolute sm:inset-x-0 sm:bottom-0 sm:flex sm:items-end sm:justify-between sm:gap-10 sm:bg-ink/85 sm:px-8 sm:py-6">
          <div>
            <h2 className="text-2xl font-bold sm:text-3xl">The valley below</h2>
            <p className="mt-2 max-w-2xl text-milk">
              A short game about warning time. A lake breaks its dam, and you have a radio, a few calls
              and some minutes. Whom do you warn first, and is the alarm even true?
            </p>
          </div>
          <Link
            href="/play"
            className="mt-4 inline-block shrink-0 rounded-md bg-amber px-6 py-3 font-semibold text-umber hover:bg-white sm:mt-0"
          >
            Play
          </Link>
        </div>
      </section>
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
    </>
  );
}
