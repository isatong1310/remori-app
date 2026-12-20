import { Entrance, Stagger } from '../components/motion';
import { RemoriActor } from '../components/remori-actor';
import { Pressable } from '../components/feedback-pressable';
import type { PropsWithChildren, ReactNode } from 'react';
import { Image } from 'expo-image';
import { Platform, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Card, ErrorLine, Text } from '../components/ui';
import { relinkDates, relinkTitle, type RelinkResult, type RelinkTrip } from '../lib/relink';
import { theme as t } from '../theme';
import { useScreenBack } from '../lib/use-screen-back';
import { useTextLayout } from '../lib/text-layout';

function Button({children,onPress,secondary=false,busy=false,disabled=false,tall=false}:PropsWithChildren<{onPress:()=>void;secondary?:boolean;busy?:boolean;disabled?:boolean;tall?:boolean}>) {
  return <Pressable primary={!secondary} tone={secondary?'white':'red'} accessibilityRole="button" accessibilityState={{disabled:disabled||busy,busy}} disabled={disabled||busy} onPress={onPress} style={{minHeight:secondary&&!tall?48:56,paddingVertical:10,paddingHorizontal:18,alignItems:'center',justifyContent:'center',borderRadius:16,borderWidth:secondary?1.5:0,borderColor:t.color.input,backgroundColor:disabled||busy?t.color.disabled:secondary?'#fff':t.color.action,boxShadow:secondary?'none':'0 4px 0 #c91e2820'}}><Text style={{fontSize:17,lineHeight:27,textAlign:'center',color:disabled||busy?t.color.muted:secondary?t.color.action:'#fff'}}>{children}</Text></Pressable>;
}

export function RelinkScreen({ children, back, footer, scan = false, blockBack = false }: PropsWithChildren<{ back?: () => void; footer?: ReactNode; scan?: boolean; blockBack?: boolean }>) {
  const { largeText, height } = useTextLayout();
  const compact = height < 740;
  useScreenBack(back, blockBack);
  return <SafeAreaView style={s.safe}><View style={s.frame}>



    <View style={s.nav}>
      {back ? <Pressable accessibilityRole="button" accessibilityLabel="戻る" onPress={back} style={s.back}><Text style={{ fontSize: 32 }}>‹</Text></Pressable> : <View style={s.back} />}
      <View style={{ flex: 1 }}><Text style={s.center}>{scan ? 'REMORI' : '本をなくしたとき'}</Text><Text style={s.subtitle}>{scan ? 'タッチして、つながる' : '思い出をつなぎ直す'}</Text></View><View style={s.back} />
    </View>
    <ScrollView testID="relink-scroll" contentContainerStyle={[s.content,compact&&{gap:12,paddingBottom:12}]}><Stagger>{children}</Stagger>{largeText && footer && <View style={s.footer}>{footer}</View>}</ScrollView>
    {!largeText && footer && <View style={s.footer}>{footer}</View>}
  </View></SafeAreaView>;
}
export function RelinkHero({ mood = 'normal', large = false }: { mood?: 'normal' | 'book' | 'happy'; large?: boolean }) {
  const compact = useWindowDimensions().height < 740;
  return <RemoriActor pose={mood} gesture={mood === 'happy' ? 'hop' : 'nod'} width={compact ? mood === 'normal' ? 170 : 200 : large ? 272 : mood === 'normal' ? 200 : 242} height={compact ? mood === 'normal' ? 155 : 180 : large ? 272 : mood === 'normal' ? 190 : 220} />;
}
function Space() { return useWindowDimensions().height < 740 ? null : <View style={s.space} />; }
export function RelinkIntro({ next, back }: { next: () => void; back: () => void }) {
  return <RelinkScreen back={back} footer={<Button onPress={next}>つなぎ直す思い出をえらぶ</Button>}>
    <Text accessibilityRole="header" style={s.heading}>新しい本のページに、{'\n'}前の思い出をつなぎ直すよ。</Text>
    <Space /><RelinkHero /><Space />
    <Card><Text>つなぎ直すと、前の本のそのページは開けなくなるよ。</Text></Card>
    <Space /><Text style={s.center}>新しい本を用意してね{'\n'}（買い足しのページでもよい）</Text><Space />
  </RelinkScreen>;
}
export function RelinkList({ trips, completed, choose, back }: { trips: RelinkTrip[]; completed: ReadonlySet<string>; choose: (trip: RelinkTrip) => void; back: () => void }) {
  return <RelinkScreen back={back}>
    <Text accessibilityRole="header" style={[s.heading, { textAlign: 'left' }]}>つなぎ直す思い出をえらぶ</Text>
    <Text style={s.muted}>新しいページにつなぎたい思い出を、{ '\n' }ひとつえらんでね。</Text>
    <View style={{ gap: 16 }}>{trips.map((trip,index) => {
      const done = completed.has(trip.id);
      return <Entrance key={trip.id} index={index}><Pressable accessibilityRole="button" accessibilityLabel={`${relinkTitle(trip)}${done ? '、つなぎ直し済み' : ''}`} accessibilityState={{ disabled: done }} disabled={done} onPress={() => choose(trip)} style={[s.trip, done && { minHeight: 176 }]}>
        {trip.photo ? <Image source={{ uri: trip.photo }} cachePolicy="none" contentFit="cover" style={s.photo} /> : <View style={[s.photo, s.noPhoto]}><Text style={s.muted}>思い出の写真</Text></View>}
        <View style={{ flex: 1, gap: 3 }}><Text style={s.tripTitle}>{relinkTitle(trip)}</Text>{!!relinkDates(trip) && <Text style={[s.muted,{fontFamily:t.font.latin}]}>{relinkDates(trip)}</Text>}{!!trip.placeName && <Text style={s.muted}>{trip.placeName}</Text>}{done && <Text style={s.badge}>✓ つなぎ直し済み</Text>}</View>
      </Pressable></Entrance>;
    })}</View>
    {!trips.length && <Text style={s.center}>つなぎ直す思い出は、まだないよ。</Text>}
    <Text style={[s.muted, s.center, { marginTop: 16 }]}>写真と思い出の名前で、たしかめてね。</Text>
  </RelinkScreen>;
}
export function RelinkScan({ cancel, error, retry, android = Platform.OS === 'android' }: { cancel: () => void; error?: string | null; retry?: () => void; android?: boolean }) {
  return <RelinkScreen scan back={cancel} footer={<Button secondary tall onPress={cancel}>やめる</Button>}>
    <Text accessibilityRole="header" style={[s.heading, { textAlign: 'left', fontSize: 26, lineHeight: 39 }]}>新しいページに、{'\n'}スマホをタッチしてね</Text>
    <Space /><RelinkHero mood="book" /><Space />
    <Card><Text>{android ? 'Androidの背面のまんなかを、' : 'iPhoneの上のほうを、'}{'\n'}そっと近づけてね。</Text></Card>
    <ErrorLine>{error}</ErrorLine>{retry && <Button onPress={retry}>もう一度、タッチする</Button>}<Space />
  </RelinkScreen>;
}
export function RelinkConfirm({ trip, position, confirm, cancel, busy, error, rescan }: { trip: RelinkTrip; position: number | null; confirm: () => void; cancel: () => void; busy: boolean; error?: string | null; rescan?: () => void }) {
  const compact = useWindowDimensions().height < 740;
  return <RelinkScreen blockBack={busy} back={busy ? undefined : cancel} footer={<>
    {rescan ? <Button onPress={rescan}>新しいページにタッチする</Button> : <Button busy={busy} onPress={confirm}>つなぎ直す</Button>}
    <Button secondary disabled={busy} onPress={cancel}>やめる</Button>
  </>}>
    <Text accessibilityRole="header" style={s.heading}>このページに{'\n'}『{relinkTitle(trip)}』を{'\n'}つなぎ直す？</Text>
    <Space /><View style={[pageStyles.paper,compact&&{minHeight:200,paddingVertical:12,gap:6}]}>
      <View style={pageStyles.bindingTop} /><View style={pageStyles.bindingBottom} />
      <Text style={s.center}>{position === null ? '新しいページ' : '新しい本のページ'}</Text>
      {position !== null && <><Text testID="relink-position" style={pageStyles.number}>{String(position).padStart(2,'0')}</Text><Text style={[s.muted,s.center]}>{position}ページ目</Text></>}
      <Image source={require('../../assets/remori/ornaments/red-knot.svg')} style={{width:30,height:25,alignSelf:'center'}} />
    </View><Space /><ErrorLine>{error}</ErrorLine>
  </RelinkScreen>;
}
export function RelinkDone({ result, next, home }: { result: RelinkResult; next: () => void; home: () => void }) {
  return <RelinkScreen footer={<><Button onPress={next}>つぎの思い出をつなぎ直す</Button><Button secondary onPress={home}>ホームへ</Button></>}>
    <Text accessibilityRole="header" style={s.heading}>つなぎ直したよ。</Text>
    <Space /><RelinkHero mood="happy" large /><Space />
    <Text style={[s.center,{fontSize:20,lineHeight:34}]}>この思い出は、{'\n'}このページで開くよ。</Text>
    {result.position !== null && <Text testID="relink-position" style={[s.muted,s.center]}>新しい本の <Text style={{color:t.color.action,fontSize:20}}>{String(result.position).padStart(2,'0')}</Text> ページ</Text>}
    <Space />
  </RelinkScreen>;
}
const pageStyles = StyleSheet.create({
  paper: { width:242,minHeight:236,alignSelf:'center',borderWidth:1,borderColor:t.color.gold,borderRadius:16,backgroundColor:'#fff',padding:24,gap:10,justifyContent:'center',boxShadow:'5px 6px 0 #fff, 7px 8px 0 #e8ddcb' },
  number: { fontSize:68,lineHeight:80,color:t.color.action,textAlign:'center',fontFamily:t.font.latin },
  bindingTop: {position:'absolute',left:-10,top:36,width:25,height:14,borderWidth:2,borderColor:t.color.gold,backgroundColor:'#fffefc',borderRadius:8},
  bindingBottom: {position:'absolute',left:-10,bottom:36,width:25,height:14,borderWidth:2,borderColor:t.color.gold,backgroundColor:'#fffefc',borderRadius:8},
});
export const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: t.color.background }, frame: { flex: 1, width: '100%', maxWidth: 430, alignSelf: 'center', overflow: 'hidden' },
  nav: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingTop: 8, paddingBottom: 8 }, back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  content: { flexGrow: 1, paddingHorizontal: 24, paddingTop: 8, paddingBottom: 24, gap: 20 }, footer: { paddingHorizontal: 24, paddingTop: 16, paddingBottom: 10, gap: 12 },
  heading: { fontSize: 24, lineHeight: 35, textAlign: 'center' }, center: { textAlign: 'center' }, subtitle: { textAlign: 'center', fontSize: 12, lineHeight: 20, color: t.color.muted }, muted: { color: t.color.muted, lineHeight: 27 },
  space: { flex: 1, minHeight: 0 },
  trip: { minHeight: 144, flexDirection: 'row', alignItems: 'flex-start', padding: 16, gap: 14, backgroundColor: '#fff', borderWidth: 1, borderColor: t.color.line, borderRadius: 18, boxShadow: '0 4px 0 #f1e9de' }, photo: { width: 88, height: 88, borderRadius: 8, marginTop: 8 }, noPhoto: { backgroundColor: t.color.warm, alignItems: 'center', justifyContent: 'center' }, tripTitle: { fontSize: 17, lineHeight: 28 }, badge: { alignSelf: 'flex-start', marginTop: 5, color: t.color.action, backgroundColor: '#fff4ef', borderColor: '#f7b9ad', borderWidth: 1, borderRadius: 4, paddingHorizontal: 7, fontSize: 14, lineHeight: 26 },
});
