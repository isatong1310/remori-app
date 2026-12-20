import { useEffect, useRef } from 'react';
import * as maplibre from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { REMORI_MAP_STYLE } from '../lib/map-style';
import { mockMapStyle } from '../lib/mock-map';
import type { LatLng } from '../lib/trip';
// Webは開発中の画面確認用。iOS/Androidにはplace-map.tsxが入る。
export function PlaceMap({ value, onPick, preview = false }: { value: LatLng | null; onPick: (value: LatLng) => void; preview?: boolean }) {
  const container = useRef<HTMLDivElement>(null), handles = useRef<{ map: maplibre.Map; marker: maplibre.Marker } | null>(null);
  const pick = useRef(onPick); const initial = useRef(value);
  useEffect(() => { pick.current = onPick; });
  useEffect(() => {
    if (!container.current) return;
    const value = initial.current;
    const map = new maplibre.Map({ container: container.current, style: preview ? mockMapStyle : REMORI_MAP_STYLE, center: value ? [value.lng, value.lat] : [137.5,36.6], zoom: value ? 13 : 3.6, attributionControl: false, dragRotate: false, pitchWithRotate: false });
    const element = document.createElement('div'); element.style.cssText = 'width:44px;height:54px';
    element.innerHTML = '<svg width="44" height="54" viewBox="0 0 44 54"><path d="M22 50 C12 38 4 31 4 21 a18 18 0 0 1 36 0 c0 10-8 17-18 29z" fill="#fff" stroke="#C91E28" stroke-width="1.8"/><circle cx="22" cy="21" r="6.5" fill="#FFF0EE" stroke="#C91E28" stroke-width="1.8"/></svg>';
    const marker = new maplibre.Marker({ element, anchor: 'bottom', draggable: true });
    if (value) marker.setLngLat([value.lng,value.lat]).addTo(map);
    map.on('click', (e) => { const { lat, lng } = e.lngLat.wrap(); marker.setLngLat([lng,lat]).addTo(map); pick.current({ lat,lng }); });
    marker.on('dragend', () => { const { lat,lng } = marker.getLngLat().wrap(); pick.current({lat,lng}); });
    handles.current = { map, marker };
    return () => { map.remove(); handles.current = null; };
  }, [preview]);
  useEffect(() => { if (!value || !handles.current) return; handles.current.marker.setLngLat([value.lng,value.lat]).addTo(handles.current.map); handles.current.map.jumpTo({ center:[value.lng,value.lat], zoom:13 }); }, [value]);
  return <div style={{ height:280, borderRadius:18, overflow:'hidden', position:'relative', border:'1px solid #e5d9c9', flexShrink:0 }}><div ref={container} style={{ position:'absolute',inset:0 }} /><button onClick={() => preview ? pick.current({lat:35.3106,lng:139.5401}) : navigator.geolocation.getCurrentPosition((p) => pick.current({lat:p.coords.latitude,lng:p.coords.longitude}))} style={{ position:'absolute',top:8,left:10,background:'#fff',border:0,borderRadius:12,minHeight:44,padding:'0 12px',fontFamily:'inherit',fontSize:12 }}>いまいる場所</button><div style={{position:'absolute',bottom:24,right:8,display:'grid',gap:2}}>{[1,-1].map((d) => <button key={d} aria-label={d===1?'拡大':'縮小'} onClick={() => handles.current?.map.zoomTo(handles.current.map.getZoom()+d)} style={{width:44,height:44,border:0,borderRadius:10,background:'#fff'}}>{d===1?'+':'−'}</button>)}</div><span style={{position:'absolute',bottom:4,left:8,fontSize:9,color:'#685d58'}}>© OpenFreeMap © OpenMapTiles © OpenStreetMap</span></div>;
}
