import { Home } from './home';
import { RemoriLocked, TabShell } from './main-tabs';
import { homeFixture } from './home-review';

// 開発中の見本だけ。実データ・API・開錠には接続しない。
export function BookSummaryReview({ mode }: { mode: string }) {
  const data = structuredClone(homeFixture);
  data.books = [{ id: 'first', volume: 1, pages: Array.from({ length: 6 }, (_, i) => ({ ...data.books[0].pages[0], id: `preview-${i}`, position: i + 1 })) }];
  data.bookCount = 1;
  data.bookSummary = { volume: 1, text: mode === 'pending' ? null : '海辺で夕日を待った日も、山で朝日を見た日もあったね。予定を変えて寄り道した姿を、きみは「合ってる」と確かめてくれた。川の音を聞きながら過ごした時間も、この本に結ばれているよ。' };
  if (mode === 'long') data.bookSummary.text = data.bookSummary.text!.repeat(7);
  // 現行mainには追加フィールドがないため、従来のカードへ戻る見本。
  if (mode === 'main') {
    data.bookSummary = null;
    data.kizuki = { talk: { state: 'none' }, questions: [], changes: [], changeItems: [], baseline: null, thread: [], insights: [], insight: { id: '00000000-0000-4000-8000-000000000001', aboutId: 'preview-trip5', createdAt: '2026-10-02T00:00:00Z', metaphor: '予定のない寄り道も、楽しめるようになったのかも。', meaning: '海辺で足を止めた時間が、心に残っているんだね。', change: '', trips: ['海辺の旅6'], question: '次はどんな時間を大切にしたい？', carried: null, reaction: null } };
  }
  if (mode === 'locked') return <TabShell tab="remori" select={() => {}}><RemoriLocked hasRemori status={{ hasRemori: true, selfName: 'はる', remoriName: null, bookCount: 1, books: data.books }} scan={() => {}} /></TabShell>;
  return <Home data={data} retry={() => {}} lock={() => {}} preview />;
}
