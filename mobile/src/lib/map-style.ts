import type { FilterSpecification, LayerSpecification, StyleSpecification } from "maplibre-gl";

// ウェブ src/components/map-style.ts と同じ配色・レイヤー。変更時は両方を確認する。
// REMORI の地図（A-2）：和紙の地に、浅葱の水、若草の緑、白い道。文字は少なく、地名だけ。
// 地図データは OpenFreeMap（鍵・登録・利用料なし。表示の帰属は必須）。
const C = {
  paper: "#FBF6EE",
  town: "#F6EEE2",
  green: "#E7ECD8",
  water: "#D5E7E7",
  waterLine: "#C6DEDF",
  building: "#F0E6D7",
  road: "#FFFFFF",
  roadEdge: "#E8DCCB",
  rail: "#DCCDB9",
  border: "#C5A264",
  ink: "#685D58",
  inkSoft: "#8C7970",
  halo: "#FFFEFC",
};

const nameJa = ["coalesce", ["get", "name:ja"], ["get", "name:nonlatin"], ["get", "name"]] as unknown as string;
const width = (pairs: [number, number][]) => ["interpolate", ["exponential", 1.5], ["zoom"], ...pairs.flat()] as unknown as number;

// 道は縁取り（線の下）と白い面（線の上）の2枚。細い道は近くまで寄ったときだけ
function roadLayers(id: string, minzoom: number, classes: string[], edge: [number, number][], face: [number, number][]): LayerSpecification[] {
  const base = {
    type: "line" as const,
    source: "omt",
    "source-layer": "transportation",
    minzoom,
    filter: ["in", ["get", "class"], ["literal", classes]] as FilterSpecification,
    layout: { "line-cap": "round" as const, "line-join": "round" as const },
  };
  return [
    { ...base, id: `${id}-edge`, paint: { "line-color": C.roadEdge, "line-width": width(edge) } },
    { ...base, id, paint: { "line-color": C.road, "line-width": width(face) } },
  ];
}

export const REMORI_MAP_STYLE: StyleSpecification = {
  version: 8,
  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  sources: {
    omt: { type: "vector", url: "https://tiles.openfreemap.org/planet" },
  },
  layers: [
    { id: "paper", type: "background", paint: { "background-color": C.paper } },
    { id: "town", type: "fill", source: "omt", "source-layer": "landuse", filter: ["in", ["get", "class"], ["literal", ["residential", "suburb", "neighbourhood"]]], paint: { "fill-color": C.town } },
    { id: "green", type: "fill", source: "omt", "source-layer": "landcover", filter: ["in", ["get", "class"], ["literal", ["wood", "grass", "farmland"]]], paint: { "fill-color": C.green, "fill-opacity": 0.8 } },
    { id: "park", type: "fill", source: "omt", "source-layer": "park", paint: { "fill-color": C.green } },
    { id: "water", type: "fill", source: "omt", "source-layer": "water", paint: { "fill-color": C.water } },
    { id: "waterway", type: "line", source: "omt", "source-layer": "waterway", minzoom: 9, paint: { "line-color": C.waterLine, "line-width": width([[9, 0.6], [16, 3]]) } },
    { id: "building", type: "fill", source: "omt", "source-layer": "building", minzoom: 14, paint: { "fill-color": C.building, "fill-outline-color": C.roadEdge } },
    {
      id: "rail",
      type: "line",
      source: "omt",
      "source-layer": "transportation",
      minzoom: 10,
      filter: ["==", ["get", "class"], "rail"],
      paint: { "line-color": C.rail, "line-width": width([[10, 0.6], [16, 1.6]]), "line-dasharray": [3, 2] },
    },
    ...roadLayers("minor", 14, ["minor", "service"], [[14, 3], [17, 12]], [[14, 1.6], [17, 9]]),
    ...roadLayers("major", 6, ["motorway", "trunk", "primary", "secondary", "tertiary"], [[6, 0.8], [10, 2], [16, 14]], [[6, 0.3], [10, 1.2], [16, 11]]),
    {
      id: "border-country",
      type: "line",
      source: "omt",
      "source-layer": "boundary",
      filter: ["all", ["==", ["get", "admin_level"], 2], ["!=", ["get", "maritime"], 1]],
      paint: { "line-color": C.border, "line-width": 1, "line-opacity": 0.55, "line-dasharray": [4, 3] },
    },
    {
      id: "border-pref",
      type: "line",
      source: "omt",
      "source-layer": "boundary",
      minzoom: 6,
      maxzoom: 12,
      filter: ["all", ["==", ["get", "admin_level"], 4], ["!=", ["get", "maritime"], 1]],
      paint: { "line-color": C.roadEdge, "line-width": 1, "line-dasharray": [3, 3] },
    },
    {
      id: "label-water",
      type: "symbol",
      source: "omt",
      "source-layer": "water_name",
      filter: ["match", ["geometry-type"], ["Point", "MultiPoint"], true, false],
      layout: { "text-field": nameJa, "text-font": ["Noto Sans Regular"], "text-size": 11, "text-letter-spacing": 0.1 },
      paint: { "text-color": "#7C9A9C", "text-halo-color": C.halo, "text-halo-width": 1.2 },
    },
    {
      id: "label-village",
      type: "symbol",
      source: "omt",
      "source-layer": "place",
      minzoom: 11,
      filter: ["in", ["get", "class"], ["literal", ["village", "suburb", "neighbourhood", "quarter"]]],
      layout: { "text-field": nameJa, "text-font": ["Noto Sans Bold"], "text-size": 11 },
      paint: { "text-color": C.inkSoft, "text-halo-color": C.halo, "text-halo-width": 1.6 },
    },
    {
      id: "label-town",
      type: "symbol",
      source: "omt",
      "source-layer": "place",
      minzoom: 7,
      filter: ["==", ["get", "class"], "town"],
      layout: { "text-field": nameJa, "text-font": ["Noto Sans Bold"], "text-size": width([[7, 11], [14, 14]]) },
      paint: { "text-color": C.ink, "text-halo-color": C.halo, "text-halo-width": 1.6 },
    },
    {
      id: "label-city",
      type: "symbol",
      source: "omt",
      "source-layer": "place",
      minzoom: 4,
      filter: ["==", ["get", "class"], "city"],
      layout: { "text-field": nameJa, "text-font": ["Noto Sans Bold"], "text-size": width([[4, 11], [12, 16]]) },
      paint: { "text-color": C.ink, "text-halo-color": C.halo, "text-halo-width": 1.8 },
    },
    {
      id: "label-country",
      type: "symbol",
      source: "omt",
      "source-layer": "place",
      maxzoom: 6,
      filter: ["==", ["get", "class"], "country"],
      layout: { "text-field": nameJa, "text-font": ["Noto Sans Bold"], "text-size": 12, "text-letter-spacing": 0.2 },
      paint: { "text-color": C.inkSoft, "text-halo-color": C.halo, "text-halo-width": 1.8 },
    },
  ],
};
