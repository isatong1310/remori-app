import { useEffect, useRef, useState } from 'react';
import * as maplibre from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { REMORI_MAP_STYLE } from '../lib/map-style';
import { mockMapStyle } from '../lib/mock-map';
import { placeBounds, type HomeMapProps } from '../lib/home-map';
// Webは開発中の確認用。見本にはオフラインの地図だけを使う。
export function HomeMap({places,height,preview=false}:HomeMapProps) {
  const container=useRef<HTMLDivElement>(null), [failed,setFailed]=useState(false);
  useEffect(()=>{
    if(!container.current)return;
    const map=new maplibre.Map({container:container.current,style:__DEV__&&preview?mockMapStyle:REMORI_MAP_STYLE,bounds:placeBounds(places),fitBoundsOptions:{padding:{top:32,bottom:72,left:65,right:65},animate:false},attributionControl:false,dragRotate:false,pitchWithRotate:false,fadeDuration:0});
    map.on('error',()=>setFailed(true));
    for(const place of places){
      const element=document.createElement('div');element.style.cssText='display:flex;flex-direction:column;align-items:center;max-width:150px;font-family:ZenMaruGothic_700Bold;font-size:16px;line-height:25px;color:#332d2b;pointer-events:none';
      const pin=document.createElement('span');pin.style.cssText='height:26px;width:26px;box-sizing:border-box;border:2px solid white;border-radius:50%;background:#fc1a1c;text-align:center;color:white;line-height:21px;font-family:Nunito_800ExtraBold';pin.textContent=place.trips.length>1?String(place.trips.length):'';
      const tail=document.createElement('span');tail.style.cssText='width:9px;height:9px;background:#fc1a1c;transform:rotate(45deg);margin-top:-5px;margin-bottom:7px';
      const label=document.createElement('span');label.textContent=place.name;label.style.cssText='background:#fffefc;padding:0 6px;border-radius:6px;max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap';
      element.append(pin,tail);if(height>=240)element.append(label);new maplibre.Marker({element,anchor:'top',offset:[0,-28]}).setLngLat([place.lng,place.lat]).addTo(map);
    }
    return()=>map.remove();
  },[places,preview,height]);
  return <div data-testid="home-map" aria-label="思い出の場所の地図" style={{height,borderRadius:18,overflow:'hidden',position:'relative',border:'1px solid #e5d9c9',background:'#FBF6EE',flexShrink:0}}><div ref={container} style={{position:'absolute',inset:0}}/>{failed&&<p role="alert" style={{position:'absolute',top:8,left:8,right:8,padding:10,borderRadius:10,background:'#fffefc',fontSize:16}}>地図を読み込めなかったよ。思い出の場所は、下の一覧で見られるよ。</p>}</div>;
}
