import type { CallApi } from './api';
import type { Memory } from './page';
export type LatLng = { lat: number; lng: number };
export type Candidate = LatLng & { name: string; detail: string };
export const companionsChoices = [{ key: 'solo', label: 'ひとり' }, { key: 'friends', label: '友だち' }, { key: 'family', label: '家族' }, { key: 'partner', label: '大切な人' }, { key: 'other', label: 'そのほか' }] as const;
const pad = (n: number) => String(n).padStart(2, '0');
// 入力した年月は表示先だけ。実際の日付はカレンダーの日を選んで決める。
export function calendarMonth(year: string, month: string): { y: number; m: number } | null {
  const digits = (value: string) => value.trim().replace(/[０-９]/g, character => String(character.charCodeAt(0) - 0xff10));
  const y = digits(year), m = digits(month);
  if (!/^[1-9]\d{3}$/.test(y) || !/^\d{1,2}$/.test(m) || Number(m) < 1 || Number(m) > 12) return null;
  return { y: Number(y), m: Number(m) - 1 };
}
export const isoDate = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
export function addDays(date: string, days: number) { const [y, m, d] = date.split('-').map(Number); return isoDate(new Date(y, m - 1, d + days)); }
export const tripDays = (start: string, end: string) => Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1;
export type TripInput = { title: string; startDate: string; days: number; companions: Memory['companions']; companionsNote?: string; placeName: string; point: LatLng | null };
export function memoryBody(input: TripInput) {
  return { title: input.title.trim() || `${input.placeName.trim().slice(0, 56).replace(/[\uD800-\uDBFF]$/, '')}の思い出`, startDate: input.startDate, endDate: addDays(input.startDate, input.days - 1), companions: input.companions ?? 'other', companionsNote: input.companionsNote, placeName: input.placeName.trim(), placeLat: input.point?.lat ?? null, placeLng: input.point?.lng ?? null };
}
export const saveTrip = (api: CallApi, pageId: string, input: TripInput) => api(`/api/p/${pageId}/memory`, { method: 'POST', body: memoryBody(input) });
export const searchPlace = (api: CallApi, q: string, signal?: AbortSignal) => api<{ results: Candidate[] }>('/api/geocode', { query: { q: q.trim() }, signal });
export const reversePlace = (api: CallApi, point: LatLng, signal?: AbortSignal) => api<{ name: string | null }>('/api/geocode/reverse', { query: { lat: String(point.lat), lng: String(point.lng) }, signal });
