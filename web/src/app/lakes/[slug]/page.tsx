import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AreaChart } from "@/components/AreaChart";
import { Change } from "@/components/Change";
import { Compare } from "@/components/Compare";
import { LakeFilm } from "@/components/LakeFilm";
import { LakeMap } from "@/components/LakeMap";
import { filmDays, getFilm, getNote, getObservations, getSettlements, getViews, lakes, years } from "@/lib/data";
import { CONFIDENCE, formatArea, formatDate, LAKE_TYPES, STATUS } from "@/lib/format";
import { file, SITE } from "@/lib/site";

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => lakes.map(({ slug }) => ({ slug }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const lake = lakes.find((l) => l.slug === slug);
  return {
    title: lake?.name,
    description: getNote(slug),
    alternates: { canonical: `${SITE}/lakes/${slug}` },
  };
}

export default async function LakePage({ params }: Props) {
  const { slug } = await params;
  const lake = lakes.find((l) => l.slug === slug);
  if (!lake) notFound();
  const views = getViews(slug);
  const [before, after] = years.map((y) => views[y]);
  const observations = getObservations(slug);
  const film = getFilm(lake);
  const compare = before && after && <Compare name={lake.name} before={before} after={after} />;
  const settlements = getSettlements(slug);
  const place = { id: slug, name: lake.name, lon: lake.seed_lon, lat: lake.seed_lat, area: 0 };
  const facts: [string, React.ReactNode][] = [
    [
      "Latest trusted area",
      lake.latest
        ? `${lake.latest.area > 0 ? `${formatArea(lake.latest.area)} ± ${formatArea(lake.latest.uncertainty)} km²` : "No lake"}, ${formatDate(lake.latest.date)}`
        : "None yet",
    ],
    [`Late summer ${years[0]} to ${years[1]}`, <Change key="change" change={lake.change} />],
    ["Kind of lake", LAKE_TYPES[lake.lake_type]],
    ["Position", `${lake.seed_lat.toFixed(3)}° N, ${lake.seed_lon.toFixed(3)}° E`],
    ["Images checked", `${lake.images}, of which ${lake.trusted} gave a trusted area`],
  ];
  if (lake.suparco_id) facts.push(["Number on SUPARCO’s list", lake.suparco_id]);

  return (
    <div className="mx-auto max-w-6xl px-4 pt-10 sm:px-6">
      <p className="text-muted">{lake.region}</p>
      <h1 className="mt-1 text-4xl font-bold sm:text-5xl">{lake.name}</h1>
      <p className="mt-3">
        <Link href={`/3d/${lake.slug}`} className="link">
          See it in 3D
        </Link>
      </p>
      <div className="mt-8 grid gap-x-12 gap-y-10 md:grid-cols-[3fr_2fr]">
        <div>
          {film ? (
            <LakeFilm
              film={film}
              images={[before, after].filter(Boolean).map((v) => v.image)}
              from={filmDays[0]}
              to={filmDays[1]}
            />
          ) : (
            (compare ?? <p className="text-muted">No clear late summer image yet.</p>)
          )}
        </div>
        <div>
          <p>{getNote(slug)}</p>
          <dl className="mt-6">
            {facts.map(([term, value]) => (
              <div key={term} className="border-t border-line py-2.5">
                <dt className="text-[0.95rem] text-muted">{term}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      {film && (
        <p className="mt-6 max-w-3xl text-[0.95rem] text-muted">
          How the film is made: only the areas and the two late summer outlines are measured. The
          shore on other days is moved in or out from those outlines until it covers the measured
          area. The film uses the middle of every three readings, so a single odd one does not show.
        </p>
      )}
      {film && compare && (
        <section className="mt-16">
          <h2 className="mb-5 text-2xl font-bold">Two summers, side by side</h2>
          {compare}
        </section>
      )}

      <section className="mt-16">
        <h2 className="mb-5 text-2xl font-bold">Area over time</h2>
        <AreaChart name={lake.name} observations={observations} />
        <details className="mt-5">
          <summary className="cursor-pointer py-1 text-lake">Show all readings as a table</summary>
          <div className="mt-3 max-h-96 overflow-auto rounded-lg border border-line bg-card">
            <table className="w-full min-w-[32rem] text-left">
              <thead className="sticky top-0 bg-card">
                <tr>
                  {["Date", "Result", "Area (km²)", "Uncertainty (km²)"].map((h) => (
                    <th key={h} scope="col" className="px-4 py-2 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {observations.toReversed().map((o) => (
                  <tr key={o.scene} className="border-t border-line">
                    <td className="px-4 py-1.5">{formatDate(o.date)}</td>
                    <td className="px-4 py-1.5">
                      {o.confidence ? CONFIDENCE[o.confidence] : STATUS[o.status]}
                    </td>
                    <td className="px-4 py-1.5">{o.area?.toFixed(4)}</td>
                    <td className="px-4 py-1.5">{o.uncertainty?.toFixed(4)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
        <p className="mt-3">
          <a href={file(`observations/${slug}.csv`)} download className="link">
            Download these readings (CSV)
          </a>
        </p>
      </section>

      <section className="mt-16">
        <h2 className="text-2xl font-bold">Settlements down the valley</h2>
        <p className="mt-3 max-w-3xl">
          {settlements.length > 0
            ? "Places close to the river within 30 km below the lake. This is not a flood zone: it does not say how far a flood would reach, and small places may be missing."
            : "OpenStreetMap shows no settlement close to the river within 30 km below this lake. Small places may be missing from the map."}
        </p>
        <div className="mt-5 grid gap-6 lg:grid-cols-[3fr_2fr]">
          <LakeMap
            label={`Map of ${lake.name} and the settlements below it`}
            lakes={[place]}
            outline={after?.outline ?? { type: "MultiPolygon", coordinates: [] }}
            settlements={settlements}
            className="h-96"
          />
          {settlements.length > 0 && (
            <div className="max-h-96 overflow-auto rounded-lg border border-line bg-card">
              <table className="w-full text-left">
                <thead className="sticky top-0 bg-card">
                  <tr>
                    <th scope="col" className="px-4 py-2 font-semibold">Settlement</th>
                    <th scope="col" className="px-4 py-2 font-semibold">Along the river</th>
                  </tr>
                </thead>
                <tbody>
                  {settlements.map((s) => (
                    <tr key={`${s.name}${s.lon}`} className="border-t border-line">
                      <td className="px-4 py-1.5">{s.name}</td>
                      <td className="px-4 py-1.5 whitespace-nowrap">{s.river_km} km</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
      <p className="mt-12">
        <Link href="/" className="link">
          All lakes
        </Link>
      </p>
    </div>
  );
}
