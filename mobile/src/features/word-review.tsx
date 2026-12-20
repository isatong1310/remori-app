import { useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { Button, ErrorLine, Field, FormCard, Heading, Note, Screen, Text, TextButton } from '../components/journey-ui';
import { RemoriActor } from '../components/remori-actor';
import { Pressable } from '../components/feedback-pressable';
import { ApiError, type CallApi } from '../lib/api';
import { useDraftState } from '../lib/flow-drafts';
import { usePageAction } from '../lib/use-action';
import { initialReviewWords, moviePreferences, updateReviewedSpeech, wordReviewWriter, type MoviePreferences, type ReviewWords, type WordReview } from '../lib/word-review';
import { useTextLayout } from '../lib/text-layout';
import { TripVideo } from '../components/trip-video';
import { MusicPreview } from '../components/music-preview';
import type { Media } from '../lib/page';
import { theme as t } from '../theme';

const paceOptions = [{ value: 'natural', label: '自然な速さ', detail: '場面に合わせて、緩急をつける' }, { value: 'brisk', label: 'きびきび', detail: '場面を、軽やかに切り替える' }, { value: 'gentle', label: 'ゆったり', detail: 'ひとつの場面を、少し長く見る' }] as const;
const lengthOptions = [{ value: 'auto', label: 'おまかせ', detail: '写真と動画、残す言葉に合わせる' }, { value: 'short', label: '短く', detail: '場面の長さを、短めにまとめる' }, { value: 'full', label: 'じっくり', detail: '選んだ素材を、長めに味わう' }] as const;
const musicOptions = [{ value: 'warm', label: 'あたたかい', detail: 'やわらかな響きで、思い出を包む' }, { value: 'bright', label: '軽やか', detail: '弾む音で、場面をつないでいく' }, { value: 'calm', label: '静か', detail: 'ゆっくり広がる音で、余韻を残す' }, { value: 'none', label: '音楽なし', detail: '撮った動画の声や音だけを残す' }] as const;
function PreferenceChoice({ label, detail, checked, disabled, choose, compact = false }: { label: string; detail: string; checked: boolean; disabled: boolean; choose: () => void; compact?: boolean }) {
  return <Pressable accessibilityRole="radio" accessibilityLabel={label} accessibilityHint={detail} accessibilityState={{ checked, disabled }} disabled={disabled} onPress={choose} style={{ minHeight: 56, padding: 12, borderWidth: 1.5, borderRadius: 12, borderColor: checked ? t.color.action : t.color.line, backgroundColor: checked ? t.color.soft : t.color.surface, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
    <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: checked ? t.color.action : t.color.muted, alignItems: 'center', justifyContent: 'center' }}>{checked && <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: t.color.action }}/>}</View>
    <View style={{ flex: 1, gap: 4 }}><Text>{label}</Text>{!compact && <Text style={{ fontSize: 12, lineHeight: 20, color: t.color.muted }}>{detail}</Text>}</View>
  </Pressable>;
}

export function ReviewMovieWords({ api, pageId, initial, done, close, media = [] }: {
  api: CallApi; pageId: string; initial: WordReview; done: () => Promise<void>; close: () => void; media?: Media[];
}) {
  const [words, setWords] = useDraftState<ReviewWords>(`movie-words:${pageId}`, initialReviewWords(initial));
  const [step, setStep] = useState<'words' | 'finish'>('words');
  const [playing, setPlaying] = useState<string | null>(null);
  const [choosing, setChoosing] = useState<'quote' | 'keep_quote' | null>(null);
  const [preferencesOpen, setPreferencesOpen] = useState(false), [insightOpen, setInsightOpen] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [submitted, setSubmitted] = useDraftState(`movie-words:${pageId}:submitted`, initial.state === 'confirmed');
  const [acceptedEarlier, setAcceptedEarlier] = useDraftState(`movie-words:${pageId}:accepted-earlier`, false);
  const confirmed = submitted || initial.state === 'confirmed';
  const accepted = useRef(confirmed);
  const action = usePageAction(), { fontScale, largeText } = useTextLayout();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null), alive = useRef(true);
  const write = useMemo(() => wordReviewWriter((value, confirm) => api(`/api/p/${pageId}/words`, { method: confirm ? 'POST' : 'PATCH', body: value })), [api, pageId]);
  useEffect(() => { alive.current = true; return () => { alive.current = false; if (timer.current) clearTimeout(timer.current); }; }, []);
  function lockEarlier(failure: unknown) {
    if (!(failure instanceof ApiError) || failure.code !== 'ALREADY_CONFIRMED') return false;
    accepted.current = true; setSubmitted(true); setAcceptedEarlier(true); setSaveError('');
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    return true;
  }
  function save(next: ReviewWords) {
    if (accepted.current || confirmed) return;
    setWords(next); setSaveError('');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { timer.current = null; void write(next).catch(failure => { if (alive.current && !lockEarlier(failure)) setSaveError('まだ保存できていないよ。もう一度、試してみよう。'); }); }, 400);
  }
  function change(key: 'quote' | 'keep_quote', value: string) { save({ ...words, [key]: value }); }
  const preferences = moviePreferences(words.preferences);
  function choosePreference<K extends keyof MoviePreferences>(key: K, value: MoviePreferences[K]) { save({ ...words, preferences: moviePreferences({ ...preferences, [key]: value }) }); }
  function finish(confirm: boolean) {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    void action.run(async () => {
      if (accepted.current || confirmed) { if (confirm) await done(); else close(); return; }
      try { await write(words, confirm); } catch (failure) { if (lockEarlier(failure)) return; throw failure; }
      setSaveError('');
      // 注文の受理と、次の画面の読み込みを分ける。読み込みだけ失敗しても再編集・再注文しない。
      if (confirm) { accepted.current = true; setSubmitted(true); await done(); } else close();
    });
  }
  const selectedMusic = musicOptions.find(option => option.value === (preferences.music ?? 'warm'))!;
  if (confirmed) return <Screen title="思い出の動画" onBack={close} blockBack={action.busy} showBook={false}>
    <Heading>{acceptedEarlier ? '先に届いた内容で、受け付けているよ。' : '動画づくりを、受け付けたよ。'}</Heading>
    <RemoriActor pose="cherish" width={120} height={120} decorative />
    <Text>{acceptedEarlier ? 'あとから直した言葉や音楽には、変わっていないよ。進み具合を見てみよう。' : '確かめた言葉と音楽で、つくっているよ。この画面を閉じても大丈夫。'}</Text>
    <ErrorLine>{action.error ? '進み具合を、いまは読み込めなかったよ。もう一度、確かめてみよう。' : null}</ErrorLine>
    <Button busy={action.busy} onPress={() => finish(true)}>進み具合を読み直す</Button>
    <TextButton disabled={action.busy} onPress={close}>いったん閉じる</TextButton>
  </Screen>;
  return <Screen key={step} title={step === 'words' ? '動画に残す言葉' : '動画の仕上がり'} onBack={() => step === 'finish' ? setStep('words') : finish(false)} blockBack={action.busy} showBook={false}>
    <Text style={{ fontSize: 13, lineHeight: 22, color: t.color.muted }}>{step === 'words' ? '1 / 2　言葉を確かめる' : '2 / 2　音楽と仕上がり'}</Text>
    {step === 'words' ? <>
    <Heading>この言葉で、残そうか。</Heading>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      {!largeText && <RemoriActor pose="listening" width={64} height={64} decorative />}
      <Text style={{ flex: 1, fontSize: 14, lineHeight: 24 }}>書き直しても、空欄にしても大丈夫だよ。</Text>
    </View>
    {(['quote', 'keep_quote'] as const).map((key) => <FormCard key={key}>
      <Field label={key === 'quote' ? 'いちばん残したい場面' : '残したい理由'} value={words[key]} onChangeText={value => change(key, value)} editable={!action.busy} multiline maxLength={key === 'quote' ? 120 : 60} textAlignVertical="top" style={{ minHeight: 92 * Math.min(fontScale, 2), lineHeight: 26 }} />
      {!!initial.candidates.length && <View style={{ gap: 4 }}>
        <TextButton disabled={action.busy} onPress={() => setChoosing(choosing === key ? null : key)}>{choosing === key ? 'ほかの一文を、閉じる' : '話したほかの一文から選ぶ'}</TextButton>
        {choosing === key && initial.candidates.slice(0, 2).map(candidate => <Button key={candidate} secondary disabled={action.busy} onPress={() => { change(key, candidate); setChoosing(null); }}>{candidate}</Button>)}
      </View>}
    </FormCard>)}
    {!!initial.speech?.length && <>
      <Heading>動画の中の声も、確かめよう。</Heading>
      <Note>うまく聞き取れなかった声があるよ。{'\n'}字幕に残したい言葉だけ、書いてね。空欄なら、字幕にしないよ。</Note>
      {initial.speech.slice(0, 3).map((item, index) => {
        const source = media.find(file => file.id === item.mediaId && file.kind === 'video');
        const value = words.speech?.find(saved => saved.id === item.id)?.text ?? '';
        const label = `声の言葉 ${index + 1}`;
        return <FormCard key={item.id}>
          <Text>{`${source ? `動画 ${media.filter(file => file.kind === 'video').findIndex(file => file.id === item.mediaId) + 1}` : '元の動画'} の ${item.from.toFixed(1)}〜${item.to.toFixed(1)} 秒`}</Text>
          {source?.url && <>
            <TextButton disabled={action.busy} onPress={() => setPlaying(playing === item.id ? null : item.id)}>{playing === item.id ? '動画を閉じる' : '元の動画で、声を聞く'}</TextButton>
            {playing === item.id && <View style={{ height: 240, overflow: 'hidden', borderRadius: 12 }}><TripVideo uri={source.url} title={label} /></View>}
          </>}
          <Field label={label} value={value} onChangeText={text => save(updateReviewedSpeech(words, initial, item.id, text))} editable={!action.busy} multiline maxLength={120} textAlignVertical="top" style={{ minHeight: 92 * Math.min(fontScale, 2), lineHeight: 26 }} />
          {!!value.trim() && <Note>書いてくれた、この言葉を字幕に残すよ。</Note>}
        </FormCard>;
      })}
    </>}
    {initial.insight && <FormCard>
      <Text style={{ fontSize: 12, color: t.color.muted }}>いっしょに確かめたこと</Text>
      <Text style={{ fontSize: 18, lineHeight: 29 }}>{initial.insight.label}</Text>
      <Note>この見出しも、動画に添えるよ。</Note>
      <TextButton disabled={action.busy} onPress={() => setInsightOpen(!insightOpen)}>{insightOpen ? '確かめた言葉を、閉じる' : '確かめた言葉を、全文読む'}</TextButton>
      {insightOpen && <Text style={{ lineHeight: 27 }}>{initial.insight.sentence}</Text>}
    </FormCard>}
    <ErrorLine>{action.error || saveError}</ErrorLine>
    <Button disabled={action.busy} onPress={() => { setPlaying(null); setStep('finish'); }}>音楽と仕上がりへ</Button>
    <TextButton disabled={action.busy} onPress={() => finish(false)}>あとで、つづける</TextButton>
    </> : <>
    <Heading>どんな雰囲気で、残そうか。</Heading>
    <FormCard>
      <Text style={{ fontSize: 18 }}>音楽の雰囲気</Text>
      <View accessibilityRole="radiogroup" accessibilityLabel="音楽の雰囲気" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{musicOptions.map(option => <View key={option.value} style={{ flexBasis: largeText ? '100%' : '47%', flexGrow: 1 }}><PreferenceChoice {...option} compact checked={selectedMusic.value === option.value} disabled={action.busy} choose={() => choosePreference('music', option.value)}/></View>)}</View>
      <Text accessibilityLiveRegion="polite" style={{ fontSize: 14, lineHeight: 24 }}>{selectedMusic.detail}</Text>
      {selectedMusic.value !== 'none' && <MusicPreview music={selectedMusic.value} label={selectedMusic.label} disabled={action.busy} />}
      {selectedMusic.value !== 'none' && <Note>動画の中の声は、音楽より聞こえるようにするよ。</Note>}
    </FormCard>
    <FormCard>
      <Pressable accessibilityRole="button" accessibilityLabel="動画の仕上がりを選ぶ" accessibilityState={{ expanded: preferencesOpen, disabled: action.busy }} disabled={action.busy} onPress={() => setPreferencesOpen(!preferencesOpen)} style={{ minHeight: 48, justifyContent: 'center', gap: 7 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Text style={{ flex: 1, fontSize: 18 }}>動画の仕上がり</Text><Text style={{ color: t.color.action }}>{preferencesOpen ? '−' : '＋'}</Text></View>
        <Text style={{ fontSize: 13, lineHeight: 22, color: t.color.muted }}>{paceOptions.find(option => option.value === preferences.pace)?.label}・{lengthOptions.find(option => option.value === preferences.length)?.label}</Text>
      </Pressable>
      <Note>好みがあれば、ここで変えられるよ。</Note>
      {preferencesOpen && <View style={{ gap: 12 }}>
        <View accessibilityRole="radiogroup" accessibilityLabel="動画のテンポ" style={{ gap: 8 }}><Text>テンポ</Text>{paceOptions.map(option => <PreferenceChoice key={option.value} {...option} checked={preferences.pace === option.value} disabled={action.busy} choose={() => choosePreference('pace', option.value)}/>)}</View>
        <View accessibilityRole="radiogroup" accessibilityLabel="動画の長さ" style={{ gap: 8 }}><Text>長さ</Text>{lengthOptions.map(option => <PreferenceChoice key={option.value} {...option} checked={preferences.length === option.value} disabled={action.busy} choose={() => choosePreference('length', option.value)}/>)}</View>
        <Note>言葉を読む時間は残すよ。{'\n'}動画の中の声や音楽の速さは、変えないよ。</Note>
      </View>}
    </FormCard>
    {/* 言葉の確認を経てから仕上がりへ。段を戻っても同じ下書きと保存順を保つ。 */}
    <View testID="movie-words-actions" style={{ gap: 10 }}>
      <ErrorLine>{action.error || saveError}</ErrorLine>
      <Button busy={action.busy} onPress={() => finish(true)}>このまま、動画をつくる</Button>
      <Note>つくり始めたら、この画面は閉じて大丈夫。</Note>
      <TextButton disabled={action.busy} onPress={() => setStep('words')}>言葉を見直す</TextButton>
      <TextButton disabled={action.busy} onPress={() => finish(false)}>あとで、つづける</TextButton>
    </View>
    </>}
  </Screen>;
}
