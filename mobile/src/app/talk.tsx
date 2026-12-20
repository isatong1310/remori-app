import { useCallback } from 'react';
import { Redirect, router } from 'expo-router';
import { LoadingScreen } from '../components/loading';
import { TalkFlow } from '../features/talk-flow';
import { useAuth } from '../lib/auth';
import { useAppApi } from '../lib/use-api';

export default function TalkRoute() {
  const { session, ready } = useAuth();
  if (!ready) return <LoadingScreen shape="conversation" book={false}/>;
  if (!session) return <Redirect href="/"/>;
  return <TalkRuntime key={session.user.id} userId={session.user.id}/>;
}
function TalkRuntime({ userId }: { userId: string }) {
  const api = useAppApi();
  const home = useCallback(() => router.replace('/'), []);
  return <TalkFlow userId={userId} api={api} home={home}/>;
}
