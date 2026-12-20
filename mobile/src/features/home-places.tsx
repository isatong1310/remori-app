import { Image } from 'expo-image';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import { HomeMap } from '../components/home-map';
import { Text } from '../components/ui';
import type { HomePlace } from '../lib/home';
import { mapCredits, placeBounds } from '../lib/home-map';
import { theme as t } from '../theme';
export function HomePlaces({places,preview}:{places:HomePlace[];preview?:boolean}) {
  const {height}=useWindowDimensions();
  return <><Text style={s.muted}>{places.length}か所・{places.reduce((n,p)=>n+p.trips.length,0)}つの思い出</Text>{places.length ? <><View><HomeMap places={places} height={height<740?180:304} preview={preview}/><Text style={[s.muted,{position:'absolute',bottom:0,left:1,right:1,lineHeight:20,paddingHorizontal:8,paddingVertical:3,backgroundColor:'#fffefce8',borderBottomLeftRadius:18,borderBottomRightRadius:18}]}>{mapCredits}</Text></View><View>{places.map(p=><View key={p.id} style={s.place}><View style={s.dot}/><Text style={{flex:1}}>{p.name}</Text><Text style={s.muted}>{p.trips.length}つの思い出</Text></View>)}</View></> : <Text>まだ思い出がないよ</Text>}</>;
}
// 入口はデザインの略図。実際の場所の相対位置を示し、外部の地図は詳細を開いたときだけ読む。
export function PlacesThumbnail({places}:{places:HomePlace[]}) {
  const [west,south,east,north]=placeBounds(places);
  return <View accessible={false} style={{width:90,height:78,overflow:'hidden'}}><Image source={require('../../assets/remori/ornaments/map-schematic.svg')} contentFit="cover" style={StyleSheet.absoluteFill}/>{places.map(p=><View key={p.id} style={{position:'absolute',left:12+((p.lng-west)/(east-west))*62,top:8+((north-p.lat)/(north-south))*52,width:10,height:10,borderRadius:5,borderWidth:1.5,borderColor:'#fff',backgroundColor:t.color.brand}}/>)}</View>;
}
const s=StyleSheet.create({muted:{color:t.color.muted},place:{flexDirection:'row',alignItems:'center',gap:9,paddingVertical:14,minHeight:55,borderBottomWidth:1,borderColor:t.color.line},dot:{width:8,height:8,borderRadius:4,backgroundColor:t.color.brand}});
