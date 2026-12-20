"use client";

import { useEffect, useRef } from "react";
import type { Map as MapLibreMap, Marker } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { REMORI_MAP_STYLE } from "./map-style";

export type TripPin = { id: string; lat: number; lng: number; photo: string | null; label: string };

const JAPAN_CENTER: [number, number] = [137.5, 36.6];

// 旅の地図：行った場所に、その旅の写真を丸く切ったピンを立てる（社長 10/13「地図にピン止めでサムネイルをマッピング」）。
// ピンを押すと、その旅を選ぶ（下のカードに出す）。MapLibreはブラウザ専用なので読み込みを遅らせる。
export function TripMap({ pins, selected, onSelect }: { pins: TripPin[]; selected: string | null; onSelect: (id: string) => void }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markersRef = useRef<Map<string, { marker: Marker; element: HTMLElement }>>(new Map());
  const onSelectRef = useRef(onSelect);
  const selectedRef = useRef(selected);

  useEffect(() => {
    onSelectRef.current = onSelect;
    selectedRef.current = selected;
  });

  useEffect(() => {
    let map: MapLibreMap | null = null;
    let cancelled = false;
    const markers = markersRef.current;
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
      mapRef.current = map;

      for (const pin of pins) {
        // 外側は地図が位置を決める（transform を使う）ので、見た目の動きは内側のボタンにだけつける
        const wrapper = document.createElement("div");
        const element = document.createElement("button");
        element.type = "button";
        element.className = "trip-pin";
        element.setAttribute("aria-label", pin.label);
        element.setAttribute("aria-pressed", String(pin.id === selectedRef.current));
        element.classList.toggle("selected", pin.id === selectedRef.current);
        if (pin.photo) {
          const img = document.createElement("img");
          img.src = pin.photo;
          img.alt = "";
          element.appendChild(img);
        }
        element.addEventListener("click", (e) => {
          e.stopPropagation();
          onSelectRef.current(pin.id);
        });
        wrapper.appendChild(element);
        const marker = new maplibre.Marker({ element: wrapper, anchor: "bottom" }).setLngLat([pin.lng, pin.lat]).addTo(map);
        wrapper.style.zIndex = pin.id === selectedRef.current ? "2" : "";
        markers.set(pin.id, { marker, element });
      }

      // すべての旅が入るように広げる（1か所だけなら、その場所に寄る）
      if (pins.length === 1) {
        map.jumpTo({ center: [pins[0].lng, pins[0].lat], zoom: 9 });
      } else if (pins.length > 1) {
        const bounds = new maplibre.LngLatBounds();
        for (const p of pins) bounds.extend([p.lng, p.lat]);
        map.fitBounds(bounds, { padding: 56, maxZoom: 10, duration: 0 });
      }
      // 遅延読み込みを待つ間にリストで選ばれた旅も、初期表示に反映する。
      const chosen = pins.find((pin) => pin.id === selectedRef.current);
      if (chosen) map.jumpTo({ center: [chosen.lng, chosen.lat] });
    })();
    return () => {
      cancelled = true;
      markers.clear();
      map?.remove();
      mapRef.current = null;
    };
  }, [pins]);

  // 選んだ旅のピンを目立たせ、そこへ飛ぶ
  useEffect(() => {
    for (const [id, { marker, element }] of markersRef.current) {
      element.classList.toggle("selected", id === selected);
      element.setAttribute("aria-pressed", String(id === selected));
      marker.getElement().style.zIndex = id === selected ? "2" : "";
    }
    const pin = pins.find((p) => p.id === selected);
    const map = mapRef.current;
    if (pin && map) map.easeTo({ center: [pin.lng, pin.lat], duration: 900 });
  }, [selected, pins]);

  return (
    <div className="map-frame trip-map">
      <div ref={containerRef} className="map-canvas" />
      <div className="map-zoom">
        <button type="button" aria-label="拡大" onClick={() => mapRef.current?.zoomIn()}>
          +
        </button>
        <button type="button" aria-label="縮小" onClick={() => mapRef.current?.zoomOut()}>
          −
        </button>
      </div>
      <span className="map-credit">© OpenFreeMap © OpenMapTiles © OpenStreetMap</span>
    </div>
  );
}
