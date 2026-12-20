// 旅の前のきみ（サーバーの src/lib/server/kizuki/thread.ts と同じ答え）。旅を結ぶ前に、4つから選ぶ（AIを呼ばない）
// 10/23 社長「旅に行っていない1回目の時に話すとどうなるのか…1回目の旅しか素材がない時にどういうふうに扱うのか」
export type BeforeKey = 'valued' | 'role' | 'unplanned' | 'after';
export type BeforeAnswers = Record<BeforeKey, string>;
// value はサーバーの記録の整理と同じ言葉。label は旅の前に答えやすい言い方
export const BEFORE_QUESTIONS: { key: BeforeKey; question: string; short: string; options: { value: string; label: string }[] }[] = [
  { key: 'valued', question: 'いちばん大事にしたいのは？', short: '大事にしたい', options: [
    { value: '人', label: '一緒にいる人' }, { value: '景色', label: '景色' }, { value: '食べもの', label: '食べもの' },
    { value: 'ひとりの時間', label: 'ひとりの時間' }, { value: '挑戦', label: '新しい挑戦' }, { value: 'のんびり', label: 'のんびりすること' }] },
  { key: 'role', question: 'きみはどの役が多い？', short: '役まわり', options: [
    { value: '段取り役', label: '段取りをする' }, { value: '任せる側', label: '人に任せる' }, { value: '盛り上げ役', label: '盛り上げる' },
    { value: '見守り役', label: 'みんなを見守る' }, { value: 'ひとりで決めた', label: 'ひとりで決める' }] },
  { key: 'unplanned', question: '予定どおりにいかないとき、きみは？', short: '予定外のとき', options: [
    { value: '楽しんだ', label: '楽しむ' }, { value: '立て直した', label: '立て直す' }, { value: '人に任せた', label: '人に任せる' }, { value: 'がまんした', label: 'がまんする' }] },
  { key: 'after', question: '終わったあとは？', short: '終わったあと', options: [
    { value: '名残おしい', label: '名残おしい' }, { value: 'すっきり', label: 'すっきりする' }, { value: '早く日常に戻りたかった', label: '早く日常に戻りたい' }, { value: '次へ向かいたい', label: '次へ向かいたい' }] },
];
export const beforeLabel = (key: BeforeKey, value: string) => BEFORE_QUESTIONS.find((q) => q.key === key)?.options.find((o) => o.value === value)?.label ?? value;
export const beforeComplete = (answers: Partial<BeforeAnswers>): answers is BeforeAnswers => BEFORE_QUESTIONS.every((q) => q.options.some((o) => o.value === answers[q.key]));
