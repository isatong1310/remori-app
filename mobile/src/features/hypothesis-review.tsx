import { useState } from 'react';
import { Home } from './home';
import { homeFixture } from './home-review';
import { applyChangeReaction } from '../lib/change-confirmation';
import { RemoriLocked, TabShell } from './main-tabs';

// 開発中だけの見本。本人のデータ・実API・開錠に接続しない。
export function HypothesisReview({ mode }: { mode: string }) {
  const [data, setData] = useState(() => ({ ...structuredClone(homeFixture), kizuki: {
    talk: { state: 'none' as const }, questions: [], changes: [],
    changeItems: [{ key: 'note:preview', text: '海辺でも山道でも、予定のない時間を楽しめるようになってきたのかも', reaction: null }],
  } } as typeof homeFixture));
  if (mode === 'locked') return <TabShell tab="remori" select={() => {}}><RemoriLocked hasRemori status={{ hasRemori: true, selfName: 'はる', remoriName: null, bookCount: data.bookCount, books: data.books }} scan={() => {}}/></TabShell>;
  return <Home data={data} retry={() => {}} lock={() => {}} preview answerChange={async (key, reaction, words) => {
    if (mode === 'failed') throw new Error('いまは、伝えられなかったよ。もう一度試してね。');
    setData(value => applyChangeReaction(value, key, reaction, words)); return true;
  }}/>;
}
