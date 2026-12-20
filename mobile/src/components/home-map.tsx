import { useState } from 'react';
import { Camera, Map, ViewAnnotation } from '@maplibre/maplibre-react-native';
import { StyleSheet, View } from 'react-native';
import { Text } from './ui';
import { REMORI_MAP_STYLE } from '../lib/map-style';
import { placeBounds, type HomeMapProps } from '../lib/home-map';
import { theme as t } from '../theme';

// 旅の登録と同じ鍵のいらない地図。現在地・検索・書き込みは行わない。
export function HomeMap({ places, height }: HomeMapProps) {
  const [failed, setFailed] = useState(false);
  return <View testID="home-map" accessibilityLabel="思い出の場所の地図" style={[s.frame,{height}]}>
    <Map style={StyleSheet.absoluteFill} mapStyle={JSON.stringify(REMORI_MAP_STYLE)} attribution={false} logo={false} touchRotate={false} touchPitch={false} onDidFailLoadingMap={()=>setFailed(true)} onDidFinishLoadingMap={()=>setFailed(false)}>
      <Camera initialViewState={{bounds:placeBounds(places),padding:{top:32,bottom:72,left:65,right:65}}}/>
      {places.map(p=><ViewAnnotation key={p.id} id={p.id} lngLat={[p.lng,p.lat]} anchor="top" offset={[0,-28]}><View collapsable={false} style={{alignItems:'center',maxWidth:150}}><View style={s.pin}><Text style={s.count}>{p.trips.length>1?p.trips.length:''}</Text></View><View style={s.tail}/>{height>=240&&<Text numberOfLines={1} style={s.label}>{p.name}</Text>}</View></ViewAnnotation>)}
    </Map>
    {failed&&<Text accessibilityRole="alert" style={s.error}>地図を読み込めなかったよ。思い出の場所は、下の一覧で見られるよ。</Text>}
  </View>;
}
const s=StyleSheet.create({frame:{borderRadius:18,borderWidth:1,borderColor:t.color.line,overflow:'hidden',backgroundColor:'#FBF6EE'},pin:{backgroundColor:t.color.brand,width:26,height:26,borderRadius:13,borderWidth:2,borderColor:'#fff',alignItems:'center',justifyContent:'center'},count:{fontFamily:t.font.latin,color:'#fff',lineHeight:21},tail:{width:9,height:9,backgroundColor:t.color.brand,transform:[{rotate:'45deg'}],marginTop:-5,marginBottom:7},label:{backgroundColor:t.color.background,paddingHorizontal:6,borderRadius:6,lineHeight:25},error:{position:'absolute',top:8,left:8,right:8,padding:10,borderRadius:10,backgroundColor:t.color.background}});
