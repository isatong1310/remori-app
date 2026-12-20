import test from "node:test";
import assert from "node:assert/strict";
import { loader } from "../../../../scripts/sim-kizuki/runtime.mjs";

const load = loader({ "server-only": {} });
const { createMaterialBook, addMaterial, filledMaterialUses, trustedMaterials } = await load("src/lib/server/cooking/material-book.ts");
const { questionByKey, nextQuestion, conversationQuestions } = await load("src/lib/server/cooking/question-map.ts");
const { collectDialogue, materialTurnGuide } = await load("src/lib/server/cooking/material-dialogue.ts");
const { canProposeInsight, canOfferFinish, canFinishCooking, conversationReadiness, materialTurnPhase, quoteCandidates, quoteCandidateSources, needsKeepRetry, photoTurnGuide, finishWords, finishQuote } = await load("src/lib/server/cooking/turn.ts");
const { PERSONA } = await load("src/lib/server/cooking/persona.ts");
const registration = { title: "架空の風車散歩", who: "友だち・ナギ", where: "架空の岬", when: "2026-05-02" };
const media = ["fictional-photo-1", "fictional-photo-2"];
const initial = () => addMaterial(createMaterialBook("fictional-dialogue", registration), {
  id: "reading:scene", kind: "scene", source: "reading", sure: true,
  text: "赤い風車が回っている", mediaId: media[0], uses: { video: ["scene"], self: [] },
});
const a = (content) => ({ role: "assistant", content });
const u = (content) => ({ role: "user", content });

// APIは呼ばず、AIの返事も本人の言葉も架空の固定見本。履歴回収と次の問いの実処理を通す。
const conversations = [
  { name: "よく話す人", answers: ["風車が回って、二人で足を止めた。散歩の予定にはなかったけど、そのまま風の音を聞いていた。", "岬までの予定を変えて、ぼくが風車の方へ歩いた。", "もう少しあそこにいたかった。", "ナギと黙って風の音を聞いていたことを覚えていたい。"] },
  { name: "短く答える人", answers: ["風車で足が止まった", "遠回りした", "まだいたかった", "風の音を残したい"] },
  { name: "声の誤りが多い人", answers: ["えっと、ふうしゃ、のまえで、あしがとまって", "みさ、岬の予定をかえた、ぼくが", "まだいた、いたかった", "かぜのおと、わすれたくない"] },
];
const replies = [
  ["feeling", "赤い風車が回ってるね。撮りながら声が出たのは、この1枚かな。[[photo:1]][[question:feeling]]"],
  ["happening", "その風車の場面で、予定を変えたあと自分は何をした？[[photo:1]][[question:happening]]"],
  ["way_home", "風車の前を離れるときは、もう少しいたかった？[[photo:1]][[question:way_home]]"],
  ["keep_private", "この1枚を最後に残すなら、何を覚えておきたい？[[photo:1]][[keep]][[question:keep_private]]"],
];
for (const fixture of conversations) test(`C2 実履歴 ${fixture.name}：空き枠→本人の原文→次の空き枠`, () => {
  let book = initial();
  const history = [u("【開始】架空の会話を始める")];
  for (const [index, [key, reply]] of replies.entries()) {
    const before = filledMaterialUses(book);
    const guide = materialTurnGuide(book, { phase: "question", keepDue: index === 3, ...(index === 0 ? { openingKey: key } : {}) });
    // 社長「一つ一つの行動に意味」：実物で全員happeningになった固定順を合格条件にしない。
    // 回収する原文と使い先は保持し、通常の問いは本人の話から選べる候補であることを検査する。
    if (index === 0 || index === 3) assert.ok(guide.includes(`問いの地図 ${key}:`));
    else { assert.match(guide, /直前に本人が話した内容/); assert.doesNotMatch(guide, /次の空いている枠は happening/); }
    const question = questionByKey(key);
    assert.ok((question.videoSlot && !before.video.includes(question.videoSlot)) || (question.axis && !before.self.includes(question.axis)));
    assert.ok(!["who", "where", "when", "title"].includes(question.kind));
    assert.ok((guide.match(/問いの地図 /gu) ?? []).length <= 4, "全地図を毎回渡さない");
    history.push(a(reply), u(fixture.answers[index]));
    book = collectDialogue(book, history, media);
    assert.equal(book.items.at(-1).text, fixture.answers[index]);
    assert.equal(book.items.at(-1).mediaId, media[0]);
  }
  const replay = collectDialogue(book, history, media);
  assert.deepEqual(replay, book, "保存後の履歴を再走査しても重複しない");
  assert.equal(book.items.filter((item) => item.source === "owner").length, 4);
  assert.ok(filledMaterialUses(book).video.includes("ending"));
  assert.deepEqual(book.items.filter((item) => item.source === "registration").map((item) => item.text), Object.values(registration));
  const receive = materialTurnGuide(book, { phase: "receive" });
  assert.ok(receive.includes("この回は受け止めるだけ"));
  assert.ok(!receive.includes("次の空いている枠は") && !receive.includes("[[question:"));
});

test('1102_07：写真選択だけでは予定変更へ進まず、言葉があれば目的の異なる候補を渡す', () => {
  const picked = collectDialogue(initial(), [a('残したい一枚は？[[question:pick]]'), u('[[photo:1]]')], media);
  assert.deepEqual(conversationQuestions(picked).map(q => q.key), ['photo', 'tell_someone']);
  const guide = materialTurnGuide(picked, { phase: 'question' });
  assert.doesNotMatch(guide, /問いの地図 happening:/);
  const told = collectDialogue(picked, [a('残したい一枚は？[[question:pick]]'), u('[[photo:1]]'), a('この写真の直前は？[[photo:1]][[question:photo]]'), u('赤い丸を見つけた')], media);
  assert.ok(conversationQuestions(told).some(q => q.key === 'deepen_detail'));
  assert.ok(conversationQuestions(told).some(q => q.key === 'tell_someone'));
  assert.match(materialTurnGuide(told, { phase: 'question' }), /happeningは本人が予定と違う出来事をすでに話したときだけ/);
  assert.match(materialTurnGuide(told, { phase: 'receive' }), /分かったふりで復唱せず/);
  assert.match(PERSONA, /番号は内部の印だけ/);
  assert.match(PERSONA, /古い聞き間違いを締めで再び持ち出さない/);
});

test('1102_07：訂正前の原文を候補から外し、後の言葉と原履歴は保つ', () => {
  const words = ['展示でみどりの鬼を見つけたんだよね', 'あ、鬼じゃなくて帯だよ。みどりのおび。予定は特に変わってない', 'どこにいても考え事するんだよね', 'おびを見つけること。また探してみたい'];
  const original = [...words];
  assert.equal(quoteCandidateSources(words)[0].superseded, true);
  assert.ok(!quoteCandidates(words).includes(words[0]));
  assert.ok(!quoteCandidates(words).includes('あ、鬼じゃなくて帯だよ。'), '訂正操作そのものも独立した動画の候補へ戻さない');
  assert.ok(quoteCandidates(words).includes(words[2]));
  assert.deepEqual(words, original);
  const later = [...words, '別の展示では鬼を見つけた'];
  assert.equal(quoteCandidateSources(later).at(-1).superseded, false, '訂正後に話した同じ語まで禁止しない');
  assert.equal(quoteCandidateSources(['鬼がいた', '友だちは「鬼じゃなくて帯だよ」と言った'])[0].superseded, false, '他人の言葉を本人の訂正へ変換しない');
  assert.equal(quoteCandidateSources(['赤い丸が好き', '残したいってほどじゃなくて、見つけたのが面白かっただけ'])[0].superseded, false, '一致しない原文を推測で取り消さない');
});

test("写真を選ぶだけの回答もmediaIdを残し、感情や引用文へ変換しない", () => {
  const book = collectDialogue(initial(), [a("残したい1枚は？[[photo:1]][[pick]][[question:pick]]"), u("[[photo:2]]")], media);
  const selection = book.items.at(-1);
  assert.equal(selection.mediaId, media[1]);
  assert.equal(selection.text, "[[photo:2]]");
  assert.equal(selection.kind, "peak");
  assert.deepEqual(selection.uses, { video: ["peak"], self: [] });
  assert.ok(book.askedQuestionIds.includes("pick"));
  const ownPhoto = collectDialogue(initial(), [a("1枚目の直前は？[[photo:1]][[question:photo]]"), u("[[photo:2]]ぼくが走っていた")], media);
  assert.equal(ownPhoto.items.at(-1).mediaId, media[1]);
  const invalid = collectDialogue(initial(), [a("残す1枚は？[[question:pick]]"), u("[[photo:99]]")], media);
  assert.equal(invalid.items.filter((item) => item.source === "owner").length, 0);
});

test("わからない回答は空き枠のまま、反応で添えた原文だけを回収する", () => {
  let book = collectDialogue(initial(), [a("何を覚えておきたい？[[question:keep_private]]"), u("うまく言えない")], media);
  assert.ok(!filledMaterialUses(book).video.includes("ending"));
  assert.ok(materialTurnGuide(book, { keepDue: true }).includes("問いの地図 keep_future:"));
  assert.match(materialTurnGuide(book, { keepDue: true }), /詰まっている人に理由の問いを押し込まず/);
  book = collectDialogue(book, [a([{ type: "tool_use", id: "p", name: "propose_insight", input: {} }]), u([{ type: "tool_result", tool_use_id: "p", content: "【反応】ちょっと違うかも\nぼくが先に風車を見つけた" }])], media);
  assert.equal(book.items.at(-1).text, "ぼくが先に風車を見つけた");
  assert.equal(book.items.at(-1).kind, "words");
  assert.ok(!book.items.some((item) => item.text.includes("【反応】")));
});

test("質問・受止め・仮説・締めを混ぜず7/8/10の上限を守る", () => {
  const historyAt = (count) => Array.from({ length: count }, (_, index) => [a(index === 3 ? "覚えていたいことは？[[keep]][[question:keep_private]]" : "風車の話を聞いているよ"), u(`架空の本人の言葉${index}`)]).flat();
  for (const count of [3, 6]) assert.equal(materialTurnPhase(historyAt(count)).phase, "question", "短い返事に固定回数の相づちを要求しない");
  const longAnswer = [...historyAt(2), a('聞かせて'), u('見つけたものを、一つずつ話した。'.repeat(6))];
  assert.equal(materialTurnPhase(longAnswer).phase, 'question', '文字数や固定回数だけで相づちへの返事を要求しない');
  for (const count of [7, 8]) {
    const options = materialTurnPhase(historyAt(count));
    assert.equal(options.phase, "insight");
    assert.ok(materialTurnGuide(initial(), options).includes("きみって、もしかして…"));
    assert.ok(!materialTurnGuide(initial(), options).includes("次の空いている枠は"));
  }
  const proposed = a([{ type: "tool_use", id: "p", name: "propose_insight", input: {} }]);
  const finished = [...historyAt(9), proposed, u("【反応】合ってる！")];
  assert.equal(materialTurnPhase(finished).phase, "finish");
  assert.ok(!materialTurnGuide(initial(), materialTurnPhase(finished)).includes("[[question:"));
  const correction = materialTurnPhase([...historyAt(7), proposed, u("【反応】違うかな")]);
  assert.deepEqual(correction, { phase: "question", keepDue: false, correctionKey: "deepen_detail" });
  const guide = materialTurnGuide(initial(), correction);
  assert.ok(guide.includes("画面に出たどの言葉が違ったか一問だけ") && guide.includes("[[question:deepen_detail]]"));
});

test("読み直しで無効になった音や、渡されていない前回の言葉を質問にしない", () => {
  const book = addMaterial(initial(), { id: "old-speech", kind: "sound", source: "reading", sure: false, text: "架空の不確かな音", retired: true, uses: { video: ["sound"], self: [] } });
  assert.equal(nextQuestion(book, { groups: ["deepen"], exclude: ["deepen_detail", "deepen_keep", "deepen_now"] }), null);
  assert.equal(nextQuestion(book, { groups: ["connection"] }), null);
  assert.equal(nextQuestion(book, { groups: ["connection"], availableConnections: ["revisit_callback"] }).key, "revisit_callback");
});

test("古い固定台本を現在の地図へ戻し、見返した言葉の使い先を渡す", async () => {
  const planLoad = loader({
    "server-only": {}, "../clients": { supabase: {} },
    "./past": { DONE_STATUSES: [], pickNeighbor: () => null },
    "../kizuki/talk": { claimCarriedQuestion: async () => null },
    "../log": { logError() {} }, "./hypothesis-note": { loadHypothesisNote: async () => null },
    "./revisit": { claimRevisit: async () => null },
    "./material-store": { loadMaterialBook: async () => null },
  });
  const { sessionPlanText } = await planLoad("src/lib/server/cooking/session-plan.ts");
  const text = sessionPlanText({ memory_version: 2, created_at: "2026-05-03", opening: { key: "photo", text: "古い抽象的な問い" }, questions: [{ key: "happening", text: "必ず聞く古い問い" }], keep: { key: "keep_private", text: "古い理由の問い" }, avoid_labels: [], connection: { key: "revisit_callback", hint: "見返した動画を見て、本人が『風の音を思い出した』と言った", timing: "話の途中" } });
  assert.ok(!text.includes("古い抽象的な問い") && !text.includes("必ず聞く古い問い"));
  assert.ok(text.includes("毎回の『この回の素材と問い』が最優先"));
  assert.ok(text.includes("問いの地図 revisit_callback: 動画=なし、自己理解=after"));
  assert.ok(text.includes("風の音を思い出した"));
  assert.ok(PERSONA.includes("毎回質問で終わらない") && PERSONA.includes("推測で補わず"));
  assert.ok(!PERSONA.includes("必ず1回ずつ聞く2つ"));
});

test('道具の定義に、本物のAPIが400で止める語を入れない', async () => {
  const { COOKING_TOOLS } = await load('src/lib/server/cooking/tools.ts');
  const banned = new Set(['maxItems', 'maxLength', 'minLength', 'maximum', 'minimum', 'pattern']);
  const walk = (value) => { if (!value || typeof value !== 'object') return; for (const [key, child] of Object.entries(value)) { assert.ok(!banned.has(key), key); walk(child); } };
  for (const tool of COOKING_TOOLS) walk(tool.input_schema);
});

test('読み取りが「動きが大きい」と見ても、本人の山場の枠は埋めない', () => {
  const book = addMaterial(createMaterialBook('fictional-peak', registration), { id: 'read:peak', kind: 'scene', source: 'reading', sure: true, text: '走っている', mediaId: media[0], uses: { video: ['scene', 'peak'], self: [] } });
  assert.ok(!filledMaterialUses(book).video.includes('peak'));
});

test('最初の問いは台本の入り口から聞く', () => {
  const guide = materialTurnGuide(initial(), { phase: 'question', openingKey: 'pick' });
  assert.match(guide, /問いの地図 pick:/u);
  assert.doesNotMatch(guide, /問いの地図 deepen_keep:/u, '最初の写真選びに、まだ答えのない残したい理由を重ねない');
});

test('選んだ場面と言葉を一緒に受け取り、相づちで場面を失わない', () => {
  const history = [a('見せたい一枚は？[[pick]][[question:pick]]'), u('[[photo:2]]バスに乗った。'), a('乗ったんだね。'), u('窓の外を見ていた。')];
  const book = collectDialogue(initial(), history, media);
  assert.deepEqual(book.items.filter(item => item.source === 'owner').map(item => [item.text, item.mediaId]), [
    ['バスに乗った。', media[1]], ['窓の外を見ていた。', media[1]],
  ]);
  assert.deepEqual(collectDialogue(book, history, media), book, '再送で重複しない');
  const picking = collectDialogue(book, [...history, a('別の一枚は？[[pick]][[question:pick]]'), u('まだ選べない')], media);
  assert.equal(picking.items.at(-1).mediaId, undefined, '選び直す途中の言葉を古い写真へ付けない');
});

test('訂正前の原文を素材帳に残しながら、会話と動画の根拠から外す', () => {
  const history = [a('何を見つけた？[[photo:1]][[question:photo]]'), u('展示でみどりの鬼を見つけたんだよね'), a('見つけたんだね。'), u('あ、鬼じゃなくて帯だよ。みどりのおび。')];
  const book = collectDialogue(initial(), history, media);
  const old = book.items.find(item => item.text === history[1].content);
  assert.equal(old.retired, true);
  assert.equal(trustedMaterials(book).some(item => item.id === old.id), false);
  assert.equal(book.items.at(-1).text, history[3].content);
  assert.deepEqual(collectDialogue(book, history, media), book);
});

test('一度の短い返事は終了意思にせず、本人の材料にも水増ししない', () => {
  const history = [u('【開始】'), a('一枚は？[[pick]][[question:pick]]'), u('[[photo:1]]赤い丸が好き。'), a('何を覚えておきたい？[[photo:1]][[keep]][[question:keep_private]]')];
  for (const answer of ['うん。', 'うまく言えない。', '理由は分からない。', 'それだけ。', '話したくない。', 'うーん、特にないかな', '特にない。', '別にないかな。']) {
    assert.deepEqual(materialTurnPhase([...history, u(answer)]), { phase: 'question', keepDue: false });
    const book = collectDialogue(initial(), [...history, u(answer)], media);
    assert.equal(book.items.some(item => item.source === 'owner' && item.text === answer), false, '答えられないことを動画用の言葉にしない');
    assert.equal(finishWords({ keep_quote: answer }, '', [answer], [answer]).keep_quote, '');
    assert.equal(finishQuote(answer, [answer]), '');
  }
  const ending = a([{ type: 'tool_use', name: 'finish_cooking', input: {} }]);
  assert.equal(needsKeepRetry([u('【開始】'), a('何をした？'), u('今日はここまでにしたい。')], ending), false, '明示した終了意思に理由を再要求しない');
  assert.equal(materialTurnPhase([...history, u('自分で気づいた赤い丸を覚えていたい。')]).phase, 'question');
  assert.equal(materialTurnPhase([...history, u('[[photo:2]]')]).phase, 'question', '写真選択だけを理由への返事と見なさない');
});

test('自己理解を省く例外は、段階と検討した異なる原文を確かめる', () => {
  const history = [u('【開始】'), ...Array.from({ length: 6 }, (_, index) => [a(index === 3 ? '残したいことは？[[keep]]' : '聞かせて'), u(`架空の言葉${index}`)]).flat()];
  const book = addMaterial(addMaterial(initial(), { id: 'owner:1', kind: 'scene', text: '時計が赤かった。', source: 'owner', sure: true, mediaId: media[0], uses: { video: ['scene'], self: [] } }),
    { id: 'owner:2', kind: 'keep', text: '窓は丸かった。', source: 'owner', sure: true, mediaId: media[0], uses: { video: ['ending'], self: [] } });
  const reason = { explanation: '二つとも見えた形の記録で、本人が選んだ行動や気になった理由までは話されていない。', evidence: ['時計が赤かった。', '窓は丸かった。'] };
  assert.equal(canOfferFinish(history, book), true);
  assert.equal(canFinishCooking(history, book, {}), false, '仮説を確認する前の無言の省略は禁止');
  assert.equal(canFinishCooking(history, book, { insight_skip_reason: reason }), true, 'つながりを創作するより、検討した原文と不足を残す');
  for (const evidence of [['うーん、特にないかな', '窓は丸かった。'], ['時計が赤かった。', '時計が赤かった。'], ['時計が赤かった。', '母と歩いて楽しかった。']]) {
    assert.equal(canFinishCooking(history, book, { insight_skip_reason: { ...reason, evidence } }), false);
  }
  assert.equal(canFinishCooking(history.slice(0, -2), book, { insight_skip_reason: reason }), false, '6回目では不足の理由を付けても早く終了しない');
  const missing = initial();
  assert.equal(canFinishCooking([...history, a('一つだけ聞かせて'), u('特にない。')], missing, {}), true, '8回目でも原文がないときは仮説を作らない');
});

test('普段の言い方で終えられる一方、問いの限定・引用・終了の否定は勝手に閉じない', () => {
  const history = [u('【開始】'), a('何をしていた？[[photo:1]][[question:photo]]')];
  const ending = a([{ type: 'tool_use', name: 'finish_cooking', input: {} }]);
  for (const text of ['今日はここまでにしたい。', 'もう今日はこれで終わりにしたい。', '今日はこのへんで終わりにしよう。', '今日はもう大丈夫、ここまでにしたい。', 'ごめん、もう時間ないから終わろう。', 'もう話したくない。', '言葉はいいから、写真だけ動画にして。',
    'もう終わりでいいよ', 'ここまでで大丈夫です。', '終わりにして', 'もう終わりにしてください。', '今日はおしまいにしたい', '会話はここまでにしたいです。', '今日は疲れてるから、もう終わりでいいよ']) {
    assert.equal(materialTurnPhase([...history, u(text)]).phase, 'finish', text);
    assert.equal(needsKeepRetry([...history, u(text)], ending), false, text);
    assert.equal(collectDialogue(initial(), [...history, u(text)], media).items.some(item => item.text === text), false, '終了の操作を本人の素材に加えない');
    assert.equal(finishQuote(text, [text]), '', '終了の言葉を動画の一言にしない');
  }
  for (const text of ['それだけ。', '座ってた。それだけ。', 'その人の話はしたくない。', 'この写真の話はもう話したくない。', 'もう終わりたいわけじゃない。', '今日はもう大丈夫。', '「ここまでにしたい」って友だちが言った。', '卒業式は笑顔で終わりたい。', '夏休みの宿題を終わりにしたい。', '母が撮るのは写真だけでいい。',
    'まだ終わりにしたくない。', '旅行はここで終わりにした。', '動画はここで終わりだった。', '写真だけでいい', '写真だけでいいです。', '動画だけでいい']) {
    assert.equal(materialTurnPhase([...history, u(text)]).phase, 'question', text);
  }
  const actualWords = '卒業式は笑顔で終わりたい。';
  assert.ok(collectDialogue(initial(), [...history, u(actualWords)], media).items.some(item => item.text === actualWords), '出来事の希望の原文は、会話終了と誤判定して素材から落とさない');
});

test('8回目に残す理由を言えなくても、先の場面の原文から自己理解を確かめる', () => {
  const beforeLast = [u('【開始】'), a('どの場面？[[photo:1]][[question:photo]]'), u('赤い風車を見つけた。'),
    a('それから？[[photo:1]][[question:tell_someone]]'), u('一本奥の道に入った。'),
    a('そのときは？[[photo:1]][[question:photo]]'), u('急いでなかった。'),
    a('だれが撮ったの？[[photo:1]][[question:photo]]'), u('ナギが写真を撮った。'),
    a('近くで見たときは？[[photo:1]][[question:deepen_detail]]'), u('羽がゆっくり回っていた。'),
    a('何を覚えておきたい？[[photo:1]][[keep]][[question:keep_private]]'), u('特にないかな。'),
    a('この場面で、ほかに気になることは？')];
  const reason = { explanation: '見たものと歩いた道は分かるが、そこから本人の選び方の共通点までは言えない。', evidence: ['赤い風車を見つけた。', '一本奥の道に入った。'] };
  for (const answer of ['わからない', '特にない', '[[photo:2]]']) {
    const history = [...beforeLast, u(answer)];
    const book = collectDialogue(initial(), history, media);
    assert.equal(conversationReadiness(book).keepWords, false);
    assert.equal(materialTurnPhase(history, book).phase, 'insight', answer);
    assert.equal(canProposeInsight(history, book), true);
    assert.equal(canFinishCooking(history, book, {}), false, '一問への非回答や写真の選び直しで、無言の省略をしない');
    assert.equal(canFinishCooking(history, book, { insight_skip_reason: reason }), true, '意味のつながりがなければ創作せず、実際の原文を検討して省ける');
    if (answer.includes('photo:2')) assert.equal(book.items.some(item => item.mediaId === media[1] && item.text === reason.evidence[0]), false, '古い出来事を新しく選んだ写真へ移さない');
  }
});

test('問いの印以外で自発的に話した理由は、原文を残して聞き直しを省ける', () => {
  const history = [u('【開始】'), a('何をしていた？[[photo:1]][[question:photo]]'), u('二人で川を見ていた。その静かさを忘れたくないから、この写真を残したい。'),
    a('その静かさを残したいんだね。[[keep-skip:理由は本人の原文で回答済み]]'), u('しばらく二人とも黙ってた。')];
  const book = collectDialogue(initial(), history, media);
  assert.equal(book.items.some(item => item.kind === 'scene' && item.text.includes('その静かさを忘れたくない')), true, '質問の種類を後から理由へ書き換えず原文を保つ');
  const next = [...history, a('聞かせてくれてありがとう。'), u('うん')];
  assert.equal(materialTurnPhase(next, book).keepDue, false);
  assert.equal(needsKeepRetry(history, a([{ type: 'tool_use', name: 'finish_cooking', input: {} }]), book), false, '回答済みで終了するために有料の理由再生成をしない');
  assert.equal(finishWords({ keep_quote: 'その静かさを忘れたくないから、この写真を残したい。' }, '', [history[2].content], []).keep_quote, 'その静かさを忘れたくないから、この写真を残したい。');
});

test('理由が5回目に揃っても提案は7回目から。同じ場面の不足だけを聞く', () => {
  const history = [u('【開始】'), a('残したい一枚は？[[pick]][[question:pick]]'), u('[[photo:1]]'),
    a('何をしていた？[[photo:1]][[question:photo]]'), u('ぼくが赤い丸を見つけた。'),
    a('どの瞬間？[[photo:1]][[question:tell_someone]]'), u('窓の光が丸に当たったところ。'),
    a('何を残したい？[[photo:1]][[keep]][[question:keep_private]]'), u('自分で見つけたことを覚えていたい。')];
  const book = collectDialogue(initial(), history, media);
  assert.equal(conversationReadiness(book).keepWords, true);
  assert.equal(materialTurnPhase(history, book).phase, 'question');
  assert.equal(materialTurnPhase(history, book).keepDue, false, '理由はすでにあり、もう一度聞かない');
  assert.equal(canProposeInsight(history, book), false);
  assert.equal(conversationQuestions(book)[0].key, 'deepen_keep', '理由と具体的な一瞬のつながりが曖昧な場合に使える地図');
  const sixth = [...history, a('そのときだけだった？[[photo:1]][[question:surprise_self]]'), u('普段も小さな違いを探す。')];
  assert.equal(canProposeInsight(sixth, collectDialogue(book, sixth, media)), false);
  const seventh = [...sixth, a('どうやって見つけた？[[photo:1]][[question:deepen_detail]]'), u('足を止めて、見直した。')];
  const ready = collectDialogue(book, seventh, media);
  assert.equal(materialTurnPhase(seventh, ready).phase, 'insight');
  assert.equal(canProposeInsight(seventh, ready), true);
  const changedScene = [...sixth, a('ほかにも残したい場面があれば選べるよ。'), u('[[photo:2]]')];
  const changedBook = collectDialogue(book, changedScene, media);
  assert.equal(materialTurnPhase(changedScene, changedBook).focusKey, 'photo', '7回目の選び直しには、前の写真で同じ問いを使っていても新場面の出来事を聞く');
  assert.equal(canProposeInsight(changedScene, changedBook), false);
});

test('読み取り・写真選択・同じ一言を複製しても仮説の二つの原文にしない', () => {
  const history = Array.from({ length: 7 }, () => u('うん'));
  const selected = collectDialogue(initial(), [a('一枚は？[[question:pick]]'), u('[[photo:1]]')], media);
  assert.equal(conversationReadiness(selected).sceneWords, false);
  assert.equal(canProposeInsight(history, selected), false);
  assert.equal(materialTurnPhase(history, selected).focusKey, 'photo');
  assert.equal(materialTurnPhase([...history, u('分からない')], selected).phase, 'finish');
  assert.equal(needsKeepRetry([...history, u('分からない')], a([{ type: 'tool_use', name: 'finish_cooking', input: {} }]), selected), false, '8回目の材料不足から、理由の再生成で会話を延ばさない');
  let one = selected;
  for (const id of ['first', 'copy']) one = addMaterial(one, { id, kind: 'keep', source: 'owner', sure: true, text: '風の音を覚えていたい。', mediaId: media[0], uses: { video: ['ending'], self: ['valued'] } });
  assert.equal(conversationReadiness(one).evidenceCount, 1);
  assert.equal(canProposeInsight(history, one), false);
  one = addMaterial(one, { id: 'withdrawn', kind: 'scene', source: 'owner', sure: true, retired: true, text: '海で走った。', mediaId: media[0], uses: { video: ['scene'], self: [] } });
  assert.equal(conversationReadiness(one).evidenceCount, 1, '訂正済みの原文を二つ目として復活させない');
  let brief = addMaterial(selected, { id: 'scene', kind: 'scene', source: 'owner', sure: true, text: '海を見た。分からない。', mediaId: media[0], uses: { video: ['scene'], self: [] } });
  brief = addMaterial(brief, { id: 'keep', kind: 'keep', source: 'owner', sure: true, text: 'うん。わからない。', mediaId: media[0], uses: { video: ['ending'], self: ['valued'] } });
  assert.equal(conversationReadiness(brief).keepWords, false, '相づちと分からないを複数文にしても残す理由にしない');
  assert.equal(conversationReadiness(brief).evidenceCount, 1, '実質のある一文に添えた分からないを二つ目に数えない');
  assert.equal(canProposeInsight(history, brief), false);
});

test('別の聞き方ですでに出た残す言葉を、keep印がなくても聞き直さない', () => {
  const history = [u('【開始】'), a('一枚は？[[question:pick]]'), u('[[photo:1]]風の音を聞いていた。'),
    a('またしたいことは？[[photo:1]][[question:keep_feeling]]'), u('またここで風の音を聞きたい。'),
    a('聞かせてくれてありがとう。'), u('うん')];
  const book = collectDialogue(initial(), history, media);
  assert.equal(materialTurnPhase(history, book).keepDue, false);
  assert.equal(conversationReadiness(book).keepWords, true);
  assert.equal(needsKeepRetry(history, a([{ type: 'tool_use', name: 'finish_cooking', input: {} }]), book), false, '素材帳に残す言葉があれば、keep印の不足で問いを再生成しない');
});

test('仮説の言い直しは一度だけ。訂正文があれば同じ内容を聞き直さない', () => {
  const history = Array.from({ length: 7 }, () => u('場面の話'));
  const proposal = id => a([{ type: 'tool_use', id, name: 'propose_insight', input: {} }]);
  const corrected = [...history, proposal('first'), u('【反応】ちょっと違うかも\n友だちに見せたかった。')];
  assert.equal(materialTurnPhase(corrected).phase, 'insight');
  assert.equal(materialTurnPhase([...corrected, proposal('second'), u('【反応】違うかな')]).phase, 'finish');
  assert.equal(materialTurnPhase([...history, proposal('first'), u('【反応】違うかな')]).correctionKey, 'deepen_detail');
  for (const text of ['【反応】違うかな\nもう話したくない。', '【反応】ちょっと違うかも\n今日はここまでにしたい。']) {
    const ended = [...history, proposal('first'), u([{ type: 'tool_result', tool_use_id: 'first', content: text }])];
    assert.equal(materialTurnPhase(ended).phase, 'finish', '訂正の添え言葉で終わりたいと伝えたら再提案しない');
    assert.equal(needsKeepRetry(ended, a([{ type: 'tool_use', name: 'finish_cooking', input: {} }])), false, '訂正を求めず、理由の問いにも戻さない');
  }
});

test('理由を聞くために写真を自動で切り替えず、選んだ動画の一瞬を集める', () => {
  const history = [a('[[photo:2]]何をした？'), u('バスに乗った。'), a('そのあと？'), u('窓の外を見た。'), a('続けて聞かせて'), u('赤い橋を見つけた。')];
  const guide = photoTurnGuide(history, 3);
  assert.match(guide, /\[\[photo:2\]\]/);
  assert.doesNotMatch(guide, /\[\[photo:1\]\]|\[\[photo:3\]\]/);
  const book = collectDialogue(initial(), history, media);
  book.reading = { version: 1, clips: { [media[1]]: { sure: true } } };
  assert.equal(conversationQuestions(book)[0].key, 'clip_moment');
  const collected = collectDialogue(book, [...history, a('もう一度見たいのはどの一瞬？[[photo:2]][[question:clip_moment]]'), u('橋が窓いっぱいになったところ。')], media);
  assert.equal(collected.items.at(-1).kind, 'scene');
  assert.equal(collected.items.at(-1).mediaId, media[1]);
  assert.equal(collected.items.at(-1).text, '橋が窓いっぱいになったところ。');
});

test('動画の冒頭に出す日付と相手を、本人が読む形にする', async () => {
  const mocked = loader({ 'server-only': {}, 'src/lib/server/storage.ts': { mediaStorage: {} } });
  const { registeredWhen, registeredWho } = await mocked('src/lib/server/cooking/material-store.ts');
  assert.equal(registeredWhen('2026-08-26', '2026-08-30'), '2026年8月26日〜30日');
  assert.equal(registeredWhen('2026-08-30', '2026-09-02'), '2026年8月30日〜9月2日');
  assert.equal(registeredWhen('2026-12-30', '2027-01-02'), '2026年12月30日〜2027年1月2日');
  assert.equal(registeredWhen('2026-08-26', '2026-08-26'), '2026年8月26日');
  assert.equal(registeredWho('family'), '家族と'); assert.equal(registeredWho('solo'), 'ひとりで'); assert.equal(registeredWho('friends', 'ナギ'), '友だちと・ナギ');
});
