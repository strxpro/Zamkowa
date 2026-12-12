"use client";
/**
 * <LiveMap> — the one map of the app (ordering page, tracking page, driver app, panel).
 * Leaflet touches `window` on import, so the real component is loaded in the browser only.
 *
 *   <div className="h-80 overflow-hidden rounded-[var(--r-lg)]">
 *     <LiveMap center={restaurant} restaurant={restaurant} customer={pin} zones={zones} pick onPick={setPin} />
 *   </div>
 *
 * The parent gives the map its size and corner radius; see leaflet-map.tsx for every prop.
 */
import dynamic from "next/dynamic";
import "./map.css";

export type { FitTarget, LiveMapProps, MapTone } from "./leaflet-map";
export type { LatLng, Route } from "./geometry";

export const LiveMap = dynamic(() => import("./leaflet-map"), {
  ssr: false,
  loading: () => <div className="zk-map zk-map-loading" aria-hidden="true" />,
});
