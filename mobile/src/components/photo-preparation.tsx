import { Image } from 'expo-image';
import { View } from 'react-native';
import { RemoriActor } from './remori-actor';
import { Text } from './talk-ui';
import type { Media } from '../lib/page';
import { theme as t } from '../theme';

export function PhotoPreparation({ name, media, progress }: { name: string; media: Media[]; progress?: { completed: number; total: number; current: number | null } }) {
  const photos = media.filter(item => item.kind === 'photo');
  const current = progress?.current ?? null;
  const photo = photos[(current ?? 1) - 1];
  return <View testID="photo-preparation" style={{ gap: 16 }}>
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
      <RemoriActor pose="think" gesture="think" width={100} height={100} priority={10} decorative trigger={current} />
      {photo && <Image testID="prep-photo" source={{ uri: photo.url }} contentFit="cover" accessibilityLabel={current ? `${current}枚目の写真` : '選んだ写真'} style={{ width: 112, height: 112, borderRadius: 12 }} />}
    </View>
    <Text style={{ fontSize: 12, lineHeight: 20, color: t.color.muted }}>{name}</Text>
    <Text style={{ fontSize: 18, lineHeight: 30 }}>{photos.length ? '写真を見て、話す手がかりを探しているよ。' : '動画の日時を確かめて、話す準備をしているよ。'}</Text>
    {photos.length > 0 && <Text accessibilityLiveRegion="polite" style={{ fontSize: 16, lineHeight: 26 }}>{current ? `写真 ${current} / ${progress!.total}枚　ここまで${progress!.completed}枚を確かめたよ` : `${photos.length}枚の写真を確かめているよ`}</Text>}
    <Text style={{ fontSize: 13, lineHeight: 22, color: t.color.muted }}>{progress && progress.total > 0 && progress.completed === progress.total ? '写真の手がかりがそろったよ。話す準備をしているよ。' : photos.length ? 'この写真を手がかりに、思い出のことを一緒に話そう。' : 'この思い出のことを、一緒に話そう。'}</Text>
  </View>;
}
