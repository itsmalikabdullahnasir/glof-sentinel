// The three valleys. Names and river distances of villages come from data/settlements.json
// (OpenStreetMap). Everything else, people and times included, is simplified for play.

export type Village = {
  id: string;
  name: string;
  /** Distance down the river from the lake, from data/settlements.json. */
  km: number;
  /** Made up for play. */
  people: number;
  /** Place in the drawn valley: along it, and which bank (-1 far side, 1 near side). */
  x: number;
  side: -1 | 1;
  siren?: boolean;
  /** Phones do not work here. */
  noSignal?: boolean;
  /** Its high ground is on the other side of the river. */
  overBridge?: boolean;
  /** Seconds from the alarm until the water is here. Checked against the water itself in tests. */
  arrival: number;
};

export type Light = "day" | "dusk" | "night";

export type Level = {
  id: "darkut" | "chatiboi" | "shisper";
  lake: string;
  title: string;
  light: Light;
  dam: "moraine" | "ice";
  /** What the lake is like today, for the start screen. */
  about: string;
  calls: number;
  runnerAt: number;
  /** Seconds a whole village needs to walk up after a clear warning. */
  climb: number;
  /** How fast the drawn water runs. */
  pace: number;
  /** Chance that the first alarm of a round is false. */
  falseFirst: number;
  bridge?: { x: number; travellers: number; arrival: number };
  villages: Village[];
  seed: number;
};

export const LEVELS: Level[] = [
  {
    id: "darkut",
    lake: "Lake near Darkut",
    title: "One valley, one alarm",
    light: "day",
    dam: "moraine",
    about: "A shallow, muddy lake above the village of Darkut. In this round the alarm is real.",
    calls: 4,
    runnerAt: 1,
    climb: 25,
    pace: 0.7,
    falseFirst: 0,
    seed: 11,
    villages: [
      { id: "darkut", name: "Darkut", km: 3.1, people: 240, x: 128, side: 1, arrival: 35 },
      { id: "umelsat", name: "Umelsat", km: 13.2, people: 110, x: 178, side: -1, arrival: 59 },
      { id: "tirsat", name: "Tirsat", km: 16.1, people: 160, x: 226, side: 1, siren: true, arrival: 98 },
      { id: "hundur", name: "Hundur", km: 20.6, people: 210, x: 272, side: -1, noSignal: true, arrival: 143 },
    ],
  },
  {
    id: "chatiboi",
    lake: "Chatiboi Glacier lake",
    title: "Is the alarm true?",
    light: "dusk",
    dam: "moraine",
    about: "The lake that grew by nearly half in a year. Here an alarm may be false, and the bridge has to close.",
    calls: 4,
    runnerAt: 2,
    climb: 24,
    pace: 0.7,
    falseFirst: 0.5,
    seed: 23,
    bridge: { x: 226, travellers: 40, arrival: 90 },
    villages: [
      { id: "wadinkot", name: "Wadinkot", km: 2.1, people: 130, x: 122, side: -1, arrival: 33 },
      { id: "khismanja", name: "Khismanja", km: 7.6, people: 90, x: 162, side: 1, noSignal: true, arrival: 62 },
      { id: "faizabad", name: "Faizabad", km: 14.7, people: 170, x: 200, side: -1, siren: true, arrival: 99 },
      { id: "kankhum", name: "Kankhum", km: 19.4, people: 140, x: 244, side: 1, overBridge: true, arrival: 118 },
      { id: "ghaireroom", name: "Ghaireroom", km: 23.3, people: 200, x: 288, side: -1, arrival: 139 },
    ],
  },
  {
    id: "shisper",
    lake: "Shisper",
    title: "Night on the ice dam",
    light: "night",
    dam: "ice",
    about: "Ice has blocked this valley again and again. The last flood was in May 2022, and there is no lake today. This night is imagined.",
    calls: 4,
    runnerAt: 2,
    climb: 29,
    pace: 0.75,
    falseFirst: 0.5,
    seed: 37,
    bridge: { x: 140, travellers: 60, arrival: 37 },
    villages: [
      { id: "hasanabad", name: "Hasanabad", km: 8.9, people: 260, x: 126, side: -1, siren: true, arrival: 38 },
      { id: "shayar", name: "Shayar Nagar", km: 10.5, people: 120, x: 158, side: 1, arrival: 53 },
      { id: "hakucher", name: "Hakucher Nagar", km: 12.4, people: 90, x: 188, side: -1, noSignal: true, arrival: 65 },
      { id: "murtazabad", name: "Murtazabad", km: 13.9, people: 230, x: 220, side: 1, siren: true, arrival: 90 },
      { id: "minapin", name: "Minapin", km: 21.9, people: 180, x: 256, side: -1, arrival: 125 },
      { id: "pisan", name: "Pisan", km: 23.8, people: 140, x: 294, side: 1, arrival: 135 },
    ],
  },
];
