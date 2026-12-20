import type { HomePlace } from './home';
export type HomeMapProps = { places: HomePlace[]; height: number; preview?: boolean };
export function placeBounds(places: HomePlace[]): [number, number, number, number] {
  if (!places.length) return [129, 30, 146, 44];
  const lngs = places.map(p => p.lng), lats = places.map(p => Math.max(-85, Math.min(85, p.lat)));
  const west = Math.min(...lngs), east = Math.max(...lngs), south = Math.min(...lats), north = Math.max(...lats);
  return [west - (west === east ? .015 : 0), south - (south === north ? .015 : 0), east + (west === east ? .015 : 0), north + (south === north ? .015 : 0)];
}
export const mapCredits = '© OpenFreeMap · OpenMapTiles · OpenStreetMap';
