import { useState } from 'react';
import { Platform, View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { Text } from '../components/ui';
import { Home } from './home';
import { AccountReview } from './account-review';
import type { HomeData, HomePage } from '../lib/home';
const page=(id:string,title:string,placeName:string,lat:number,lng:number,date:string):HomePage=>({id,position:Number(id),title,placeName,lat,lng,startDate:date,endDate:date,status:'served',photo:null});
export const homeFixture:HomeData={bookCount:2,remoriName:null,books:[{id:'first',volume:1,pages:[page('1','川井キャンプ場の旅','川井キャンプ場',35.316,139.518,'2026-06-21'),page('2','公園で、ひと休み','昭和記念公園',35.312,139.538,'2026-07-12')]},{id:'second',volume:2,pages:[page('3','海まで、寄り道','江の島',35.304,139.527,'2026-08-03'),page('4','川井キャンプ場、ふたたび','川井キャンプ場',35.316,139.518,'2026-09-20')]}],reflection:{tendencies:[{text:'予定を変えられる余白があると、旅を楽しめることが多いのかも。',trips:['川井キャンプ場の旅','海まで、寄り道']}],changes:['予定を詰める旅から、ひとつの場所でゆっくり過ごす旅へ。'],trips:[{id:'1',title:'川井キャンプ場の旅',startDate:'2026-06-21',text:'川の音を聞きながら、ゆっくり過ごせた時間を大切にしているのかも。',reaction:'yes',revised:false},{id:'2',title:'公園で、ひと休み',startDate:'2026-07-12',text:'何も決めない時間が、心地よかったのかも。',reaction:'yes',revised:false},{id:'3',title:'海まで、寄り道',startDate:'2026-08-03',text:'寄り道の先で見つけた景色が、心に残っているのかも。',reaction:'yes',revised:false},{id:'4',title:'川井キャンプ場、ふたたび',startDate:'2026-09-20',text:'同じ場所で感じた変化を、大切にしているのかも。',reaction:'partly',revised:false}]}};
export const HOME_SCREENS=['home-design','home-single','home-empty','home-reflection-unavailable','home-long','home-many','home-loading','home-error'];
export function HomeReview({screen}:{screen:string}) {
  const [account,setAccount]=useState(false);
  const data=structuredClone(homeFixture);
  if(screen==='home-single'){data.books=data.books.slice(0,1);data.bookCount=1;}
  if(screen==='home-empty'){data.books=[{id:'first',volume:1,pages:[]}];data.bookCount=1;data.reflection={tendencies:[],changes:[],trips:[]};}
  if(screen==='home-reflection-unavailable')data.reflection=null;
  if(screen==='home-long') {data.reflection!.tendencies[0].text='予定を変えられる余白があると、旅を楽しめることが多いのかも。'.repeat(10);data.reflection!.tendencies[0].trips.push('川井キャンプ場、ふたたび');}
  if(screen==='home-many'){data.books=Array.from({length:12},(_,i)=>({id:`book-${i}`,volume:i+1,pages:[]}));data.bookCount=12;}
  if(account)return <AccountReview initial="account-menu" back={()=>setAccount(false)}/>;
  return <SafeAreaInsetsContext.Provider value={{top:44,bottom:34,left:0,right:0}}><Home preview data={['home-loading','home-error'].includes(screen)?null:data} loading={screen==='home-loading'} retry={()=>{}} lock={()=>{}} scan={()=>{}} account={()=>setAccount(true)}/>{Platform.OS==='web'&&<><View pointerEvents="none" style={{position:'absolute',top:8,left:28,right:28,flexDirection:'row',justifyContent:'space-between'}}><Text style={{fontFamily:'Nunito_800ExtraBold'}}>9:41</Text><Text>▴ ▰</Text></View><View pointerEvents="none" style={{position:'absolute',bottom:8,alignSelf:'center',width:134,height:5,borderRadius:3,backgroundColor:'#332d2b'}}/></>}</SafeAreaInsetsContext.Provider>;
}
