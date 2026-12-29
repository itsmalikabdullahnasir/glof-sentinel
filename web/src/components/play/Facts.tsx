import Link from "next/link";
import { lakes } from "@/lib/data";

const images = lakes.reduce((sum, l) => sum + l.images, 0);
const hidden = lakes.reduce((sum, l) => sum + (l.status.cloudy ?? 0), 0);

const source = "link whitespace-nowrap";

/** What the game gets from real life, and what it makes up. */
export function Facts() {
  return (
    <div className="mx-auto max-w-6xl px-4 pt-16 sm:px-6">
      <h2 className="text-3xl font-bold">What is true in this game</h2>
      <div className="mt-8 grid gap-x-12 gap-y-9 md:grid-cols-2">
        <section>
          <h3 className="text-xl font-bold">What a glacial lake outburst flood is</h3>
          <p className="mt-2">
            Meltwater from a glacier collects behind ice, or behind the loose rock a glacier leaves
            as it shrinks. When the lake gets too full or its bank gives way, the water breaks out
            and rushes down the valley. Such floods take bridges, homes and fields with them.{" "}
            <a className={source} href="https://www.rferl.org/a/pakistan-mountain-villages-floods-melting-glaciers/32696883.html">
              RFE/RL
            </a>
          </p>
        </section>
        <section>
          <h3 className="text-xl font-bold">One phone call can empty a village</h3>
          <p className="mt-2">
            On 22 August 2025, at about three in the morning, a flood came down on villages in Ghizer.
            The shepherd Wasiyat Khan was near the glacier and phoned to warn them. Of 906 houses,
            330 were badly damaged. No deaths were reported.{" "}
            <a className={source} href="https://www.dawn.com/news/1935018">
              Dawn
            </a>
          </p>
        </section>
        <section>
          <h3 className="text-xl font-bold">Sirens and gauges can fail</h3>
          <p className="mt-2">
            In Lunana, Bhutan, the sirens did not sound in the floods of 2019 and 2023. In 2023 the wave
            destroyed the sensors. Most people first noticed the roar of the river and the shaking
            ground, and then the phone calls of family and friends.{" "}
            <a
              className={source}
              href="https://preparecenter.org/resource/public-warning-and-evacuation-experiences-during-recent-glof-events-2019-and-2023-and-recommendations-for-future-preparedness-insights-from-lunana-bhutan/"
            >
              Prepare Center
            </a>
          </p>
        </section>
        <section>
          <h3 className="text-xl font-bold">A satellite cannot sound the alarm</h3>
          <p className="mt-2">
            It passes every few days and cannot see through cloud. Of the {images.toLocaleString("en-GB")} images
            this site has checked, {Math.round((hidden / images) * 100)}% were too cloudy to show the lake.
            Cloud shadow can also look like water, so this project never acts on a single picture.{" "}
            <Link href="/methods" className={source}>
              How it works
            </Link>
          </p>
        </section>
      </div>
      <section className="mt-12 rounded-lg border border-line bg-card p-5 sm:p-7">
        <h2 className="text-xl font-bold">What is made up</h2>
        <p className="mt-2 max-w-3xl">
          The village names and their distances down the river come from OpenStreetMap. Everything else
          is simplified for play: the shape of the valley, the number of people, how fast the water
          and the people move, the phones, sirens and runners, and how much a false alarm slows people
          down. The rounds are imagined, and no real flood is shown. This is not a flood map. If you live
          below a glacier, follow the advice of NDMA, GBDMA and PMD.
        </p>
      </section>
    </div>
  );
}
