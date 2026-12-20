import { useLocalSearchParams } from 'expo-router';
import { AppEntry } from '../features/app-entry';
import { classifyTagUrl } from '../lib/tag-url';

export default function Index() {
  const { tag, scan, invalid, tab } = useLocalSearchParams<{ tag?: string; scan?: string; invalid?: string; tab?: string }>();
  const target = typeof tag === 'string' ? classifyTagUrl(tag) : null;
  return <AppEntry key={`${tag ?? 'home'}:${scan ?? ''}:${tab ?? ''}`} initialTab={tab === 'books' ? 'books' : 'home'} initialTarget={target ?? undefined} invalid={invalid === '1' || (!!tag && !target)} />;
}
