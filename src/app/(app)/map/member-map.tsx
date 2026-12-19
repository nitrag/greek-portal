"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import Link from "next/link";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource, Map as MlMap } from "maplibre-gl";
import { avatarSrc, initialsOf } from "@/lib/avatar";
import type { MapPin } from "@/server/map";

// worker files are copied to /public/maplibre by scripts/copy-maplibre.mjs
maplibregl.setWorkerUrl(`${window.location.origin}/maplibre/maplibre-gl-worker.mjs`);

const SRC = "members";

const cssColor = (name: string, fallback: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

/**
 * A bold font stack the loaded style's glyph server actually serves: borrowed from one of the style's own
 * text layers, since the font names differ per style. null when the style has no glyphs (then no count labels).
 */
function pickLabelFont(map: MlMap): string[] | null {
  const style = map.getStyle();
  if (!style.glyphs) return null;
  const stacks: string[][] = [];
  for (const l of style.layers) {
    const f = (l as { layout?: Record<string, unknown> }).layout?.["text-font"];
    if (Array.isArray(f) && f.length && f.every((x) => typeof x === "string")) stacks.push(f as string[]);
  }
  return stacks.find((f) => f.some((n) => /bold/i.test(n))) ?? stacks[0] ?? null;
}

// The "approximate location" ring around each pin is 1 km across (500 m radius).
const RING_RADIUS_METERS = 500;
const RING_MIN_ZOOM = 12.5;
// Web-Mercator ground resolution at zoom 0 with MapLibre's 512px tiles.
const METERS_PER_PX_Z0 = 40_075_016.686 / 512;

/** Pixel radius of the ring at zoom 0, at this latitude (the layer scales it per zoom). */
function ringPx(lat: number) {
  const metersPerPx = METERS_PER_PX_Z0 * Math.cos((lat * Math.PI) / 180);
  return RING_RADIUS_METERS / metersPerPx;
}

function toGeoJson(pins: MapPin[]) {
  return {
    type: "FeatureCollection" as const,
    features: pins.map((p) => ({
      type: "Feature" as const,
      geometry: { type: "Point" as const, coordinates: [p.lng, p.lat] },
      properties: { id: p.id, ringPx: ringPx(p.lat) },
    })),
  };
}

function fit(map: MlMap, pins: MapPin[], home: { center: [number, number]; zoom: number }) {
  if (!pins.length) {
    map.easeTo(home);
    return;
  }
  const b = new maplibregl.LngLatBounds();
  for (const p of pins) b.extend([p.lng, p.lat]);
  map.fitBounds(b, { padding: 60, maxZoom: 11, duration: 600 });
}

function popupContent(p: MapPin) {
  const el = document.createElement("div");
  el.className = "pr-7 text-sm";
  const add = (tag: string, text: string, cls: string) => {
    const n = document.createElement(tag);
    n.textContent = text;
    n.className = cls;
    el.appendChild(n);
    return n;
  };
  const head = document.createElement("div");
  head.className = "mb-1 flex items-center gap-2";
  if (p.photoVersion) {
    const img = document.createElement("img");
    img.src = avatarSrc(p.id, p.photoVersion);
    img.alt = p.name;
    img.width = img.height = 40;
    img.className = "size-10 shrink-0 rounded-full object-cover";
    head.appendChild(img);
  } else {
    const ini = document.createElement("span");
    ini.textContent = initialsOf(p.name);
    ini.setAttribute("aria-hidden", "true");
    ini.className = "inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-primary-soft text-sm font-semibold text-brand-primary";
    head.appendChild(ini);
  }
  const nm = document.createElement("div");
  nm.textContent = p.name;
  nm.className = "font-semibold text-gray-900";
  head.appendChild(nm);
  el.appendChild(head);
  if (p.classYear) add("div", `Class year ${p.classYear}`, "text-gray-600");
  const place = [p.city, p.state].filter(Boolean).join(", ");
  if (place) add("div", place, "text-gray-600");
  if (p.email) {
    const a = document.createElement("a");
    a.href = `mailto:${p.email}`;
    a.textContent = p.email;
    a.className = "mt-1 block break-all text-brand-primary underline";
    el.appendChild(a);
  }
  const view = document.createElement("a");
  view.href = `/members/${p.id}`;
  view.textContent = "View profile";
  view.className = "mt-2 inline-block font-medium text-brand-primary underline";
  el.appendChild(view);
  return el;
}

export default function MemberMap({
  pins,
  styleUrl,
  center,
  zoom,
  notice,
}: {
  pins: MapPin[];
  styleUrl: string;
  /** [lng, lat] initial view; "clear filters" returns here */
  center: [number, number];
  zoom: number;
  notice?: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const loaded = useRef(false);
  const pinsRef = useRef(pins);
  const [query, setQuery] = useState("");
  const [year, setYear] = useState("");
  const [city, setCity] = useState("");
  const [open, setOpen] = useState(false);
  const [mapError, setMapError] = useState(false);

  const years = useMemo(
    () => [...new Set(pins.map((p) => p.classYear).filter((y): y is number => y != null))].sort((a, b) => b - a),
    [pins],
  );
  const cities = useMemo(
    () =>
      [...new Set(pins.map((p) => [p.city, p.state].filter(Boolean).join(", ")).filter(Boolean))].sort((a, b) =>
        a.localeCompare(b),
      ),
    [pins],
  );
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return pins.filter(
      (p) =>
        (!q || p.name.toLowerCase().includes(q)) &&
        (!year || String(p.classYear) === year) &&
        (!city || [p.city, p.state].filter(Boolean).join(", ") === city),
    );
  }, [pins, query, year, city]);
  const shownRef = useRef(shown);
  const homeRef = useRef({ center, zoom });

  // create the map once
  useEffect(() => {
    if (!box.current) return;
    const map = new maplibregl.Map({
      container: box.current,
      style: styleUrl,
      center: homeRef.current.center,
      zoom: homeRef.current.zoom,
      maxZoom: 14,
      attributionControl: { compact: true },
    });
    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    const timer = window.setTimeout(() => {
      if (!loaded.current) setMapError(true);
    }, 20_000);

    map.on("load", () => {
      loaded.current = true;
      setMapError(false);
      map.addSource(SRC, {
        type: "geojson",
        data: toGeoJson(shownRef.current),
        cluster: true,
        clusterRadius: 45,
        clusterMaxZoom: 12,
      });
      map.addLayer({
        id: "clusters",
        type: "circle",
        source: SRC,
        filter: ["has", "point_count"],
        paint: {
          "circle-color": cssColor("--brand-primary", "#2F4B8A"),
          "circle-radius": ["step", ["get", "point_count"], 16, 10, 20, 50, 26],
          "circle-stroke-width": 2,
          "circle-stroke-color": "#ffffff",
        },
      });
      const labelFont = pickLabelFont(map);
      if (labelFont) {
        map.addLayer({
          id: "cluster-count",
          type: "symbol",
          source: SRC,
          filter: ["has", "point_count"],
          layout: {
            "text-field": ["get", "point_count_abbreviated"],
            "text-size": 13,
            "text-font": labelFont,
          },
          paint: { "text-color": "#ffffff" },
        });
      }
      // 1 km-wide ring under each pin, so it reads as an approximate area rather than an exact spot.
      // Pixel size doubles per zoom level, so an exponential(2) ramp keeps it 1 km on the ground.
      map.addLayer({
        id: "pin-rings",
        type: "circle",
        source: SRC,
        minzoom: RING_MIN_ZOOM,
        filter: ["!", ["has", "point_count"]],
        paint: {
          "circle-radius": [
            "interpolate",
            ["exponential", 2],
            ["zoom"],
            0,
            ["get", "ringPx"],
            24,
            ["*", ["get", "ringPx"], 2 ** 24],
          ],
          "circle-color": "#2563EB",
          "circle-opacity": 0.1,
          "circle-stroke-width": 2,
          "circle-stroke-color": "#2563EB",
          "circle-stroke-opacity": 0.7,
          "circle-pitch-alignment": "map",
        },
      });
      map.addLayer({
        id: "pins",
        type: "circle",
        source: SRC,
        filter: ["!", ["has", "point_count"]],
        paint: {
          "circle-color": cssColor("--brand-accent", "#C0392B"),
          "circle-radius": 7,
          "circle-stroke-width": 2,
          "circle-stroke-color": "#ffffff",
        },
      });

      map.on("click", "clusters", async (e) => {
        const f = map.queryRenderedFeatures(e.point, { layers: ["clusters"] })[0];
        if (!f) return;
        const src = map.getSource(SRC) as GeoJSONSource;
        const zoom = await src.getClusterExpansionZoom(f.properties.cluster_id);
        map.easeTo({ center: (f.geometry as GeoJSON.Point).coordinates as [number, number], zoom: Math.min(zoom + 0.5, 14) });
      });
      map.on("click", "pins", (e) => {
        const f = e.features?.[0];
        const pin = pinsRef.current.find((p) => p.id === f?.properties?.id);
        if (!pin) return;
        new maplibregl.Popup({ offset: 12, maxWidth: "260px" })
          .setLngLat([pin.lng, pin.lat])
          .setDOMContent(popupContent(pin))
          .addTo(map);
      });
      for (const l of ["clusters", "pins"]) {
        map.on("mouseenter", l, () => (map.getCanvas().style.cursor = "pointer"));
        map.on("mouseleave", l, () => (map.getCanvas().style.cursor = ""));
      }
      document.body.dataset.mapReady = "1";
    });

    return () => {
      window.clearTimeout(timer);
      delete document.body.dataset.mapReady;
      loaded.current = false;
      map.remove();
      mapRef.current = null;
    };
  }, [styleUrl]);

  // filters: rebuild source data and re-fit
  useEffect(() => {
    shownRef.current = shown;
    const map = mapRef.current;
    if (!map || !loaded.current) return;
    (map.getSource(SRC) as GeoJSONSource | undefined)?.setData(toGeoJson(shown));
    if (query || year || city) fit(map, shown, homeRef.current);
    else map.easeTo(homeRef.current);
  }, [shown, query, year, city]);

  const filtersActive = Boolean(query || year || city);

  return (
    <div className="isolate -mx-4 -my-6 flex h-[calc(100dvh-7.5rem)] min-h-[420px] flex-col sm:mx-0 sm:my-0 sm:h-[calc(100dvh-9rem)] sm:overflow-hidden sm:rounded-lg sm:border sm:border-gray-200">
      {notice}
      <div className="relative z-10 border-b border-gray-200 bg-white px-3 py-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="btn-ghost !px-3 !py-1.5 sm:hidden"
            aria-expanded={open}
            onClick={() => setOpen((o) => !o)}
          >
            Filters{filtersActive ? " •" : ""}
          </button>
          <span className="ml-auto text-sm text-gray-600 sm:order-last" data-testid="map-count" aria-live="polite">
            {shown.length} {shown.length === 1 ? "member" : "members"} shown
          </span>
          <div className={`${open ? "flex" : "hidden"} absolute left-0 right-0 top-full z-10 flex-col gap-2 border-b border-gray-200 bg-white p-3 sm:static sm:flex sm:flex-1 sm:flex-row sm:border-0 sm:p-0`}>
            <input
              type="search"
              className="input sm:max-w-56"
              placeholder="Search by name"
              aria-label="Search by name"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <select className="input sm:max-w-40" aria-label="Class year" value={year} onChange={(e) => setYear(e.target.value)}>
              <option value="">All class years</option>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
            <select className="input sm:max-w-56" aria-label="City" value={city} onChange={(e) => setCity(e.target.value)}>
              <option value="">All cities</option>
              {cities.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            {filtersActive && (
              <button
                type="button"
                className="btn-ghost !py-1.5"
                onClick={() => {
                  setQuery("");
                  setYear("");
                  setCity("");
                }}
              >
                Clear
              </button>
            )}
          </div>
        </div>
      </div>
      <div className="relative flex-1 bg-gray-100">
        <div className="absolute inset-0">
          <div ref={box} className="h-full w-full" />
        </div>
        {mapError && (
          <p className="absolute inset-x-0 top-4 mx-auto w-fit rounded bg-white px-3 py-2 text-sm text-red-700 shadow">
            The map tiles could not be loaded.
          </p>
        )}
        <p className="pointer-events-auto absolute bottom-6 left-2 z-[1] max-w-[70%] rounded bg-white/90 px-2 py-1 text-xs text-gray-700 shadow-sm">
          Locations are approximate (~1 km). Change visibility in your{" "}
          <Link href="/profile" className="text-brand-primary underline">
            profile
          </Link>
          .
        </p>
      </div>
    </div>
  );
}
