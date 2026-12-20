import type { StyleSpecification } from 'maplibre-gl';
// 見本専用の架空の海岸。タイル・地名・現在地を外部へ送らず、操作と色を確認する。
export const mockMapStyle: StyleSpecification = {
  version: 8,
  sources: { review: { type: 'geojson', data: { type: 'FeatureCollection', features: [
    { type: 'Feature', properties: { kind: 'water' }, geometry: { type: 'Polygon', coordinates: [[[139.45,35.25],[139.65,35.25],[139.65,35.305],[139.55,35.305],[139.53,35.31],[139.45,35.28],[139.45,35.25]]] } },
    { type: 'Feature', properties: { kind: 'park' }, geometry: { type: 'Polygon', coordinates: [[[139.515,35.315],[139.53,35.315],[139.53,35.33],[139.515,35.33],[139.515,35.315]]] } },
    ...Array.from({ length: 12 }, (_, i) => ({ type: 'Feature' as const, properties: { kind: 'road' }, geometry: { type: 'LineString' as const, coordinates: [[139.51 + i * .004,35.30],[139.535 + i * .002,35.325]] } })),
    ...Array.from({ length: 8 }, (_, i) => ({ type: 'Feature' as const, properties: { kind: 'road' }, geometry: { type: 'LineString' as const, coordinates: [[139.51,35.31 + i * .002],[139.565,35.302 + i * .002]] } })),
  ] } } },
  layers: [ { id: 'paper', type: 'background', paint: { 'background-color': '#FBF6EE' } }, { id: 'water', type: 'fill', source: 'review', filter: ['==',['get','kind'],'water'], paint: { 'fill-color': '#D5E7E7' } }, { id: 'park', type: 'fill', source: 'review', filter: ['==',['get','kind'],'park'], paint: { 'fill-color': '#E7ECD8' } }, { id: 'road-edge', type: 'line', source: 'review', filter: ['==',['get','kind'],'road'], paint: { 'line-color': '#E8DCCB', 'line-width': 4 } }, { id: 'road', type: 'line', source: 'review', filter: ['==',['get','kind'],'road'], paint: { 'line-color': '#FFFFFF', 'line-width': 2.5 } } ],
};
