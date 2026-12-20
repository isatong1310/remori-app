import { useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, ScrollView, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { Image } from 'expo-image';
import { Pressable } from './feedback-pressable';
import { Text } from './journey-ui';
import { VideoThumb } from './video-thumb';
import { feedback } from '../lib/feedback';
import type { CollectionItem } from '../lib/collection';
import { mediaDay } from '../lib/chronology';
import { theme as t } from '../theme';
import { useTextLayout } from '../lib/text-layout';

type Frame = { x: number; y: number; width: number; height: number };
type Drag = { id: string; from: number; to: number; x: number; y: number; startOffset: number; scrollOffset: number; pointerY: number };
export function MediaOrderGrid({ items, disabled, largeText, move, remove, onDragging }: {
  items: CollectionItem[]; disabled: boolean; largeText: boolean;
  move: (from: number, to: number) => void; remove: (id: string) => void; onDragging: (value: boolean) => void;
}) {
  const { fontScale } = useTextLayout();
  const [width, setWidth] = useState(0), [drag, setDrag] = useState<Drag | null>(null), [selected, select] = useState<string | null>(null);
  const active = useRef<Drag | null>(null), frames = useRef(new Map<string, Frame>());
  const bounds = useRef<View>(null);
  const scroll = useRef<ScrollView>(null), offset = useRef(0), viewport = useRef({ top: 0, height: 0, content: 0 });
  const cellWidth = largeText ? width : (width - 18) / 3;
  function update(x: number, y: number, pointerY: number) {
    const current = active.current, frame = current && frames.current.get(current.id);
    if (!current || !frame) return;
    const cy = frame.y + frame.height / 2 + y + offset.current - current.startOffset;
    const cx = frame.x + frame.width / 2 + x;
    let distance = Infinity, to = current.from;
    items.forEach((item, index) => {
      const f = frames.current.get(item.id); if (!f) return;
      const d = (f.x + f.width / 2 - cx) ** 2 + (f.y + f.height / 2 - cy) ** 2;
      if (d < distance) { distance = d; to = index; }
    });
    active.current = { ...current, to, x, y, pointerY, scrollOffset: offset.current }; setDrag(active.current);
  }
  // 端まで持っていけば、20枚の最後まで指を離さずに運べる。
  const tick = useEffectEvent(() => {
    const current = active.current; if (!current) return;
    const { top, height, content } = viewport.current;
    const delta = current.pointerY < top + 48 ? -10 : current.pointerY > top + height - 48 ? 10 : 0;
    const next = Math.max(0, Math.min(content - height, offset.current + delta));
    if (next === offset.current) return;
    offset.current = next; scroll.current?.scrollTo({ y: next, animated: false }); update(current.x, current.y, current.pointerY);
  });
  useEffect(() => { const timer = setInterval(tick, 32); return () => clearInterval(timer); }, []);
  function start(id: string, from: number, pointerY: number) {
    bounds.current?.measureInWindow((_x, y, _w, height) => { viewport.current = { ...viewport.current, top: y, height }; });
    active.current = { id, from, to: from, x: 0, y: 0, startOffset: offset.current, scrollOffset: offset.current, pointerY };
    setDrag(active.current); select(null); onDragging(true); feedback('lift');
  }
  function finish(commit: boolean) {
    const current = active.current; active.current = null; setDrag(null); onDragging(false);
    if (commit && current) feedback('place');
    if (commit && current && current.from !== current.to) {
      move(current.from, current.to); AccessibilityInfo.announceForAccessibility(`${current.to + 1}番目に動かしたよ`);
    }
  }
  return <GestureHandlerRootView onLayout={event => setWidth(event.nativeEvent.layout.width)} style={{ minHeight: 1 }}>
    <View testID="media-grid-viewport" ref={bounds} collapsable={false}><ScrollView ref={scroll} nestedScrollEnabled scrollEnabled={!drag} style={{ maxHeight: largeText ? 460 : 360 }}
      onLayout={() => bounds.current?.measureInWindow((_x, y, _w, height) => { viewport.current = { ...viewport.current, top: y, height }; })}
      onContentSizeChange={(_w, height) => { viewport.current.content = height; }}
      onScroll={event => { offset.current = event.nativeEvent.contentOffset.y; }} scrollEventThrottle={16}>
      <View style={s.grid}>{width > 0 && items.map((item, index) => {
        const moving = drag?.id === item.id;
        return <DragCell key={item.id} disabled={disabled} start={pointerY => start(item.id, index, pointerY)} update={update} finish={finish}><View testID={`media-cell-${index}`} onLayout={event => frames.current.set(item.id, event.nativeEvent.layout)}
          style={[s.cell, { width: cellWidth }, drag?.to === index && !moving && { borderColor: t.color.action, borderStyle: 'dashed' }, moving && { zIndex: 10, elevation: 12, boxShadow: '0 8px 18px #332d2b55', transform: [{ translateX: drag.x }, { translateY: drag.y + drag.scrollOffset - drag.startOffset }, { scale: 1.06 }] }]}>
          <Pressable sound="select" disabled={disabled || !!drag} onPress={() => select(selected === item.id ? null : item.id)}
            accessibilityRole="button" accessibilityLabel={`${index + 1}番目の${item.kind === 'photo' ? '写真' : '動画'}、${mediaDay(item.takenAt)}`}
            accessibilityHint="長押しで動かせます。タップすると前へ・後ろへのボタンが開きます。"
            accessibilityActions={[{ name: 'increment', label: '後ろへ' }, { name: 'decrement', label: '前へ' }]}
            onAccessibilityAction={event => { const to = index + (event.nativeEvent.actionName === 'increment' ? 1 : -1); if (!disabled && to >= 0 && to < items.length) move(index, to); }}
            style={{ height: cellWidth }}>
            {item.kind === 'photo' ? <Image draggable={false} source={{ uri: item.url }} contentFit="cover" style={StyleSheet.absoluteFill} /> : <VideoThumb uri={item.url} />}
            <Text style={[s.number, largeText && { width: 24 * fontScale, height: 24 * fontScale, borderRadius: 12 * fontScale }]}>{index + 1}</Text>
            {item.local && !item.local.registered && <Text style={s.pending}>送信待ち</Text>}
            {item.kind === 'video' && <Text style={s.duration}>{Math.round(item.durationSec ?? 0)}秒</Text>}
          </Pressable>
          <Text style={s.date}>{item.takenAt ? mediaDay(item.takenAt) : '日時なし'}</Text>
          <Pressable disabled={disabled || !!drag} accessibilityRole="button" accessibilityLabel={`${index + 1}番目を外す`} onPress={() => remove(item.id)} style={[s.remove, largeText && { width: 44 * fontScale, height: 44 * fontScale }]}><Text style={[s.cross, largeText && { width: 24 * fontScale, height: 24 * fontScale, borderRadius: 12 * fontScale }]}>×</Text></Pressable>
          {selected === item.id && <View style={s.moves}>{[-1, 1].map(direction => <Pressable key={direction} accessibilityRole="button" disabled={disabled || index + direction < 0 || index + direction >= items.length} onPress={() => move(index, index + direction)} style={s.move}><Text style={{ fontSize: 12 }}>{direction < 0 ? '前へ' : '後ろへ'}</Text></Pressable>)}</View>}
        </View></DragCell>;
      })}</View>
    </ScrollView></View>
    {drag && <Text accessibilityLiveRegion="polite" style={{ fontSize: 12, textAlign: 'center' }}>{drag.to + 1}番目に置く</Text>}
  </GestureHandlerRootView>;
}
function DragCell({ children, disabled, start, update, finish }: { children: ReactNode; disabled: boolean; start: (y: number) => void; update: (x: number, y: number, absoluteY: number) => void; finish: (commit: boolean) => void }) {
  const handlers = useRef({ start, update, finish }), held = useRef(false);
  useEffect(() => { handlers.current = { start, update, finish }; }, [start, update, finish]);
  // 描画中に検出器を作り直さない。開始しなかった別の写真の失敗で、移動中の指を取り消さない。
  // Gestureは登録時にコールバックを実行しない。以下のref参照は指のイベントの中だけ。
  /* eslint-disable react-hooks/refs */
  const pan = useMemo(() => Gesture.Pan().enabled(!disabled).activateAfterLongPress(350).runOnJS(true)
    .onStart(event => { held.current = true; handlers.current.start(event.absoluteY); })
    .onUpdate(event => handlers.current.update(event.translationX, event.translationY, event.absoluteY))
    .onEnd(() => { if (held.current) { held.current = false; handlers.current.finish(true); } })
    .onFinalize(() => { if (held.current) { held.current = false; handlers.current.finish(false); } }), [disabled]);
  /* eslint-enable react-hooks/refs */
  return <GestureDetector gesture={pan}>{children}</GestureDetector>;
}
const s = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 9, paddingVertical: 8 },
  cell: { borderWidth: 2, borderColor: t.color.line, borderRadius: 12, backgroundColor: '#fff' },
  number: { position: 'absolute', right: 4, top: 4, width: 24, height: 24, borderRadius: 12, textAlign: 'center', fontSize: 12, lineHeight: 24, backgroundColor: t.color.action, color: '#fff' },
  date: { fontSize: 10, lineHeight: 20, textAlign: 'center' },
  pending: { position: 'absolute', bottom: 3, left: 2, fontSize: 10, backgroundColor: '#fff', paddingHorizontal: 3 },
  duration: { position: 'absolute', right: 3, bottom: 3, fontSize: 10, color: '#fff', backgroundColor: '#332d2bcc' },
  remove: { position: 'absolute', left: 0, top: 0, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  cross: { width: 24, height: 24, textAlign: 'center', lineHeight: 24, fontSize: 18, borderRadius: 12, color: '#fff', backgroundColor: '#332d2bcc' },
  moves: { flexDirection: 'row' }, move: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
