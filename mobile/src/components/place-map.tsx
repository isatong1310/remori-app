import { Pressable } from './feedback-pressable';
import { useEffect, useRef, useState } from 'react';
import { Map, Camera, ViewAnnotation, type CameraRef, type MapRef, type ViewAnnotationRef } from '@maplibre/maplibre-react-native';
import { Image } from 'expo-image';
import * as Location from 'expo-location';
import { StyleSheet, View } from 'react-native';
import { Text } from './ui';
import { REMORI_MAP_STYLE } from '../lib/map-style';
import { useReducedMotion } from '../lib/use-reduced-motion';
import type { LatLng } from '../lib/trip';
export type PlaceMapProps = { value: LatLng | null; onPick: (value: LatLng) => void; preview?: boolean };
// 両OSでMapLibre Nativeを使う。WebViewも地図の鍵も使わない。
export function PlaceMap({ value, onPick }: PlaceMapProps) {
  const reduced = useReducedMotion();
  const camera = useRef<CameraRef>(null), map = useRef<MapRef>(null);
  const annotation = useRef<ViewAnnotationRef>(null);
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  const picked = useRef<LatLng | null>(null);
  const [locating, setLocating] = useState(false), [error, setError] = useState(false);
  useEffect(() => {
    if (!value || (picked.current?.lat === value.lat && picked.current.lng === value.lng)) return;
    camera.current?.flyTo({ center: [value.lng, value.lat], zoom: 13, duration: reduced ? 0 : 800 });
  }, [value, reduced]);
  function pick(lngLat: readonly number[]) { const next = { lng: ((lngLat[0] + 180) % 360 + 360) % 360 - 180, lat: lngLat[1] }; picked.current = next; onPick(next); }
  async function locate() {
    setLocating(true);
    try { if ((await Location.requestForegroundPermissionsAsync()).status !== 'granted' || !live.current) return; const position = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }); if (live.current) onPick({ lat: position.coords.latitude, lng: position.coords.longitude }); }
    catch { if (live.current) setError(true); } finally { if (live.current) setLocating(false); }
  }
  return <View style={mapStyles.frame}>
    <Map ref={map} style={StyleSheet.absoluteFill} mapStyle={JSON.stringify(REMORI_MAP_STYLE)} touchRotate={false} touchPitch={false} attribution={false} logo={false} onPress={(e) => pick(e.nativeEvent.lngLat)} onDidFailLoadingMap={() => setError(true)} onDidFinishLoadingMap={() => setError(false)}>
      <Camera ref={camera} initialViewState={{ center: value ? [value.lng, value.lat] : [137.5, 36.6], zoom: value ? 13 : 3.6 }} />
      {value && <ViewAnnotation ref={annotation} id="trip-pin" lngLat={[value.lng, value.lat]} anchor="bottom" draggable onDragEnd={(e) => pick(e.nativeEvent.lngLat)}><View collapsable={false} style={{ width: 44, height: 54 }}><Image source={require('../../assets/remori/ornaments/map-pin.svg')} onLoad={() => annotation.current?.refresh()} style={{ width: 44, height: 54 }} /></View></ViewAnnotation>}
    </Map>
    <Pressable accessibilityRole="button" disabled={locating} onPress={() => void locate()} style={mapStyles.locate}><Text style={mapStyles.label}>{locating ? '探しているよ…' : 'いまいる場所'}</Text></Pressable>
    <View style={mapStyles.zoom}>{[1, -1].map((delta) => <Pressable key={delta} accessibilityRole="button" accessibilityLabel={delta === 1 ? '拡大' : '縮小'} onPress={() => void map.current?.getZoom().then((zoom) => camera.current?.zoomTo(zoom + delta, { duration: reduced ? 0 : 500 }))} style={mapStyles.zoomButton}><Text>{delta === 1 ? '＋' : '−'}</Text></Pressable>)}</View>
    {error && <Text style={mapStyles.error}>地図を読み込めなかったみたい。地名だけでも、先に進めるよ。</Text>}
    <Text style={mapStyles.credit}>© OpenFreeMap © OpenMapTiles © OpenStreetMap</Text>
  </View>;
}
export const mapStyles = StyleSheet.create({ frame: { height: 280, borderRadius: 18, borderWidth: 1, borderColor: '#e5d9c9', overflow: 'hidden', backgroundColor: '#FBF6EE' }, locate: { position: 'absolute', top: 8, left: 10, backgroundColor: '#fff', minHeight: 44, paddingHorizontal: 12, borderRadius: 12, justifyContent: 'center' }, label: { fontSize: 12 }, zoom: { position: 'absolute', right: 8, bottom: 24, gap: 2 }, zoomButton: { backgroundColor: '#fff', width: 44, height: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center' }, credit: { position: 'absolute', bottom: 4, left: 8, fontSize: 9, lineHeight: 12, color: '#685d58' }, error: { position: 'absolute', top: 60, left: 12, right: 12, fontSize: 12, backgroundColor: '#fff' } });
