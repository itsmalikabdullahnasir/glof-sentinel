export type Reading = {
  date: string;
  area: number;
  uncertainty: number;
  confidence: "high" | "medium" | "low";
};

export type Season = { readings: number; area: number; uncertainty: number; by_hand: boolean };

export type Lake = {
  slug: string;
  name: string;
  region: string;
  lake_type: string;
  is_control: boolean;
  seed_lon: number;
  seed_lat: number;
  suparco_id: number | null;
  latest: Reading | null;
  images: number;
  trusted: number;
  status: Partial<Record<Status, number>>;
  seasons: Record<string, Season | null>;
  change: string;
};

export type Status = "ok" | "cloudy" | "frozen" | "shaded";

export type Observation = {
  date: string;
  status: Status;
  area: number | null;
  uncertainty: number | null;
  confidence: Reading["confidence"] | null;
  scene: string;
};

export type View = {
  date: string;
  area_km2: number;
  uncertainty_km2: number;
  confidence: Reading["confidence"];
  by_hand: boolean;
  image: string;
  aspect: number;
  path: string;
  outline: GeoJSON.MultiPolygon;
};

export type Settlement = { name: string; lon: number; lat: number; river_km: number };
