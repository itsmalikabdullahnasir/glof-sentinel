import type { Metadata } from "next";
import Link from "next/link";
import { lakes } from "@/lib/data";
import { SITE } from "@/lib/site";

export const metadata: Metadata = {
  title: "How it works",
  description: "How the lakes are measured, how well it works and where it fails.",
  alternates: { canonical: `${SITE}/methods` },
};

const DOCS = "https://github.com/itsmalikabdullahnasir/glof-sentinel/blob/main/docs";

const CHECKS = [
  ["Typical area error", "15% or less", "4.3%"],
  ["Lakes within 25% of the inventory area", "at least 70%", "88%"],
  ["Trusted images showing a lake far too small", "at most 5%", "2.6%"],
  ["Lakes with a trusted reading", "at least 24 of 30", "25"],
];

export default function Methods() {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-12 sm:px-6">
      <article className="prose-page max-w-3xl">
        <h1 className="text-4xl font-bold sm:text-5xl">How it works</h1>
        <p>
          The European Sentinel-2 satellites photograph every lake here every few days. Once a week a
          program finds the new images, measures the open water in each and saves the result, along
          with how far it can be trusted.
        </p>

        <h2>From image to area</h2>
        <ul>
          <li>
            <strong>Water:</strong> each 10 m square gets a probability of being water from its colour
            in six bands, including infrared, compared with the ground around the lake.
          </li>
          <li>
            <strong>Shadow:</strong> mountain shadow looks like water, so it is worked out from
            elevation data and the sun’s position. A lake that is mostly in shadow gets no area.
          </li>
          <li>
            <strong>Cloud and ice:</strong> if less than 70% of the search area is visible, or the lake
            is under ice or snow, the image is recorded with the reason and no area.
          </li>
          <li>
            <strong>Uncertainty:</strong> it combines half a pixel along the shore, how sure the
            program is at the edges, and any part of the lake that was hidden.
          </li>
        </ul>

        <h2>What “trusted” means</h2>
        <p>
          Every area is rated high, medium or low. High needs at least 95% of the search area visible,
          almost no ice and an uncertainty of at most 15%. Medium allows 80%, some ice and 30%. High and
          medium count as trusted. Low confidence areas are shown in grey and never used for
          comparisons.
        </p>

        <h2>How well it works</h2>
        <p>
          The method was tested on 30 randomly chosen lakes that were never used to design it. The pass
          marks were set in advance:
        </p>
        <div className="overflow-x-auto rounded-lg border border-line bg-card">
          <table className="w-full min-w-[30rem] text-left">
            <thead>
              <tr>
                {["Check", "Pass mark", "Result"].map((h) => (
                  <th key={h} scope="col" className="px-4 py-2 font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {CHECKS.map((row) => (
                <tr key={row[0]} className="border-t border-line">
                  {row.map((cell) => (
                    <td key={cell} className="px-4 py-2">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          That covers autumn 2020 and lakes of at least 0.01 km². The shadow check was added afterwards. With
          it, the same images give 92% and no lake that is far too small, but they were no longer unseen.
        </p>
        <p>
          A second test, on unseen winter
          images, <strong>failed one of its four checks</strong>: two of seven trusted lake readings
          were far too small. Both were of one lake that had really shrunk. It gave no trusted false
          lake in 1,028 readings of dry ground. April and May are untested.{" "}
          <a href={`${DOCS}/milestone-3.md`}>All results, including failed versions</a> are published.
        </p>

        <h2>Where it fails</h2>
        <ul>
          <li>
            <strong>It is not a warning system.</strong> A lake can fill or burst between two images, and
            cloud can hide it for weeks.
          </li>
          <li>
            <strong>Lakes full of ice,</strong> such as <Link href="/lakes/shisper">Shisper</Link>: the
            method could not reliably detect the 2022 flood there.
          </li>
          <li>
            <strong>Glacier fronts:</strong> bare glacier ice can be mistaken for water, as at{" "}
            <Link href="/lakes/chatiboi">Chatiboi</Link> in 2025.
          </li>
          <li>
            <strong>Cloud shadow</strong> caused 7 false jumps in 903 trusted readings over two years. A
            sudden jump is therefore left out of the “latest” figure until a second image agrees.
          </li>
          <li>
            <strong>Winter:</strong> most lakes give no trusted area from December to April.
          </li>
          <li>
            <strong>Area only:</strong> depth, volume and the strength of the dam are not measured. This
            site does not say how dangerous a lake is.
          </li>
        </ul>

        <h2>How the lakes were chosen</h2>
        <p>
          Of the {lakes.length} lakes, {lakes.filter((l) => l.suparco_id).length} come from the list of
          potentially dangerous glacial lakes that SUPARCO, Pakistan’s space agency,{" "}
          <a href="https://space4climate.gov.pk/glof-monitoring-status-05-august-2026/">monitors</a>.
          The list gives no coordinates, so each lake was matched by map position and size, and SUPARCO
          has not confirmed the matches. The others were chosen to design and check the method. Two of
          them, Attabad and Borith, are controls.
        </p>
      </article>
    </div>
  );
}
