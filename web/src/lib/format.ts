const DAY = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export const formatDate = (iso: string) => DAY.format(new Date(`${iso.slice(0, 10)}T00:00:00Z`));

export function formatArea(km2: number): string {
  return km2.toFixed(km2 >= 1 ? 2 : 3);
}

export const LAKE_TYPES: Record<string, string> = {
  ice_dammed: "Dammed by ice",
  proglacial: "At a glacier’s front",
  debris_dammed: "Dammed by debris",
  landslide_dammed: "Dammed by a landslide",
  other_glacial: "Not classified",
};

export const CONFIDENCE: Record<string, string> = {
  high: "High confidence",
  medium: "Medium confidence",
  low: "Low confidence",
};

export const STATUS: Record<string, string> = {
  cloudy: "Hidden by cloud",
  frozen: "Frozen or snow-covered",
  shaded: "In mountain shadow",
};
