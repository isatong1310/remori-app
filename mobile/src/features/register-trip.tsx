import { PendingQuestion } from './pending-question';
import { Pressable } from '../components/feedback-pressable';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Button, ErrorLine, Field, FormCard, Heading, Hero, Icon, Note, Pouch, Screen, Steps, Text } from '../components/journey-ui';
import { PlaceMap } from '../components/place-map';
import type { CallApi } from '../lib/api';
import { dotDate, type Memory } from '../lib/page';
import { addDays, calendarMonth, companionsChoices, isoDate, reversePlace, saveTrip, searchPlace, tripDays, type Candidate, type LatLng, type TripInput } from '../lib/trip';
import { theme as t } from '../theme';
import { usePageAction } from '../lib/use-action';
import { useTextLayout } from '../lib/text-layout';

export function Calendar({ value, days, onChange }: { value: string; days: number; onChange: (date: string) => void }) {
  const { largeText } = useTextLayout();
  const [month, setMonth] = useState(() => { const [y, m] = (value || isoDate(new Date())).split('-').map(Number); return { y, m: m - 1 }; });
  const [choosingMonth, setChoosingMonth] = useState(false);
  const [yearInput, setYearInput] = useState(''), [monthInput, setMonthInput] = useState('');
  const targetMonth = calendarMonth(yearInput, monthInput);
  const offset = (new Date(month.y, month.m, 1).getDay() + 6) % 7;
  const cells = Array.from({ length: 42 }, (_, i) => new Date(month.y, month.m, 1 - offset + i));
  const end = value ? addDays(value, days - 1) : '';
  function move(delta: number) { const date = new Date(month.y, month.m + delta, 1); setMonth({ y: date.getFullYear(), m: date.getMonth() }); setChoosingMonth(false); }
  function toggleMonth() { setYearInput(String(month.y)); setMonthInput(String(month.m + 1)); setChoosingMonth(value => !value); }
  return <View testID="calendar-week" style={[s.calendar, { width: '100%', padding: largeText ? 4 : 8 }]}>
    <View style={s.row}>
      <Pressable sound="select" accessibilityRole="button" accessibilityLabel="前の月" disabled={month.y === 1000 && month.m === 0} onPress={() => move(-1)} style={s.touch}><Text>‹</Text></Pressable>
      <Pressable sound="select" accessibilityRole="button" accessibilityLabel={`${month.y}年${month.m + 1}月、年月を選ぶ`} accessibilityState={{ expanded: choosingMonth }} onPress={toggleMonth} style={{ flex: 1, minHeight: 44, justifyContent: 'center', gap: 2 }}>
        <Text style={{ textAlign: 'center', fontFamily: t.font.latin, fontSize: 18 }}>{month.y} / {String(month.m + 1).padStart(2, '0')}</Text>
        <Text style={{ textAlign: 'center', fontSize: 12, lineHeight: 20, color: t.color.action }}>年月を選ぶ {choosingMonth ? '⌃' : '⌄'}</Text>
      </Pressable>
      <Pressable sound="select" accessibilityRole="button" accessibilityLabel="次の月" disabled={month.y === 9999 && month.m === 11} onPress={() => move(1)} style={s.touch}><Text>›</Text></Pressable>
    </View>
    {choosingMonth && <View testID="calendar-month-picker" style={{ padding: 8, gap: 12 }}>
      <View style={{ flexDirection: largeText ? 'column' : 'row', gap: 12 }}>
        <View style={{ flex: largeText ? undefined : 1 }}><Field label="年（西暦）" keyboardType="number-pad" maxLength={4} value={yearInput} onChangeText={setYearInput} placeholder="1996" /></View>
        <View style={{ flex: largeText ? undefined : 1 }}><Field label="月" keyboardType="number-pad" maxLength={2} value={monthInput} onChangeText={setMonthInput} placeholder="4" /></View>
      </View>
      {!!yearInput && !!monthInput && !targetMonth && <ErrorLine>年は西暦4桁、月は1〜12で書いてね。</ErrorLine>}
      <Button secondary disabled={!targetMonth} onPress={() => { if (targetMonth) { setMonth(targetMonth); setChoosingMonth(false); } }}>この年月へ移動</Button>
      <Note>移動したあと、日を選んでね。</Note>
    </View>}
    <View style={s.grid}>{['月', '火', '水', '木', '金', '土', '日'].map((day) => <Text key={day} style={s.week}>{day}</Text>)}</View>
    <View style={s.grid}>{cells.map((date) => { const iso = isoDate(date), selected = iso === value || iso === end; return <Pressable sound="select" key={iso} accessibilityRole="button" accessibilityLabel={`${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`} accessibilityState={{ selected: iso === value }} disabled={date.getFullYear() < 1000 || date.getFullYear() > 9999} onPress={() => onChange(iso)} style={[s.day, selected && { backgroundColor: t.color.action }, !!value && iso > value && iso < end && { backgroundColor: t.color.soft }]}><Text style={{ fontFamily: t.font.latin, fontSize: largeText ? 14 : 16, textAlign: 'center', color: selected ? t.color.background : date.getMonth() === month.m ? t.color.ink : t.color.input }}>{date.getDate()}</Text></Pressable>; })}</View>
  </View>;
}
export function RegisterTrip({ userId, api, pageId, pageLabel, initial, done, cancel, initialStep = 0, preview = false, save }: { userId?: string; api: CallApi; pageId: string; pageLabel: string; initial: Memory | null; done: () => Promise<void>; cancel?: () => void; initialStep?: number; save?: (input: TripInput) => Promise<void>; preview?: boolean }) {
  const { largeText } = useTextLayout();
  const [step, setStep] = useState(initialStep);
  const [startDate, setStartDate] = useState(initial?.start_date ?? '');
  const [days, setDays] = useState(initial?.start_date && initial?.end_date ? tripDays(initial.start_date, initial.end_date) : 1);
  const [companions, setCompanions] = useState(initial?.companions ?? null);
  const [placeName, setPlaceName] = useState(initial?.place_name ?? '');
  const [point, setPoint] = useState<LatLng | null>(initial?.place_lat != null && initial?.place_lng != null ? { lat: initial.place_lat, lng: initial.place_lng } : null);
  const [autoName, setAutoName] = useState(!initial?.place_name);
  const [pinName, setPinName] = useState<string | null>(null);
  const [pinCleared, setPinCleared] = useState(false);
  const [candidates, setCandidates] = useState<Candidate[] | null>(null);
  const [searching, setSearching] = useState(false), [resolving, setResolving] = useState(false);
  const [placeError, setPlaceError] = useState<string | null>(null);
  const [title, setTitle] = useState(initial?.title ?? '');
  const request = useRef<AbortController | null>(null);
  const action = usePageAction();
  useEffect(() => () => request.current?.abort(), []);
  function invalidate() { request.current?.abort(); request.current = null; setSearching(false); setResolving(false); }
  async function search() {
    if (!placeName.trim()) return;
    invalidate(); const controller = new AbortController(); request.current = controller; setSearching(true); setPlaceError(null);
    try { const { results } = await searchPlace(api, placeName, controller.signal); if (controller.signal.aborted) return; setCandidates(results); if (results.length === 1) choose(results[0]); }
    catch { if (!controller.signal.aborted) setPlaceError('地図を読み込めなかったみたい。地名だけでも、先に進めるよ。'); }
    finally { if (!controller.signal.aborted) setSearching(false); }
  }
  function choose(candidate: Candidate) { invalidate(); setPoint({ lat: candidate.lat, lng: candidate.lng }); setPlaceName(candidate.name); setPinName(candidate.name); setPinCleared(false); setAutoName(true); setCandidates(null); }
  async function pick(next: LatLng) {
    invalidate(); const controller = new AbortController(); request.current = controller;
    setResolving(true); setPoint(next); setPinCleared(false); setCandidates(null); setPinName('…');
    try { const { name } = await reversePlace(api, next, controller.signal); if (controller.signal.aborted) return; setPinName(name ?? 'ここ'); if (name && (autoName || !placeName.trim())) { setPlaceName(name); setAutoName(true); } }
    catch { if (!controller.signal.aborted) setPinName('ここ'); }
    finally { if (!controller.signal.aborted) setResolving(false); }
  }
  function back() { if (action.busy) return; invalidate(); if (step === 0) cancel?.(); else setStep(step - 1); }
  const common = { blockBack: action.busy, title: '思い出の登録', subtitle: pageLabel, onBack: step === 0 && !cancel ? undefined : back };
  const companionText = companions === 'solo' ? 'ひとりで' : companions ? `${companionsChoices.find(choice => choice.key === companions)?.label}と` : 'まだ選んでいない';
  const steps = <Steps current={step} registration />;
  const commit = () => action.run(async () => {
    const input = { title, startDate, days, companions, companionsNote: initial?.companions_note ?? undefined, placeName, point };
    if (save) await save(input); else await saveTrip(api, pageId, input);
    await done();
  });
  if (step === 4) return <Screen key={step} {...common} footer={<><Button busy={action.busy} onPress={() => void commit()}>登録して、写真を選ぶ</Button><Button secondary disabled={action.busy} onPress={back}>戻って、見直す</Button></>}>
    <Hero mood="normal" size="tiny" /><Heading>この内容で、残そう。</Heading>
    <FormCard><Text style={{ fontSize: 20, lineHeight: 30 }}>{title.trim() || `${placeName.trim()}の思い出`}</Text><Text>{dotDate(startDate)}{days > 1 ? ` 〜 ${dotDate(addDays(startDate, days - 1))}` : ''}</Text><Text>{companionText}</Text><Text>{placeName}</Text></FormCard>
    <Pouch><Text style={{ fontSize: 18, lineHeight: 30 }}>結ぶ前の思い出は、あとから消せるよ。</Text><Text style={{ lineHeight: 26, marginTop: 8 }}>日付や名前、写真は、ぼくと話す前に見直せるよ。</Text></Pouch><ErrorLine>{action.error}</ErrorLine>
  </Screen>;
  if (step === 0) return <Screen key={step} {...common} footer={<>{!!startDate && <Text testID="date-summary" accessibilityLiveRegion="polite" style={{fontSize:13,lineHeight:22,textAlign:'center'}}>{dotDate(startDate)} 〜 {dotDate(addDays(startDate, days - 1))}・{days}日間</Text>}<Button disabled={!startDate} onPress={() => setStep(1)}>この日で、次へ</Button><Note>あとから直せるよ。</Note></>}>
    {steps}<PendingQuestion api={api} userId={userId} pageId={initial?pageId:undefined}/><Heading>そのときは、いつ？</Heading><Calendar value={startDate} days={days} onChange={setStartDate} /><View style={[s.calendar, s.row, { padding: 16, gap: 8 },largeText&&{flexWrap:'wrap'}]}><View style={{ flex: largeText ? undefined : 1, width:largeText?'100%':undefined }}><Text style={{ fontSize: 14 }}>何日間？</Text><Text style={{ fontSize: 12, lineHeight: 20 }}>数日間なら、はじまりの日を選んでね。</Text></View><Pressable sound="select" accessibilityRole="button" accessibilityLabel="1日へらす" disabled={days <= 1} onPress={() => setDays(days - 1)} style={s.counter}><Text>−</Text></Pressable><Text style={{ minWidth: 48, textAlign: 'center', fontSize: 14 }}>{days === 1 ? '1日' : `${days}日`}</Text><Pressable sound="select" accessibilityRole="button" accessibilityLabel="1日ふやす" disabled={days >= 30} onPress={() => setDays(days + 1)} style={s.counter}><Text>＋</Text></Pressable></View>
  </Screen>;
  if (step === 1) return <Screen key={step} {...common} footerInScroll footer={<><Button onPress={() => setStep(2)}>次へ</Button><Note>いまは選ばなくても進めるよ。</Note></>}>
    {steps}
    <View style={{ flexDirection: largeText ? 'column' : 'row', alignItems: 'center', gap: 12 }}>
      <View style={{ flex: largeText ? undefined : 1 }}><Heading>だれといた？</Heading></View><Hero mood="nod" size="tiny" />
    </View>
    <View style={s.chips}>{companionsChoices.map((choice) => <Pressable sound="select" key={choice.key} accessibilityRole="button" accessibilityState={{ selected: companions === choice.key }} onPress={() => setCompanions(companions === choice.key ? null : choice.key)}
      style={[s.chip, largeText && { width: '100%', padding: 10 }, companions === choice.key && { borderColor: t.color.wisteria, backgroundColor: t.color.wisteriaSoft }]}>
      <Text>{companions === choice.key ? '✓  ' : ''}{choice.label}</Text>
    </Pressable>)}</View>
    <Note>名前は書かなくて大丈夫。{'\n'}ぼくに話せる範囲で、教えてね。</Note>
  </Screen>;
  if (step === 2) return <Screen key={step} {...common} footer={<><Button disabled={!placeName.trim() || searching || resolving} onPress={() => setStep(3)}>この場所で、次へ</Button><Note>細かな場所まで決めなくても大丈夫。</Note></>}>
    {steps}<Heading>どこだった？</Heading><View style={{ flexDirection: largeText?'column':'row', alignItems: largeText?'stretch':'flex-end', gap: 8 }}><View style={{ flex: 1 }}><Field label="場所の名前" value={placeName} maxLength={80} placeholder="例：家の台所・近所の公園" returnKeyType="search" onSubmitEditing={() => void search()} onChangeText={(value) => { invalidate(); setCandidates(null); setPlaceError(null); setPlaceName(value); setAutoName(false); if (point) setPinCleared(true); setPoint(null); setPinName(null); }} /></View><Button secondary disabled={searching || !placeName.trim()} onPress={() => void search()}>{searching ? '…' : '探す'}</Button></View>
    {candidates && <FormCard>{!candidates.length && <Note>見つからなかったよ。地図をタップしても選べるよ。</Note>}{candidates.map((candidate, i) => <Pressable sound="select" key={i} accessibilityRole="button" onPress={() => choose(candidate)} style={{ minHeight: 44 }}><Text>{candidate.name}</Text><Note>{candidate.detail}</Note></Pressable>)}</FormCard>}
    <PlaceMap value={point} onPick={(next) => void pick(next)} preview={preview} /><Note>{point ? `ピンの場所：${pinName ?? (placeName.trim() || 'ここ')}\nピンは、指で動かせるよ。` : pinCleared ? '前のピンは外したよ。地図で選び直せるよ。名前だけでも進めるよ。' : '地図をタップすると、ピンが立つよ。名前だけでも進めるよ。'}</Note><ErrorLine>{placeError}</ErrorLine>
  </Screen>;
  return <Screen key={step} {...common} footer={<><Button busy={action.busy} onPress={() => { if (!initial || pageId === 'new') setStep(4); else void commit(); }}>{action.busy ? '思い出を、残しているよ…' : 'この思い出で、はじめる'}</Button><Note>思い出の名前は、あとから直せるよ。</Note></>}>
    {steps}<Heading>思い出に、名前をつけよう。</Heading><FormCard><Field label="思い出の名前" value={title} onChangeText={setTitle} maxLength={24} editable={!action.busy} placeholder={`${placeName.trim() || '場所'}の思い出`} /><Text style={{ fontSize: 12, lineHeight: 20.4 }}>短い言葉で、きみらしく。空のままなら「{placeName.trim() || '場所'}の思い出」にするね。</Text></FormCard>
    <Pouch>{[{ icon: 'calendar' as const, text: `${dotDate(startDate)}${days > 1 ? ` 〜 ${dotDate(addDays(startDate, days - 1))}` : ''}` }, { icon: 'heart' as const, text: companionText }, { icon: 'pin' as const, text: placeName }].map((row,i) => <View key={row.icon} style={[s.summary,i === 2 && {borderBottomWidth:0}]}><Icon name={row.icon} /><Text style={{ flex: 1, fontSize: 14, lineHeight:23.8 }}>{row.text}</Text></View>)}</Pouch><Hero size="tiny" /><ErrorLine>{action.error}</ErrorLine>
  </Screen>;
}
const s = StyleSheet.create({ row: { flexDirection: 'row', alignItems: 'center' }, calendar: { backgroundColor: t.color.background, borderWidth: 1, borderColor: t.color.line, borderRadius: 18, padding: 16 }, touch: { width: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' }, grid: { flexDirection: 'row', flexWrap: 'wrap' }, week: { width: '14.2857%', textAlign: 'center', fontSize: 12, color: t.color.muted }, day: { width: '14.2857%', minHeight: 46, borderRadius: 10, alignItems: 'center', justifyContent: 'center' }, counter: { width: 44, minHeight: 44, borderWidth: 1, borderColor: t.color.input, borderRadius: 12, justifyContent: 'center', alignItems: 'center' }, chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 }, chip: { width: '48%', borderWidth: 1.5, borderColor: t.color.input, backgroundColor: t.color.background, borderRadius: 12, minHeight: 56, alignItems: 'center', justifyContent: 'center' }, summary: { flexDirection: 'row', gap: 12, alignItems: 'center', paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: t.color.line } });
