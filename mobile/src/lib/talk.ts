import { CHAT_FAILED } from './chat';

export const TALK_PHASES = ['invite', 'metaphor', 'bridge', 'both', 'choice', 'done', 'declined'] as const;
export type TalkPhase = typeof TALK_PHASES[number];
export type TalkItem = { kind: 'remori' | 'me'; text: string } | { kind: 'offer'; question: string; sides: [string, string] };
export type TalkSnapshot = { talkId: string; phase: TalkPhase; items: TalkItem[] };
export type ChangeReaction = 'yes' | 'partly' | 'no';
export type ChangeItem = { key: string; text: string; reaction: 'yes' | 'partly' | null; ownWords?: string };
// 「いまのきみ」：旅を結ぶたびに1回だけ作る、たとえ＋つまり＋次の旅で考える問い（10/23 社長「結果だけを分かりやすく」）
export type FeedbackReason = 'scene' | 'meaning' | 'change' | 'wording';
export type Leaning = 'a' | 'b' | 'both' | 'neither' | 'unclear';
export type InsightView = { id: string; aboutId?: string; createdAt: string; metaphor: string; meaning: string; change: string; trips: string[]; question: string; carried: 'keep' | 'skip' | null; reaction: 'yes' | 'partly' | 'no' | null; format?: 'finding' | 'comparison' | 'question' | 'metaphor'; evidence?: { eventId: string; title: string; scene: string }[]; ownWords?: string; reason?: FeedbackReason; sides?: [string,string]; initialLeaning?: Leaning };
export type PastInsightView = { id: string; createdAt: string; metaphor: string; trips: string[]; reaction: ChangeReaction | null; ownWords?: string };
// 本人の否定・言い直しは、最新の表紙でも履歴でも元の見方より優先する。
export function insightPresentation(insight: { reaction: ChangeReaction | null; ownWords?: string; metaphor: string; meaning?: string }) {
  if (insight.reaction === 'no' || insight.reaction === 'partly') {
    const ownWords = insight.ownWords?.trim();
    return {
      heading: ownWords ? 'きみが言い直したこと' : insight.reaction === 'no' ? 'この見方は、取り下げたよ' : '確かめ直したいこと',
      metaphor: '',
      body: ownWords || '元の見方は、そのままきみのこととして残さないよ。',
    };
  }
  return {
    heading: insight.reaction === null ? 'まだ確かめていないこと' : insight.metaphor || 'いっしょに確かめたこと',
    metaphor: insight.reaction === null ? insight.metaphor : '',
    body: insight.meaning || '',
  };
}
// 旅の前のきみ（0回目）と、きみの糸（旅ごとの変わり方）
export type BeforeView = { valued: string; role: string; unplanned: string; after: string; at: string };
export type ThreadTrip = { id: string; title: string; date: string | null; heavy: boolean; label: string | null; valued: string | null; change: string | null; photo?: string | null };
export type KizukiHome = {
  insight?: InsightView | null;
  insightFailed?: boolean; // いちばん新しい旅の「いまのきみ」を作れなかった（作り直しも合わなかった）
  insights?: PastInsightView[];
  baseline?: BeforeView | null;
  thread?: ThreadTrip[];
  connections?: { id: string; from: string; to: string; text: string; confirmed: boolean; corrected?: boolean }[];
  comparisons?: { key: string; question: string; before: {title:string;answer:string}; after: {title:string;answer:string}; state: 'changed' | 'same' | 'unclear'; reaction: ChangeReaction | null }[];
  talk: { state: 'none' | 'ready' | 'active' } | { state: 'waiting'; availableAt: string };
  questions: { question: string; state: 'waiting' | 'asked' | 'answered'; answeredMemoryId?: string | null; answeredAt?: string | null }[];
  changes: string[];
  changeItems?: ChangeItem[];
};
export const QUESTION_STATES = { waiting: '次の思い出で聞くね', asked: '次の振り返りで聞くね', answered: '答えてくれた' };
const invalid = () => new Error(CHAT_FAILED);
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid();
  return value as Record<string, unknown>;
}
function string(value: unknown): string { if (typeof value !== 'string') throw invalid(); return value; }
function list(value: unknown): unknown[] { if (!Array.isArray(value)) throw invalid(); return value; }
export function talkPhase(value: unknown): TalkPhase {
  if (!TALK_PHASES.includes(value as TalkPhase)) throw invalid();
  return value as TalkPhase;
}
export function parseTalk(value: unknown): TalkSnapshot {
  const data = object(value);
  return { talkId: string(data.talkId), phase: talkPhase(data.phase), items: list(data.items).map(value => {
    const item = object(value);
    if (item.kind === 'remori' || item.kind === 'me') return { kind: item.kind, text: string(item.text) };
    if (item.kind !== 'offer') throw invalid();
    const sides = list(item.sides).map(string);
    if (sides.length !== 2) throw invalid();
    return { kind: 'offer', question: string(item.question), sides: sides as [string, string] };
  }) };
}
export function parseTalkDuplicate(value: unknown, talkId: string): TalkSnapshot | null {
  if (!value || typeof value !== 'object' || !('duplicate' in value) || value.duplicate !== true) return null;
  return parseTalk({ ...value, talkId });
}
export function parseTalkStatus(value: unknown): { state: 'active'; talk: TalkSnapshot } | { state: 'none' | 'ready' | 'waiting' } {
  const data = object(value);
  if (data.state === 'active') return { state: 'active', talk: parseTalk(data) };
  if (data.state === 'none' || data.state === 'ready' || data.state === 'waiting') return { state: data.state };
  throw invalid();
}
export function parseTalkEnd(value: unknown): { phase: 'done' | 'declined'; text: string } {
  const data = object(value);
  if (data.phase !== 'done' && data.phase !== 'declined') throw invalid();
  return { phase: data.phase, text: string(data.text) };
}
export function parseKizuki(value: unknown): KizukiHome | null {
  // 配信前のサーバーにはkizukiがない。ほかのホームはそのまま開ける。
  if (value == null) return null;
  const data = object(value), talk = object(data.talk);
  let status: KizukiHome['talk'];
  if (talk.state === 'waiting') {
    const availableAt = string(talk.availableAt);
    if (!Number.isFinite(Date.parse(availableAt))) throw invalid();
    status = { state: 'waiting', availableAt };
  } else if (talk.state === 'none' || talk.state === 'ready' || talk.state === 'active') status = { state: talk.state };
  else throw invalid();
  const keys = new Set<string>();
  const changeItems = data.changeItems === undefined ? undefined : list(data.changeItems).flatMap<ChangeItem>(value => {
    const item = object(value), key = string(item.key), text = string(item.text);
    if (!key || key.length > 200 || keys.has(key)) throw invalid();
    keys.add(key);
    if (item.reaction === 'no') return [];
    if (item.reaction !== null && item.reaction !== 'yes' && item.reaction !== 'partly') throw invalid();
    return [{ key, text, reaction: item.reaction, ...(typeof item.ownWords === 'string' ? { ownWords: item.ownWords } : {}) }];
  });
  return { talk: status, questions: list(data.questions).map(value => {
    const q = object(value);
    if (q.state !== 'waiting' && q.state !== 'asked' && q.state !== 'answered') throw invalid();
    return { question: string(q.question), state: q.state,
      ...(q.answeredMemoryId !== undefined || q.answeredAt !== undefined ? {
        answeredMemoryId: q.state === 'answered' && typeof q.answeredMemoryId === 'string' ? q.answeredMemoryId : null,
        answeredAt: q.state === 'answered' && typeof q.answeredAt === 'string' ? q.answeredAt : null,
      } : {}) };
  }), changes: changeItems ? changeItems.map(item => item.text) : list(data.changes).map(string), ...(changeItems ? { changeItems } : {}),
  ...(data.insight !== undefined ? { insight: parseInsight(data.insight) } : {}),
  ...(data.insightFailed === true ? { insightFailed: true } : {}),
  ...(data.insights !== undefined ? { insights: list(data.insights).map(parsePastInsight) } : {}),
  ...(data.baseline !== undefined ? { baseline: data.baseline === null ? null : parseBefore(data.baseline) } : {}),
  ...(data.thread !== undefined ? { thread: list(data.thread).map(parseThreadTrip) } : {}),
  ...(data.connections !== undefined ? { connections: list(data.connections).map(value => { const c=object(value); return {id:string(c.id),from:string(c.from),to:string(c.to),text:string(c.text),confirmed:c.confirmed===true,...(c.corrected===true?{corrected:true}:{})}; }) } : {}),
  ...(data.comparisons !== undefined ? { comparisons: list(data.comparisons).map(value => { const c=object(value),b=object(c.before),a=object(c.after); if(!['changed','same','unclear'].includes(String(c.state))) throw invalid(); return {key:string(c.key),question:string(c.question),before:{title:string(b.title),answer:string(b.answer)},after:{title:string(a.title),answer:string(a.answer)},state:c.state as 'changed'|'same'|'unclear',reaction:reaction(c.reaction)}; }) } : {}) };
}
const orNull = (value: unknown) => (typeof value === 'string' && value ? value : null);
function parseBefore(value: unknown): BeforeView {
  const b = object(value);
  return { valued: string(b.valued), role: string(b.role), unplanned: string(b.unplanned), after: string(b.after), at: string(b.at) };
}
function parseThreadTrip(value: unknown): ThreadTrip {
  const t = object(value);
  return { id: string(t.id), title: string(t.title), date: orNull(t.date), heavy: t.heavy === true, label: orNull(t.label), valued: orNull(t.valued), change: orNull(t.change), ...(t.photo !== undefined ? { photo: t.heavy === true ? null : orNull(t.photo) } : {}) };
}
const reaction = (value: unknown) => (value === 'yes' || value === 'partly' || value === 'no' ? value : null);
function parseInsight(value: unknown): InsightView | null {
  if (value === null) return null;
  const i = object(value);
  return { id: string(i.id), ...(i.aboutId !== undefined ? { aboutId: string(i.aboutId) } : {}), createdAt: string(i.createdAt), metaphor: string(i.metaphor), meaning: string(i.meaning), change: typeof i.change === 'string' ? i.change : '', trips: list(i.trips).map(string), question: string(i.question),
    carried: i.carried === 'keep' || i.carried === 'skip' ? i.carried : null, reaction: reaction(i.reaction),
    ...(typeof i.format === 'string' && ['finding','comparison','question','metaphor'].includes(i.format) ? {format:i.format as InsightView['format']} : {}),
    ...(Array.isArray(i.evidence) ? {evidence:i.evidence.map(value=>{const e=object(value);return {eventId:string(e.eventId),title:string(e.title),scene:string(e.scene)};})} : {}),
    ...(typeof i.ownWords === 'string' ? {ownWords:i.ownWords} : {}),
    ...(typeof i.reason === 'string' && ['scene','meaning','change','wording'].includes(i.reason) ? {reason:i.reason as FeedbackReason} : {}),
    ...(Array.isArray(i.sides) && i.sides.length === 2 ? {sides:i.sides.map(string) as [string,string]} : {}),
    ...(typeof i.initialLeaning === 'string' && ['a','b','both','neither','unclear'].includes(i.initialLeaning) ? {initialLeaning:i.initialLeaning as Leaning} : {}) };
}
function parsePastInsight(value: unknown): PastInsightView {
  const i = object(value);
  const r = reaction(i.reaction);
  return { id: string(i.id), createdAt: string(i.createdAt), metaphor: string(i.metaphor), trips: list(i.trips).map(string), reaction: r,
    ...(typeof i.ownWords === 'string' ? { ownWords: i.ownWords } : {}) };
}
export function availableDate(value: string) {
  return new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', month: 'long', day: 'numeric' }).format(new Date(value));
}
export function validOwnQuestion(value: string) { const length = [...value.trim()].length; return length >= 4 && length <= 80; }
