import type { Metadata } from "next";
import { lakes, lastRun } from "@/lib/data";
import { formatDate } from "@/lib/format";
import { file, SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "Data",
  description: "Download every measurement, with sources and licences.",
  alternates: { canonical: `${SITE}/data` },
};

const COLUMNS = [
  ["date", "Day of the image, in UTC"],
  ["status", "ok, cloudy, frozen or shaded (by mountains)"],
  ["area_km2, uncertainty_km2", "Open water and its uncertainty, only when the status is ok"],
  ["confidence", "high, medium or low"],
  ["visible_pct", "Share of the search area that could be seen"],
  ["snow_pct, ice_pct", "Snow or ice in the search area, and on the lake"],
  ["scene_id", "Name of the Sentinel-2 image"],
  ["method_version", "Version of the measuring method"],
];

export default function Data() {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-12 sm:px-6">
      <article className="prose-page max-w-3xl">
        <h1 className="text-4xl font-bold sm:text-5xl">Data</h1>
        <p>
          Every measurement can be downloaded, including the cloudy and frozen images that gave no area.
          Last checked for new images: {formatDate(lastRun.finished_at)}.
        </p>
        <ul>
          <li>
            <a href={file("summary.json")} download>
              Summary of all lakes (JSON)
            </a>
          </li>
          <li>
            <a href={file("lakes.geojson")} download>
              Lakes and their search areas (GeoJSON)
            </a>
          </li>
        </ul>

        <h2>Readings of each lake (CSV)</h2>
        <ul className="sm:columns-2">
          {lakes.map((l) => (
            <li key={l.slug} className="break-inside-avoid">
              <a href={file(`observations/${l.slug}.csv`)} download>
                {l.name}
              </a>
            </li>
          ))}
        </ul>
        <p>The columns are:</p>
        <dl>
          {COLUMNS.map(([name, meaning]) => (
            <div key={name} className="border-t border-line py-2 sm:grid sm:grid-cols-[2fr_3fr] sm:gap-4">
              <dt className="font-semibold">{name}</dt>
              <dd>{meaning}</dd>
            </div>
          ))}
        </dl>

        <h2>Sources and credits</h2>
        <ul>
          <li>
            Satellite images: contains modified Copernicus Sentinel data 2024–{lastRun.newest_image.slice(0, 4)},
            read through Microsoft Planetary Computer.
          </li>
          <li>
            Elevation: produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and
            Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights
            reserved. The organisations in charge of the Copernicus programme by law or by delegation do not
            incur any liability for any use of the Copernicus WorldDEM-30.
          </li>
          <li>
            Starting outlines:{" "}
            <a href="https://doi.org/10.5281/zenodo.15476013">HKH-PK-2020 glacial lake inventory</a>, CC BY
            4.0.
          </li>
          <li>
            Choice of lakes:{" "}
            <a href="https://space4climate.gov.pk/glof-monitoring-status-05-august-2026/">
              SUPARCO’s monitoring list
            </a>
            . SUPARCO is not involved in this project.
          </li>
          <li>
            Settlements, some lake names and the base map: ©{" "}
            <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>, ODbL. Map tiles
            by <a href="https://openfreemap.org">OpenFreeMap</a>.
          </li>
        </ul>
        <p>
          None of these organisations has checked or endorsed this site. Corrections and local lake names are
          welcome as an{" "}
          <a href="https://github.com/itsmalikabdullahnasir/glof-sentinel/issues">issue on GitHub</a>.
        </p>
      </article>
    </div>
  );
}
