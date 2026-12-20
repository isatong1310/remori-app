import assert from 'node:assert/strict';
import test from 'node:test';
import { answeredOnLatestBoundTrip, bookWindows, chooseGreeting, HomeVisits, reachedMilestones, touchFact } from '../src/lib/home-alive';
import { homeSummary, parseHome, type HomeData } from '../src/lib/home';

const data = (count: number): HomeData => ({ bookCount: 1, remoriName: null, selfName: 'あおい', reflection: null, books: [{ id: 'a', volume: 1, pages: Array.from({ length: count }, (_, i) => ({ id: String(i), position: i + 1, status: 'served', title: null, photo: null, placeName: null, startDate: null, endDate: null, lat: null, lng: null })) }] });
const storage = () => { const values = new Map<string, string>(); return { values, getItem: async (key: string) => values.get(key) ?? null, setItem: async (key: string, value: string) => { values.set(key, value); }, removeItem: async (key: string) => { values.delete(key); } }; };
test('事実から選び、朝・夜・日数・名前の頻度を守る', () => {
  const d = data(3), now = new Date(2026, 9, 22, 8);
  assert.equal(chooseGreeting(d, '', 0, 0, now).heading, 'おはよう。');
  assert.equal(chooseGreeting(d, '', 0, 0, new Date(2026, 9, 22, 21)).heading, 'おつかれさま。');
  const choices = Array.from({ length: 12 }, (_, i) => chooseGreeting(d, '', i, new Date(2026, 9, 20).getTime(), now));
  assert.equal(choices.filter(g => g.heading.includes('あおい')).length, 4);
  assert.ok(choices.some(g => g.detail === '前に開いてから、2日ぶりだね。'));
  assert.ok(choices.some(g => g.detail === 'あと3ページで、1冊になるよ。'));
  assert.ok(choices.every(g => !/たとえ話|問いに答え/.test(g.detail)));
  d.books[0].pages.forEach((page, i) => { page.memoryId = `memory-${i}`; page.boundAt = `2026-10-${20 + i}T00:00:00Z`; });
  d.kizuki = { talk: { state: 'ready' }, questions: [{ question: '問い', state: 'answered', answeredMemoryId: 'memory-2', answeredAt: '2026-10-22T00:00:00Z' }], changes: [] };
  const facts = Array.from({ length: 12 }, (_, i) => chooseGreeting(d, '', i, 0, now).detail);
  assert.ok(facts.includes('たとえ話、ひとつ聞いてくれる？'));
  assert.ok(facts.includes('この前の思い出で、持っていった問いに答えてくれたね。'));
  d.kizuki.questions.unshift({question:'新しい問い',state:'waiting'});
  assert.ok(Array.from({length:12},(_,i)=>chooseGreeting(d,'',i,0,now).detail).some(text=>text.includes('問いに答えて')));
});
test('再起動・同時呼出しでも前回と異なり、別アカウントには履歴を混ぜない', async () => {
  const store = storage(), d = data(0), now = new Date(2026, 9, 22, 13);
  let previous = '';
  for (let i = 0; i < 15; i++) { const visit = await new HomeVisits(store).open('a', d, now); assert.notEqual(visit!.greeting.key, previous); previous = visit!.greeting.key; }
  const visits = new HomeVisits(store);
  const [a, b] = await Promise.all([visits.open('a', d, now), visits.open('a', d, now)]);
  assert.notEqual(a!.greeting.key, b!.greeting.key);
  assert.equal((await visits.open('b', d, now))!.greeting.heading, 'おかえり。');
  assert.ok([...store.values.values()].every(value => !value.includes('あおい')));
});
test('本の窓はページ位置で埋まり、結ぶ前・別冊の合計6つは本の完成にしない', () => {
  const d = data(6); d.books[0].pages[1].status = 'simmering';
  assert.equal(bookWindows(d.books[0]).length, 6); assert.equal(bookWindows(d.books[0])[1], null);
  assert.equal(reachedMilestones(d).some(m => m.kind === 'book'), false);
  d.books = [data(3).books[0], { ...data(3).books[0], id: 'b' }];
  assert.equal(reachedMilestones(d).some(m => m.kind === 'book'), false);
});
test('1・3・6の節目は一度ずつ。再訪・減少・再増加では繰り返さない', async () => {
  const store = storage();
  for (const [count, expected] of [[0, null], [1, 'first'], [1, null], [3, 'third'], [6, 'book'], [6, null], [0, null], [6, null]] as const) {
    const visit = await new HomeVisits(store).open('a', data(count));
    assert.equal(visit!.milestone?.kind ?? null, expected);
  }
  const d = data(6); d.books[0].id = 'b';
  assert.equal((await new HomeVisits(store).open('a', d))!.milestone?.key, 'book:b');
});

test('準備中の旅が混ざっても、節目とあいさつは登録済みの総数を伝え、同じ文を重ねない', async () => {
  for (const served of [1, 2, 3]) {
    for (const status of ['collecting', 'cooking', 'simmering']) {
      const d = data(served + 2);
      d.books[0].pages[served].status = status;
      d.books[0].pages[served + 1].status = null;
      const total = served + 1;
      const expected = `きみの思い出は、${total}つになったよ。`;
      assert.equal(homeSummary(d).greeting, expected);
      assert.ok(reachedMilestones(d).every(m => m.text === expected));
      const store = storage();
      const visit = await new HomeVisits(store).open('a', d, new Date(2026, 9, 30, 12));
      assert.equal(visit!.milestone?.kind, served < 3 ? 'first' : 'third');
      assert.equal(visit!.milestone?.text, expected);
      assert.notEqual(visit!.greeting.detail, expected);
      assert.equal(touchFact(d, 0), `きみの思い出を、${total}つ覚えてるよ`);
      assert.equal((await new HomeVisits(store).open('a', d))!.milestone, null);
    }
  }
});

test('登録済み総数が増えても、結ぶ前には1・3件の節目を消費しない', async () => {
  const d = data(4), store = storage();
  d.books[0].pages.forEach(page => { page.status = 'collecting'; });
  const open = () => new HomeVisits(store).open('a', d, new Date(2026, 9, 30, 12));
  assert.equal((await open())!.milestone, null);
  d.books[0].pages[0].status = 'served';
  assert.equal((await open())!.milestone?.kind, 'first');
  d.books[0].pages[1].status = 'served';
  assert.equal((await open())!.milestone, null);
  d.books[0].pages[2].status = 'served';
  const third = (await open())!;
  assert.equal(third.milestone?.kind, 'third');
  assert.equal(third.milestone?.text, 'きみの思い出は、4つになったよ。');
  assert.notEqual(third.greeting.detail, third.milestone?.text);
});
test('閉じた画面では履歴を消費せず、保存失敗・破損でもホームを開ける', async () => {
  const store = storage(), controller = new AbortController(); controller.abort();
  assert.equal(await new HomeVisits(store).open('a', data(1), new Date(), controller.signal), null);
  assert.equal(store.values.size, 0);
  store.values.set('remori.home-visit.a', '{broken');
  assert.equal((await new HomeVisits(store).open('a', data(1)))!.milestone?.kind, 'first');
  const visits = new HomeVisits({ ...store, getItem: async () => { throw Error(); }, setItem: async () => { throw Error(); } });
  assert.equal((await visits.open('b', data(3)))!.milestone?.kind, 'third');
  assert.equal((await visits.open('b', data(3)))!.milestone, null);
});
test('タッチのひとことは旅の数か配信された次の日付', () => {
  const d = data(3); assert.equal(touchFact(d, 0), 'きみの思い出を、3つ覚えてるよ');
  d.kizuki = { talk: { state: 'waiting', availableAt: '2026-10-29T15:00:00Z' }, questions: [], changes: [] };
  assert.equal(touchFact(d, 1), '次は10月30日に、たとえ話ができるよ');
});
test('名前なし・本なし・完成済みでも実際の2行を連続させない', async () => {
  for (const count of [0, 1, 3, 6]) {
    const d = data(count); d.selfName = null;
    if (count === 0) { d.books = []; d.bookCount = 0; }
    const visits = new HomeVisits(storage()); let previous = '';
    for (let i = 0; i < 12; i++) {
      const visit = await visits.open('a', d, new Date(2026, 9, 22, 13));
      const actual = `${visit!.greeting.heading}${visit!.greeting.detail}`;
      assert.notEqual(actual, previous); previous = actual;
      if (visit!.milestone && count < 6) assert.notEqual(visit!.greeting.detail, visit!.milestone.text);
    }
  }
});
test('履歴書込み中に離れた画面の節目を、次に残す', async () => {
  const store = storage(), controller = new AbortController();
  let release: () => void = () => {}, writing: () => void = () => {};
  const entered = new Promise<void>(resolve => { writing = resolve; });
  let first = true;
  const visits = new HomeVisits({...store,setItem:async(key,value)=>{
    if (first) { first = false; writing(); await new Promise<void>(resolve => { release = resolve; }); }
    await store.setItem(key,value);
  }});
  const cancelled = visits.open('a',data(1),new Date(),controller.signal);
  await entered; controller.abort(); release();
  assert.equal(await cancelled,null);
  assert.equal((await new HomeVisits(store).open('a',data(1)))!.milestone?.kind,'first');
});

function answeredHome() {
  const d = data(2);
  d.books[0].pages.forEach((page, i) => {
    page.memoryId = `memory-${i}`;
    page.boundAt = `2026-10-${22 - i}T00:00:00Z`;
    page.startDate = `2026-10-${10 + i}`;
  });
  d.kizuki = { talk: { state: 'none' }, changes: [], questions: [
    { question: '最近持った問い', state: 'waiting' },
    { question: '先に答えた問い', state: 'answered', answeredMemoryId: 'memory-1', answeredAt: '2026-10-21T00:00:00Z' },
    { question: '最後に答えた問い', state: 'answered', answeredMemoryId: 'memory-0', answeredAt: '2026-10-22T00:00:00Z' },
  ] };
  return d;
}
const hasAnsweredGreeting = (d: HomeData) => Array.from({ length: 20 }, (_, i) => chooseGreeting(d, '', i, 0, new Date(2026, 9, 22, 13)).detail)
  .includes('この前の思い出で、持っていった問いに答えてくれたね。');

test('回答日時と結んだ日時の最新を照合し、配列順・ページID・旅行日・未完了の旅で代用しない', () => {
  const d = answeredHome();
  d.books.push({ id: 'b', volume: 2, pages: [{ ...d.books[0].pages[1], status: 'cooking', memoryId: 'unfinished', boundAt: '2026-10-23T00:00:00Z' }] });
  d.bookCount = 2;
  const parsed = parseHome(d);
  assert.equal(parsed.books[0].pages[0].memoryId, 'memory-0');
  assert.equal(parsed.kizuki?.questions[2].answeredMemoryId, 'memory-0');
  assert.equal(answeredOnLatestBoundTrip(parsed), true);
  assert.equal(hasAnsweredGreeting(parsed), true);
  d.kizuki!.questions[2].answeredMemoryId = d.books[0].pages[0].id;
  assert.equal(hasAnsweredGreeting(parseHome(d)), false);
});

test('最新の回答が前の旅に属する場合や、別の旅を後から結んだ場合は候補にしない', () => {
  const d = answeredHome();
  d.kizuki!.questions[1].answeredAt = '2026-10-23T00:00:00Z';
  assert.equal(hasAnsweredGreeting(parseHome(d)), false);
  d.kizuki!.questions[1].answeredAt = '2026-10-21T00:00:00Z';
  d.books.push({ id: 'b', volume: 2, pages: [{ ...d.books[0].pages[1], memoryId: 'newly-bound', boundAt: '2026-10-24T00:00:00Z' }] });
  d.bookCount = 2;
  assert.equal(hasAnsweredGreeting(parseHome(d)), false);
});

test('照合情報が未配信・欠落・不正・同時刻で不確定なら、ホームを開けても回答のあいさつは出さない', () => {
  for (const field of ['memoryId', 'boundAt', 'answeredMemoryId', 'answeredAt']) {
    for (const value of [undefined, null, '', 42, 'bad-date']) {
      const d = answeredHome();
      const target = field.startsWith('answered') ? d.kizuki!.questions[1] : d.books[0].pages[1];
      Object.assign(target, { [field]: value });
      if (value === 'bad-date' && field.endsWith('Id')) continue;
      assert.equal(hasAnsweredGreeting(parseHome(d)), false, `${field}=${value}`);
    }
  }
  const old = data(1); old.kizuki = { talk: { state: 'none' }, changes: [], questions: [{ question: '問い', state: 'answered' }] };
  assert.equal(hasAnsweredGreeting(parseHome(old)), false);
  for (const tie of ['answer', 'bound']) {
    const d = answeredHome();
    if (tie === 'answer') d.kizuki!.questions[1].answeredAt = d.kizuki!.questions[2].answeredAt;
    else d.books[0].pages[1].boundAt = d.books[0].pages[0].boundAt;
    assert.equal(hasAnsweredGreeting(parseHome(d)), false);
  }
  const empty = answeredHome(); empty.books = []; empty.bookCount = 0;
  assert.equal(hasAnsweredGreeting(parseHome(empty)), false);
  const unanswered = answeredHome(); unanswered.kizuki!.questions.forEach(q => { q.state = 'asked'; });
  assert.equal(hasAnsweredGreeting(parseHome(unanswered)), false);
});
