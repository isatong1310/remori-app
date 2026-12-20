import { Redirect, useLocalSearchParams } from 'expo-router';
import { AppEntry } from '../../features/app-entry';
import { classifyTagUrl } from '../../lib/tag-url';
export default function Page() {
  const { pageId, visit } = useLocalSearchParams<{ pageId: string; visit?: string }>();
  const target = classifyTagUrl(`https://remori.jp/p/${pageId}`);
  if (!target) return <Redirect href="/?invalid=1" />;
  return <AppEntry key={`${pageId}:${visit??''}`} initialTarget={target} />;
}
