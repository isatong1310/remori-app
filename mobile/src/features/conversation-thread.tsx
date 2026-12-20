import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Pressable } from '../components/feedback-pressable';
import { Text } from '../components/talk-ui';
import { VideoThumb } from '../components/video-thumb';
import type { ChatItem } from '../lib/chat';
import type { Media } from '../lib/page';
import { conversationThread } from '../lib/conversation-thread';
import { talkColor as c } from '../lib/talk-colors';

// 返事のあとで必要な時だけ開く。入力中も、新しい発言のたびも、勝手に展開しない。
export function ConversationThread({ items, media, onExpandedChange }: { items: ChatItem[]; media: Media[]; onExpandedChange?: (expanded: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const thread = useMemo(() => conversationThread(items, media.length), [items, media.length]);
  if (!thread.words.length) return null;
  const finding = thread.finding;
  const accepted = finding?.reaction === 'yes';
  const declined = finding?.reaction === 'no' || finding?.reaction === 'partly';
  const cited = new Set(finding?.quotedWordIds ?? []);
  return <View testID="conversation-thread" style={s.container}>
    <Pressable accessibilityRole="button" accessibilityLabel={open ? '言葉と気づきを結ぶ糸を閉じる' : '言葉と気づきを結ぶ糸を開く'} accessibilityState={{ expanded: open }} onPress={() => { onExpandedChange?.(!open); setOpen(!open); }} style={s.toggle}>
      <Text style={s.title}>言葉と気づきを結ぶ糸</Text><Text style={s.count}>{thread.words.length}件</Text><Text style={s.count}>{open ? '−' : '＋'}</Text>
    </Pressable>
    {open && <View testID="conversation-thread-open" style={s.open}>
      <Text style={s.section}>きみの言葉・選んだ場面</Text>
      <Text style={s.note}>番号は話した順。ぼくが引用した言葉には、同じ番号の結び目が付くよ。</Text>
      {thread.words.map((word, index) => {
        const file = word.photo ? media[word.photo - 1] : undefined;
        return <View key={word.id} testID={`conversation-${word.id}`} style={s.row}>
          <View style={s.rail} accessible={false}>{index < thread.words.length - 1 && <View style={s.line}/>}<View style={[s.knot, cited.has(word.id) && s.citedKnot]}><Text style={s.ordinal}>{word.order}</Text></View></View>
          <View style={s.word}>
            <Text style={s.note}>{word.correction ? 'きみが言い直したこと' : file ? 'きみが選んだ場面' : 'きみが話したこと'}</Text>
            {!!word.text && <Text style={s.words}>「{word.text}」</Text>}
            {file && <View style={s.photo}>{file.kind === 'photo' ? <Image source={{ uri: file.url }} contentFit="contain" style={StyleSheet.absoluteFill}/> : <VideoThumb uri={file.url}/>}</View>}
            {cited.has(word.id) && <Text style={s.linkLabel}>↓ 下の{accepted ? '確かめたこと' : '仮説'}に引用</Text>}
          </View>
        </View>;
      })}
      {finding && <View testID="conversation-thread-finding" style={[s.finding, !accepted && !declined && s.pending]}>
        <Text style={s.findingStatus}>{accepted ? '✓ 合ってると答えたこと' : finding.reaction === 'no' ? 'きみの返事：違う' : finding.reaction === 'partly' ? 'きみの返事：ちょっと違う' : '？ まだ確かめていない仮説'}</Text>
        {declined ? <><Text style={s.words}>{finding.correction ? `「${finding.correction}」` : '言い直した言葉は、まだないよ。'}</Text><Text style={s.note}>元の仮説は、確かめたことには加えないよ。</Text></> : <>
          {!!finding.quotedWordIds.length && <View style={s.citations}>
            <Text style={s.note}>この言葉を引用しているよ</Text>
            <View style={s.citationNumbers}>{thread.words.filter(word => cited.has(word.id)).map(word => <View key={word.id} style={s.citationNumber}><Text style={s.ordinal}>{word.order}</Text></View>)}<Text style={s.note}>の結び目 → {accepted ? '確かめたこと' : 'ぼくの仮説'}</Text></View>
          </View>}
          <Text style={s.findingTitle}>{finding.label}</Text>
          <Text style={s.words}>{finding.sentence}</Text>
          {!accepted && <Text style={s.note}>合っているかは、きみが決めてね。</Text>}
        </>}
      </View>}
    </View>}
  </View>;
}
const s = StyleSheet.create({
  container: { borderWidth: 1, borderColor: '#596a82', borderRadius: 15, backgroundColor: '#253044' },
  toggle: { minHeight: 48, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 9, paddingHorizontal: 12, paddingVertical: 10 },
  title: { flex: 1, fontSize: 14, lineHeight: 23, color: '#f2eef8' }, count: { fontSize: 12, lineHeight: 21, color: '#d2dbee' },
  section: { fontSize: 15, lineHeight: 25, color: c.ink },
  open: { paddingHorizontal: 12, paddingBottom: 14, gap: 12 }, note: { fontSize: 12, lineHeight: 21, color: '#d2dbee' },
  row: { flexDirection: 'row', gap: 10 }, rail: { width: 32, alignItems: 'center' },
  line: { position: 'absolute', width: 2, top: 20, bottom: -13, backgroundColor: '#7c8aa4' },
  knot: { minWidth: 28, minHeight: 28, paddingHorizontal: 4, paddingVertical: 2, borderRadius: 16, borderWidth: 1, borderColor: '#b1bfdb', backgroundColor: '#253044', alignItems: 'center', justifyContent: 'center' },
  citedKnot: { borderColor: '#e0c4f0', backgroundColor: '#655078', borderWidth: 2 },
  ordinal: { fontSize: 11, lineHeight: 18, color: '#fffefc' }, word: { flex: 1, gap: 4, paddingBottom: 6 },
  linkLabel: { fontSize: 12, lineHeight: 21, color: '#e0c4f0' },
  words: { fontSize: 14, lineHeight: 25, color: c.ink }, photo: { width: 120, height: 90, borderRadius: 8, overflow: 'hidden', backgroundColor: '#192235' },
  finding: { padding: 12, borderWidth: 1.5, borderColor: '#c3a9d8', borderRadius: 12, gap: 7, backgroundColor: '#3a3046' }, pending: { borderStyle: 'dashed' },
  findingStatus: { fontSize: 12, lineHeight: 21, color: '#ead8f7' }, findingTitle: { fontSize: 17, lineHeight: 28, color: c.ink },
  citations: { borderBottomWidth: 1, borderColor: '#80708e', paddingBottom: 8, marginBottom: 3, gap: 7 },
  citationNumbers: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
  citationNumber: { minWidth: 28, minHeight: 28, paddingHorizontal: 4, paddingVertical: 2, borderRadius: 16, borderWidth: 2, borderColor: '#e0c4f0', backgroundColor: '#655078', alignItems: 'center', justifyContent: 'center' },
});
