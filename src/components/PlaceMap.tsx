"use client";

import { useEffect, useRef, useState } from "react";
import type { Map as MapLibreMap, Marker } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { REMORI_MAP_STYLE } from "./map-style";

export type LatLng = { lat: number; lng: number };

const JAPAN_CENTER: [number, number] = [137.5, 36.6];

// 赤い紐の留め具を思わせるピン（A-2）。白い面に深紅の縁。
const PIN = `
<span class="map-pin-ring"></span>
<span class="map-pin-shadow"></span>
<svg class="map-pin-body" width="44" height="54" viewBox="0 0 44 54" aria-hidden="true">
  <path d="M22 50 C12 38 4 31 4 21 a18 18 0 0 1 36 0 c0 10-8 17-18 29z" fill="#fff" stroke="#C91E28" stroke-width="1.8"/>
  <circle cx="22" cy="21" r="6.5" fill="#FFF0EE" stroke="#C91E28" stroke-width="1.8"/>
</svg>`;

type Handles = { map: MapLibreMap; marker: Marker; element: HTMLElement };

// ピンが空から落ちて、ふわっと波紋が広がる
function drop(element: HTMLElement) {
  element.classList.remove("dropping");
  void element.offsetWidth;
  element.classList.add("dropping");
}

// 地図をタップすると、その場所にピンが立つ。ピンは指で動かせる。
// 地名で探したときは、その場所まで飛んでいく。MapLibreはブラウザ専用なので読み込みを遅らせる。
export function PlaceMap({ value, onPick }: { value: LatLng | null; onPick: (value: LatLng) => void }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const onPickRef = useRef(onPick);
  const pickedRef = useRef<LatLng | null>(null);
  const [handles, setHandles] = useState<Handles | null>(null);
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    onPickRef.current = onPick;
  });

  useEffect(() => {
    let map: MapLibreMap | null = null;
    let cancelled = false;
    (async () => {
      const maplibre = (await import("maplibre-gl")).default;
      if (cancelled || !containerRef.current) return;

      const jaFont = getComputedStyle(document.documentElement).getPropertyValue("--font-ja").trim();
      map = new maplibre.Map({
        container: containerRef.current,
        style: REMORI_MAP_STYLE,
        center: JAPAN_CENTER,
        zoom: 3.6,
        attributionControl: false,
        dragRotate: false,
        pitchWithRotate: false,
        touchPitch: false,
        cooperativeGestures: true,
        localIdeographFontFamily: `${jaFont ? `${jaFont}, ` : ""}"Hiragino Maru Gothic ProN", sans-serif`,
        locale: {
          "CooperativeGesturesHandler.MobileHelpText": "2本の指で、地図を動かせるよ",
          "CooperativeGesturesHandler.WindowsHelpText": "Ctrl を押しながら回すと、拡大・縮小できるよ",
          "CooperativeGesturesHandler.MacHelpText": "⌘ を押しながら回すと、拡大・縮小できるよ",
        },
      });
      map.touchZoomRotate.disableRotation();

      const element = document.createElement("div");
      element.className = "map-pin";
      element.innerHTML = PIN;
      const marker = new maplibre.Marker({ element, anchor: "bottom", draggable: true });

      const pick = (point: LatLng) => {
        pickedRef.current = point;
        onPickRef.current(point);
      };
      map.on("click", (e) => {
        const point = e.lngLat.wrap();
        marker.setLngLat(point).addTo(map!);
        drop(element);
        pick({ lat: point.lat, lng: point.lng });
      });
      marker.on("dragend", () => {
        const { lat, lng } = marker.getLngLat().wrap();
        drop(element);
        pick({ lat, lng });
      });
      setHandles({ map, marker, element });
    })();
    return () => {
      cancelled = true;
      map?.remove();
    };
  }, []);

  // 外から場所が決まったとき（地名で探した・前に登録した）は、そこへ飛んでいく
  useEffect(() => {
    if (!handles) return;
    const { map, marker, element } = handles;
    if (!value) {
      marker.remove();
      return;
    }
    const picked = pickedRef.current;
    if (picked && picked.lat === value.lat && picked.lng === value.lng) return;
    pickedRef.current = value;
    marker.setLngLat([value.lng, value.lat]).addTo(map);
    map.flyTo({ center: [value.lng, value.lat], zoom: Math.max(map.getZoom(), 13), duration: 1600 });
    map.once("moveend", () => drop(element));
  }, [handles, value]);

  function locate() {
    if (!navigator.geolocation) return;
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        onPickRef.current({ lat: position.coords.latitude, lng: position.coords.longitude });
      },
      () => setLocating(false),
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  }

  return (
    <div className="map-frame">
      <div ref={containerRef} className="map-canvas" />
      <div className="map-zoom">
        <button type="button" aria-label="拡大" onClick={() => handles?.map.zoomIn()}>
          +
        </button>
        <button type="button" aria-label="縮小" onClick={() => handles?.map.zoomOut()}>
          −
        </button>
      </div>
      <button type="button" className="map-locate" onClick={locate} disabled={locating}>
        {locating ? "探しているよ…" : "いまいる場所"}
      </button>
      <span className="map-credit">© OpenFreeMap © OpenMapTiles © OpenStreetMap</span>
    </div>
  );
}
