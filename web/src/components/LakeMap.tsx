"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import type { StyleSpecification } from "maplibre-gl";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { file } from "@/lib/site";

const STYLE = "https://tiles.openfreemap.org/styles/positron";

export type MapPoint = { id: string; name: string; lon: number; lat: number; area: number };

type Props = {
  label: string;
  lakes: MapPoint[];
  outline?: GeoJSON.MultiPolygon;
  settlements?: { name: string; lon: number; lat: number }[];
  className?: string;
};

const collection = (features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({
  type: "FeatureCollection",
  features,
});

const point = (p: { name: string; lon: number; lat: number }, extra = {}): GeoJSON.Feature => ({
  type: "Feature",
  geometry: { type: "Point", coordinates: [p.lon, p.lat] },
  properties: { name: p.name, ...extra },
});

export function LakeMap({ label, lakes, outline, settlements = [], className = "" }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const [failed, setFailed] = useState(false);
  const inputs = useRef({ lakes, outline, settlements, router });

  useEffect(() => {
    let map: import("maplibre-gl").Map | undefined;
    let cancelled = false;
    const { lakes, outline, settlements, router } = inputs.current;

    async function start() {
      const [maplibre, reply] = await Promise.all([import("maplibre-gl"), fetch(STYLE)]);
      const style: StyleSpecification = await reply.json();
      if (cancelled || !box.current) return;
      maplibre.setWorkerUrl(file("maplibre-gl-worker.mjs"));
      // Borders here are disputed, and lake sizes do not depend on them.
      style.layers = style.layers.filter((l) => !/boundary|country|state/.test(l.id));
      const bounds = new maplibre.LngLatBounds();
      for (const p of [...lakes, ...settlements]) bounds.extend([p.lon, p.lat]);
      map = new maplibre.Map({
        container: box.current,
        style,
        bounds,
        fitBoundsOptions: { padding: 50, maxZoom: 12.5 },
        cooperativeGestures: true,
        attributionControl: { compact: false },
      });
      map.addControl(new maplibre.NavigationControl({ showCompass: false }), "top-right");
      map.addControl(new maplibre.ScaleControl(), "bottom-left");
      map.on("load", () => {
        if (!map) return;
        const text = { "text-font": ["Noto Sans Regular"], "text-size": 13 };
        const halo = { "text-color": "#10262c", "text-halo-color": "#fff", "text-halo-width": 1.6 };
        if (outline) {
          map.addSource("outline", { type: "geojson", data: outline });
          map.addLayer({
            id: "outline",
            type: "fill",
            source: "outline",
            paint: { "fill-color": "#0d7580", "fill-opacity": 0.75 },
          });
        }
        map.addSource("settlements", {
          type: "geojson",
          data: collection(settlements.map((s) => point(s))),
        });
        map.addLayer({
          id: "settlements",
          type: "circle",
          source: "settlements",
          paint: {
            "circle-radius": 4.5,
            "circle-color": "#ffffff",
            "circle-stroke-color": "#10262c",
            "circle-stroke-width": 2,
          },
        });
        map.addLayer({
          id: "settlement-names",
          type: "symbol",
          source: "settlements",
          layout: {
            ...text,
            "text-field": ["get", "name"],
            "text-anchor": "left",
            "text-offset": [0.7, 0],
          },
          paint: halo,
        });
        map.addSource("lakes", {
          type: "geojson",
          data: collection(lakes.map((l) => point(l, { id: l.id, area: l.area }))),
        });
        map.addLayer({
          id: "lakes",
          type: "circle",
          source: "lakes",
          paint: {
            // Circle area follows lake area, with a smallest size that can still be clicked.
            "circle-radius": ["max", 6, ["*", 9, ["sqrt", ["get", "area"]]]],
            "circle-color": "#0d7580",
            "circle-opacity": outline ? 0 : 0.85,
            "circle-stroke-color": "#ffffff",
            "circle-stroke-width": outline ? 0 : 2,
          },
        });
        map.addLayer({
          id: "lake-names",
          type: "symbol",
          source: "lakes",
          layout: {
            ...text,
            "text-field": ["get", "name"],
            "text-variable-anchor": ["top", "bottom", "left", "right"],
            "text-radial-offset": 1.1,
          },
          paint: { ...halo, "text-color": "#0a4c57" },
        });
        if (outline) return;
        for (const layer of ["lakes", "lake-names"]) {
          map.on("click", layer, (e) => {
            const id = e.features?.[0]?.properties.id;
            if (id) router.push(`/lakes/${id}`);
          });
          map.on("mouseenter", layer, () => {
            if (map) map.getCanvas().style.cursor = "pointer";
          });
          map.on("mouseleave", layer, () => {
            if (map) map.getCanvas().style.cursor = "";
          });
        }
      });
    }

    start().catch(() => setFailed(true));
    return () => {
      cancelled = true;
      map?.remove();
    };
  }, []);

  return (
    <div className={`relative overflow-hidden rounded-lg border border-line ${className}`}>
      <div ref={box} role="region" aria-label={label} className="h-full w-full bg-milk/40" />
      {failed && (
        <p className="absolute inset-0 grid place-items-center p-6 text-center text-muted">
          The map could not be loaded. Everything it shows is also listed on this page.
        </p>
      )}
    </div>
  );
}
