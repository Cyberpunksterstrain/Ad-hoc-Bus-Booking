"use client";

// The Singapore map with one label per bus. Leaflet only runs in the browser, so it is loaded inside an effect.
import { useEffect, useRef, useState } from "react";
import type * as L from "leaflet";
import type { LatLng } from "@/lib/dispatch/logic";

export type MapMarker = {
  plate: string;
  at: LatLng;
  idle: boolean;
  moving: boolean;
  tooltip: string; // HTML, already escaped
};

type Props = {
  markers: MapMarker[];
  selected: string | null;
  onSelect: (plate: string | null) => void;
  pinning: boolean;
  onPin: (at: LatLng) => void;
  line: LatLng[];
  fitSignal: number; // change it to zoom out to all buses
};

const SG_CENTER: [number, number] = [1.3521, 103.8198];
const ATTRIBUTION =
  '<img src="https://www.onemap.gov.sg/web-assets/images/logo/om_logo.png" style="height:20px;width:20px;vertical-align:middle" alt=""/>&nbsp;<a href="https://www.onemap.gov.sg/" target="_blank" rel="noopener noreferrer">OneMap</a>&nbsp;&copy;&nbsp;contributors&nbsp;&#124;&nbsp;<a href="https://www.sla.gov.sg/" target="_blank" rel="noopener noreferrer">Singapore Land Authority</a>';

export function esc(s: string | null | undefined): string {
  return (s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export default function BusMap({ markers, selected, onSelect, pinning, onPin, line, fitSignal }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const lib = useRef<typeof L | null>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const lineLayer = useRef<L.Polyline | null>(null);
  const placed = useRef(new Map<string, L.Marker>());
  const fitted = useRef(false);
  const handlers = useRef({ onSelect, onPin, pinning });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    handlers.current = { onSelect, onPin, pinning };
  }, [onSelect, onPin, pinning]);

  // Create the map once.
  useEffect(() => {
    let cancelled = false;
    import("leaflet").then((mod) => {
      const Lf = (mod as unknown as { default?: typeof L }).default ?? (mod as unknown as typeof L);
      if (cancelled || !box.current || map.current) return;
      lib.current = Lf;
      const m = Lf.map(box.current, {
        center: SG_CENTER,
        zoom: 12,
        minZoom: 11,
        maxZoom: 19,
        maxBounds: [
          [1.1, 103.5],
          [1.53, 104.15],
        ],
        zoomControl: true,
      });
      Lf.tileLayer("https://www.onemap.gov.sg/maps/tiles/Default/{z}/{x}/{y}.png", {
        detectRetina: true,
        maxZoom: 19,
        minZoom: 11,
        attribution: ATTRIBUTION,
      }).addTo(m);
      m.attributionControl.setPrefix(false);
      layer.current = Lf.layerGroup().addTo(m);
      m.on("click", (e: L.LeafletMouseEvent) => {
        if (handlers.current.pinning) handlers.current.onPin({ lat: e.latlng.lat, lng: e.latlng.lng });
        else handlers.current.onSelect(null);
      });
      map.current = m;
      setReady(true);
    });
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
    };
  }, []);

  // Keep the map sized to its box (the side panel can change the layout).
  useEffect(() => {
    if (!ready || !box.current) return;
    const ro = new ResizeObserver(() => map.current?.invalidateSize());
    ro.observe(box.current);
    return () => ro.disconnect();
  }, [ready]);

  // Draw the bus labels.
  useEffect(() => {
    const Lf = lib.current;
    const m = map.current;
    if (!ready || !Lf || !m || !layer.current) return;
    layer.current.clearLayers();
    placed.current.clear();
    // Buses at the same spot are stacked so every label stays readable.
    const stack = new Map<string, number>();
    const ordered = [...markers].sort((a, b) => Number(b.idle) - Number(a.idle) || a.plate.localeCompare(b.plate));
    for (const mk of ordered) {
      const spot = `${mk.at.lat.toFixed(4)},${mk.at.lng.toFixed(4)}`;
      const n = stack.get(spot) ?? 0;
      stack.set(spot, n + 1);
      const cls = ["busmark", mk.idle ? "idle" : "", mk.moving ? "moving" : "", mk.plate === selected ? "selected" : ""].join(" ");
      const icon = Lf.divIcon({
        className: "busmark-anchor",
        iconSize: [0, 0],
        html: `<div class="${cls}" style="margin-top:${-n * 30}px"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h14a2 2 0 0 1 2 2v9a2 2 0 0 1-1 1.7V19a1 1 0 0 1-1 1h-1a1 1 0 0 1-1-1v-1H7v1a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-2.3A2 2 0 0 1 3 15V6a2 2 0 0 1 2-2zm0 2v5h14V6H5zm2 7.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm10 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z"/></svg><b>${esc(mk.plate)}</b></div>`,
      });
      const marker = Lf.marker([mk.at.lat, mk.at.lng], { icon, keyboard: true, title: mk.plate, riseOnHover: true, zIndexOffset: mk.idle ? 0 : 500 });
      marker.bindTooltip(mk.tooltip, { direction: "top", offset: [0, -34 - n * 30], className: "bustip", opacity: 1 });
      marker.on("click", (e) => {
        Lf.DomEvent.stopPropagation(e);
        handlers.current.onSelect(mk.plate);
      });
      marker.addTo(layer.current);
      placed.current.set(mk.plate, marker);
    }
    if (!fitted.current && markers.length) {
      fitted.current = true;
      m.fitBounds(Lf.latLngBounds(markers.map((x) => [x.at.lat, x.at.lng] as [number, number])), { padding: [40, 40], maxZoom: 13 });
    }
  }, [markers, selected, ready]);

  // "Show all buses" button.
  useEffect(() => {
    const Lf = lib.current;
    if (!ready || !Lf || !map.current || !fitSignal || !markers.length) return;
    map.current.fitBounds(Lf.latLngBounds(markers.map((x) => [x.at.lat, x.at.lng] as [number, number])), { padding: [40, 40], maxZoom: 13 });
    // Only when the button is pressed, not every time the buses move.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitSignal, ready]);

  // Move to the bus picked from the list.
  useEffect(() => {
    if (!ready || !selected || !map.current) return;
    const mk = placed.current.get(selected);
    if (mk && !map.current.getBounds().pad(-0.1).contains(mk.getLatLng())) map.current.panTo(mk.getLatLng());
  }, [selected, ready]);

  // The selected bus's planned path for the day.
  useEffect(() => {
    const Lf = lib.current;
    const m = map.current;
    if (!ready || !Lf || !m) return;
    lineLayer.current?.remove();
    lineLayer.current = null;
    if (line.length > 1) {
      lineLayer.current = Lf.polyline(
        line.map((p) => [p.lat, p.lng] as [number, number]),
        { color: "#0f6e56", weight: 4, opacity: 0.75, dashArray: "8 8", interactive: false },
      ).addTo(m);
    }
  }, [line, ready]);

  // Leaflet adds its own classes to the inner box, so React must never set className on it.
  return (
    <div className={`busmap${pinning ? " pinning" : ""}`} role="application" aria-label="Map of Singapore with buses">
      <div ref={box} style={{ position: "absolute", inset: 0 }} />
    </div>
  );
}
