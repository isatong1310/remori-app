import { useState } from 'react';
import { randomUUID } from 'expo-crypto';
import { RegisterTrip } from './register-trip';
import type { CallApi } from '../lib/api';
import { memoryBody } from '../lib/trip';

export function NewTrip({ userId, api, done, cancel }: { userId?: string; api: CallApi; done: (id: string) => void; cancel: () => void }) {
  const [requestId] = useState(randomUUID);
  return <RegisterTrip userId={userId} api={api} pageId="new" pageLabel="アプリに思い出を残す" initial={null} cancel={cancel} done={async () => {}} save={async input => {
    const result = await api<{ tripId: string }>('/api/trips', { method: 'POST', body: { requestId, trip: memoryBody(input) } });
    done(result.tripId);
  }} />;
}
