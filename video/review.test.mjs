import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { SourceTextModule, SyntheticModule } from "node:vm";
import ts from "typescript";
import { z } from "zod";
import { buildVideoProps } from "./plan.mjs";
import * as selection from "./scene-selection.mjs";
import { buildEditPlan, validEditPlan } from "./edit-plan.mjs";
import * as filmTiming from "./film-timing.mjs";

// workerと同じ入力変換を実行する。署名URLの発行だけを差し替える。
const media = Array.from({ length: 11 }, (_, i) => ({ id: `m${i + 1}`, kind: i === 10 ? "video" : "photo", storage_path: i === 10 ? "peak.mp4" : `${i + 1}.jpeg`, duration_sec: i === 10 ? 8 : null }));
const memory = { title: "旅", start_date: "2026-10-10", end_date: "2026-10-11", place_name: "川井" };
const scenes = (ids) => ids.map((n) => ({ media_id: `m${n}`, caption: `${n}` }));
const signed = async (path) => `https://example.invalid/${path}`;

test("worker入力：9場面以上・山場の抜け・重複・存在しない番号を整理して、12以内で山場を最後に残す", async () => {
  const signedPaths = [];
  const props = await buildVideoProps({ memory, media, plan: { scenes: scenes([1, 1, 2, 3, 4, 5, 6, 7, 8, 9, 999]), peak_media_id: "m11" } }, async (path) => { signedPaths.push(path); return signed(path); });
  assert.equal(props.scenes.length, 10);
  assert.equal(props.scenes.at(-1).kind, "video");
  assert.equal(props.scenes.at(-1).peak, true);
  assert.equal(props.scenes.at(-1).src, "https://example.invalid/peak.mp4");
  assert.equal(signedPaths.length, 10, "落とす場面の署名URLを作らない");
  assert.equal(props.dateText, "2026.10.10 – 10.11");
});

test("worker入力：8場面以下でも山場を最後へ、引用の背景を山場の写真へ", async () => {
  const props = await buildVideoProps({ memory, media, plan: { scenes: scenes([2, 1, 3]), peak_media_id: "m2" } }, signed);
  assert.deepEqual(props.scenes.map((s) => s.caption), ["1", "3", "2"]);
  assert.equal(props.closingCover, "https://example.invalid/2.jpeg");
  const old = await buildVideoProps({ memory, media, plan: { scenes: scenes([2, 1]) } }, signed);
  assert.deepEqual(old.scenes.map((s) => s.caption), ["2", "1"]);
  assert.equal(old.closingCover, null);
});

test("worker入力：読めない写真・動画を除き、写真のみの再試行で別の場面を山場だとしない", async () => {
  const plan = { scenes: scenes([1, 2, 11]), peak_media_id: "m11" };
  const props = await buildVideoProps({ memory, media: media.map((m) => m.id === "m2" ? { ...m, storage_path: "2.heic" } : m), plan }, signed, { photosOnly: true });
  assert.equal(props.scenes.length, 1);
  assert.equal(props.scenes[0].peak, false);
  assert.equal(props.closingCover, null);
  await assert.rejects(buildVideoProps({ memory, media, plan: { scenes: scenes([11]), peak_media_id: "m11" } }, signed, { photosOnly: true }), /使える写真・動画がない/);
});

async function load(file, mocks) {
  const source = await readFile(new URL(file, import.meta.url), "utf8");
  const output = ts.transpileModule(source, { fileName: file, compilerOptions: { module: ts.ModuleKind.ESNext, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const loaded = new SourceTextModule(output);
  await loaded.link((name) => {
    assert.ok(name in mocks, name);
    const values = mocks[name];
    return new SyntheticModule(Object.keys(values), function () {
      for (const [key, value] of Object.entries(values)) this.setExport(key, value);
    });
  });
  await loaded.evaluate();
  return loaded.namespace;
}
const theme = await load("./src/theme.ts", { remotion: { continueRender() {}, delayRender() {}, staticFile: (path) => path } });
const schema = await load("./src/schema.ts", { zod: { z }, "./theme": theme, "../scene-selection.mjs": selection, "../edit-plan.mjs": { validEditPlan }, "../film-timing.mjs": filmTiming });

test("どの動画形式も、本人の言葉と原音を切らずに固定のエンディング3秒を足す", () => {
  for (const count of [0, 1, 7]) for (const quote of ["", "この時間を覚えていたい。"] ) {
    const props = { scenes: Array.from({ length: count }, () => ({ kind: 'photo', src: 'fictional.png', caption: '', durationSec: null })), quote, insightSentence: '', keepQuote: quote };
    assert.equal(schema.totalFrames(props), schema.contentFrames(props) + 90);
    for (const version of [1, 2]) {
      const edit = { version, duration: version === 1 ? 30 : 7.5 };
      assert.equal(schema.contentFrames({ ...props, edit }), edit.duration * 30);
      assert.equal(schema.totalFrames({ ...props, edit }), edit.duration * 30 + 90);
    }
  }
  const many = Array.from({ length: 20 }, (_, i) => ({ id: `fictional-${i}`, kind: 'photo' }));
  const words = '目の前にあった小さな違いを見つけられた。'.repeat(4).slice(0, 120), keep = 'この時間を覚えていたい。'.repeat(4);
  const book = { items: [{ id: 'own', source: 'owner', sure: true, kind: 'words', text: words, mediaId: many[0].id }, { id: 'keep', source: 'owner', sure: true, kind: 'keep', text: keep }] };
  const edit = buildEditPlan({ book, media: many, quote: words, keepQuote: keep, preferences: { pace: 'gentle', length: 'full' } });
  assert.ok(validEditPlan(edit));
  assert.ok(schema.totalFrames({ edit }) <= 90 * 30, '新しい構成はエンディングも90秒の予算に含める');
  assert.equal(edit.texts.filter(t => t.kind === 'owner').map(t => t.text).join(''), words);
  assert.equal(edit.texts.filter(t => t.kind === 'keep').map(t => t.text).join(''), keep);
});

test("描画：workerを通らない9場面でも山場を残し、写真・動画の尺と最後の背景フレームをそろえる", () => {
  const normal = { kind: "photo", src: "photo", caption: "", durationSec: null };
  const peak = { kind: "video", src: "video", caption: "", durationSec: 8, peak: true };
  const input = [...Array.from({ length: 9 }, () => ({ ...normal })), peak];
  const chosen = schema.selectedScenes(input);
  assert.equal(chosen.length, 10);
  assert.equal(chosen.at(-1), peak);
  assert.equal(schema.sceneSeconds(normal), 3.2);
  assert.equal(schema.sceneSeconds({ ...normal, peak: true }), 5.2);
  assert.equal(schema.sceneSeconds(peak), 6);
  assert.equal(schema.closingVideoFrame(peak), 179);
  assert.equal(schema.closingVideoFrame({ ...peak, durationSec: 0.5 }), 14);
  assert.equal(schema.closingVideoFrame({ ...peak, durationSec: null }), 0);
  assert.equal(schema.closingVideoFrame({ ...peak, durationSec: -1 }), 0);
  const props = { scenes: input, quote: "本人の言葉。", insightSentence: "本人が確かめた姿。" };
  assert.equal(schema.segmentFrames(props).length, 14);
  assert.equal(schema.segmentFrames({ ...props, quote: "" }).length, 13);
  assert.equal(schema.totalFrames(props) - schema.totalFrames({ ...props, quote: "" }), Math.round(schema.quoteSeconds(props.quote) * theme.FPS) - schema.TRANSITION_FRAMES);
  // おわりの本人の一文：無ければ今の長さ。あれば読み終えるまで延ばす（1秒8文字・最低4秒）
  assert.equal(schema.endingSeconds(""), theme.TIMING.ending);
  assert.equal(schema.endingSeconds(undefined), theme.TIMING.ending);
  const keep = "誰かに合わせなくても、ちゃんと楽しいんだよって、未来の自分に言いたいかも。";
  assert.ok(schema.endingSeconds(keep) >= schema.KEEP_AT + 0.4 + [...keep].length / 8);
  assert.equal(schema.totalFrames({ ...props, keepQuote: keep }) - schema.totalFrames(props), Math.round(schema.endingSeconds(keep) * theme.FPS) - Math.round(theme.TIMING.ending * theme.FPS));
});

test("worker入力：おわりの本人の一文と、振り返った日を渡す。古い構成では決まった言葉に戻る", async () => {
  const plan = { scenes: scenes([1, 2]), keep_quote: "未来の自分に言いたいかも。", talked_on: "2026-10-15" };
  const props = await buildVideoProps({ memory, media, plan }, signed);
  assert.equal(props.keepQuote, plan.keep_quote);
  assert.equal(props.keepDate, "2026.10.15");
  const old = await buildVideoProps({ memory, media, plan: { scenes: scenes([1, 2]), talked_on: "2026-10-15" } }, signed);
  assert.deepEqual([old.keepQuote, old.keepDate], ["", ""]);
});

test("worker入力：話した写真・話に出たもの・この旅の色を渡す。古い構成では空", async () => {
  const plan = { scenes: scenes([1, 2, 3]), talked_media_ids: ["m2"], motifs: [{ media_id: "m3", motif: "river" }], trip_color: "mizuiro" };
  const props = await buildVideoProps({ memory, media, plan }, signed);
  assert.deepEqual(props.scenes.map((s) => [s.talked, s.motif]), [[false, null], [true, null], [false, "river"]]);
  assert.equal(props.tripColor, "mizuiro");
  const old = await buildVideoProps({ memory, media, plan: { scenes: scenes([1]) } }, signed);
  assert.deepEqual([old.scenes[0].talked, old.scenes[0].motif, old.tripColor], [false, null, null]);
});

test("本に結ぶ：話した素材を最大3枚、無ければ山場、古い構成なら最初の素材を使う", () => {
  const photos = Array.from({ length: 5 }, (_, i) => ({ kind: "photo", src: String(i), caption: "", durationSec: null, talked: i !== 0, peak: i === 4 }));
  assert.deepEqual(schema.bindingScenes(photos).map((s) => s.src), ["1", "2", "3"]);
  assert.deepEqual(schema.bindingScenes(photos.map((s) => ({ ...s, talked: false }))).map((s) => s.src), ["4"]);
  assert.equal(schema.bindingScenes(photos.map((s) => ({ ...s, talked: undefined, peak: undefined })))[0].src, "0");
  assert.deepEqual(schema.bindingScenes([]), []);
});

test("結ぶ演出のあとも読書時間を守る。通常9秒以内、60字の長文は承認済みの例外", () => {
  assert.equal(theme.BINDING.knotSeconds, 1.5);
  assert.ok(theme.BINDING.leadAt >= theme.BINDING.knotAt + theme.BINDING.knotSeconds);
  assert.ok(schema.KEEP_AT >= theme.BINDING.leadAt + 0.4);
  assert.ok(schema.endingSeconds("あの2人だと何も考えなくていいから、素のままでいられた。") <= 9);
  assert.ok(schema.endingSeconds("") <= 9);
  for (const length of [8, 32, 37, 60, 100]) {
    const remaining = schema.endingSeconds("あ".repeat(length)) - schema.KEEP_AT - 0.4;
    assert.ok(remaining >= Math.max(4, length / 8) + 0.8 - 1e-9);
  }
  assert.ok(schema.endingSeconds("あ".repeat(60)) > 9);
});

test("本人が言った色だけを使い、古い構成・知らない色には色を足さない", () => {
  for (const key of ["mizuiro", "ao", "midori", "yuyake", "sakura", "kiiro", "momiji", "murasaki", "shiro", "kon"]) {
    assert.match(theme.tripTint(key), /^#[0-9A-F]{6}$/);
  }
  for (const key of [undefined, null, "", "unknown", "__proto__", "constructor"]) assert.equal(theme.tripTint(key), null);
});

test("語りの背骨：山場・行く前・でもを保ち、通常は分かる日付だけ。本人の言葉には「」、長い一言は少し長く見せる", async () => {
  assert.equal(theme.sceneLead({ peak: true, beat: "turn" }), theme.WORDS.peakLead, "山場は山場の見出し");
  assert.equal(theme.sceneLead({ beat: "before" }), "その前は、");
  assert.equal(theme.sceneLead({ beat: "turn" }), "でも、");
  assert.equal(theme.sceneLead({ beat: "moment", dateLabel: "2日目" }), "2日目");
  assert.equal(theme.sceneLead({}), "", "分からない日付や飾りの言葉は出さない");
  assert.equal(theme.sceneCaption({ caption: "水の色がやばかった", said: true }), "「水の色がやばかった」");
  assert.equal(theme.sceneCaption({ caption: "川辺の焚き火", said: false }), "川辺の焚き火");
  assert.equal(theme.sceneCaption({ caption: "", said: true }), "");
  const photo = (caption, said, peak = false) => ({ kind: "photo", src: "x", caption, durationSec: null, said, peak });
  assert.equal(schema.sceneSeconds(photo("短い言葉", true)), 3.2, "12字以下は今までどおり");
  assert.equal(schema.sceneSeconds(photo("釣りは全然できなかったのに、それが楽しかった", true)), 3.2 + (22 - 12) / 8, "22字は12字をこえた分（1秒8文字）だけのばす");
  assert.equal(schema.sceneSeconds(photo("あの日の帰り道でみんなが黙ってしまったのが今でもいちばん忘れられないんだ", true)), 3.2 + 1.5, "のばすのは最大1.5秒");
  assert.equal(schema.sceneSeconds(photo("写真メモから作ったとても長い説明の言葉です", false)), 3.2, "本人の言葉でなければのばさない");

  // 最後に使う場面で役を直す：写真だけの再試行で先頭の動画が落ちても、最初の写真に「でも、」は付かない。本人の言葉でなければ役なし
  const plan = { scenes: [{ media_id: "m11", caption: "温泉だけのつもりだった", beat: "before", said: true }, { media_id: "m2", caption: "雨で全部くずれた", beat: "turn", said: true }, { media_id: "m3", caption: "川", beat: "turn", said: false }] };
  const full = await buildVideoProps({ memory, media, plan }, signed);
  assert.deepEqual(full.scenes.map((s) => s.beat), ["before", "turn", "moment"]);
  const photosOnly = await buildVideoProps({ memory, media, plan }, signed, { photosOnly: true });
  assert.deepEqual(photosOnly.scenes.map((s) => s.beat), ["moment", "moment"], "先頭が変わったら「でも、」を付けない");
  const old = await buildVideoProps({ memory, media, plan: { scenes: scenes([1]) } }, signed);
  assert.deepEqual([old.scenes[0].beat, old.scenes[0].said], ["moment", false], "古い構成は今までどおり");

  // 短い動画の場面に、読みきれない長さの本人の言葉は出さない（役も外れる）。読みきれる長さなら出す
  const clips = media.map((m) => (m.id === "m11" ? { ...m, duration_sec: 2 } : m));
  const short = await buildVideoProps({ memory, media: clips, plan: { scenes: [{ media_id: "m1", caption: "x", said: false }, { media_id: "m11", caption: "釣りは全然できなかったのに、それが楽しかった", beat: "turn", said: true }] } }, signed);
  assert.deepEqual([short.scenes[1].caption, short.scenes[1].said, short.scenes[1].beat], ["", false, "moment"]);
  const fits = await buildVideoProps({ memory, media: clips, plan: { scenes: [{ media_id: "m1", caption: "x", said: false }, { media_id: "m11", caption: "雨だった", beat: "turn", said: true }] } }, signed);
  assert.deepEqual([fits.scenes[1].caption, fits.scenes[1].beat], ["雨だった", "turn"]);
});

test("覚えている色：真っ白も白として数える。色の割合は、画面の枠に見えている所だけで測る（10/18 Codexの見直し）", async () => {
  const color = await load("./src/RememberedColor.tsx", {
    react: { default: {} },
    "react/jsx-runtime": { jsx() {}, jsxs() {}, Fragment: {} },
    remotion: { continueRender() {}, delayRender() {}, Easing: {}, Img: {}, interpolate() {}, useCurrentFrame() {} },
    "./theme": theme,
  });
  assert.equal(color.colorWeight(255, 255, 255, theme.COLOR_RANGES.shiro), 1, "真っ白（あざやかさ0）も白");
  assert.equal(color.colorWeight(130, 198, 207, theme.COLOR_RANGES.mizuiro), 1, "水色");
  assert.equal(color.colorWeight(60, 140, 60, theme.COLOR_RANGES.mizuiro), 0, "緑は水色ではない");
  // 横長の写真を縦長の枠に cover で入れると、左右は切り落とされる。切り落とされる所にだけある色は数えない
  const width = 10, height = 4;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4;
    const edge = x === 0 || x === width - 1;
    data.set(edge ? [130, 198, 207, 255] : [120, 120, 120, 255], i);
  }
  const box = color.visibleBox(width, height, 924 / 1134);
  assert.ok(box.x0 > 0.1 && box.x1 < 0.9, "左右が切り落とされる");
  assert.equal(color.keepOnlyColor(new Uint8ClampedArray(data), theme.COLOR_RANGES.mizuiro, width, box), 0, "見えない端の水色は数えない");
  assert.ok(color.keepOnlyColor(new Uint8ClampedArray(data), theme.COLOR_RANGES.mizuiro, width) > 0.1, "写真全体なら数える（前のまちがい）");
});

test("素材と演出（10/18）：部品を場面に渡す（写真だけ時間の流れを変える・山場にREMORIのひとことは出さない）。ゆっくりは長く、はっとは短く、ひとことは読む間を足す", async () => {
  const touches = [
    { media_id: "m1", pace: "slow", light: "warm", word: "ぼーっと", word_style: "soft", remori_line: null, remori_mood: "nod" },
    { media_id: "m11", pace: "quick", light: "sparkle", word: "やば", word_style: "echo", remori_line: "「やば」ばっかり", remori_mood: "happy" },
    { media_id: "m2", pace: null, light: null, word: null, word_style: null, remori_line: "3時間はすごい", remori_mood: null },
  ];
  const props = await buildVideoProps({ memory, media, plan: { scenes: scenes([1, 2, 11]), peak_media_id: "m11", touches } }, signed);
  const [one, two, peak] = props.scenes;
  assert.deepEqual([one.pace, one.light, one.word, one.wordStyle, one.remoriMood], ["slow", "warm", "ぼーっと", "soft", "nod"]);
  assert.equal(two.remoriLine, "3時間はすごい");
  assert.deepEqual([peak.kind, peak.pace, peak.light, peak.wordStyle, peak.remoriLine], ["video", null, "sparkle", "echo", null], "動画の場面は時間の流れを変えない・山場にひとことは出さない");
  const old = await buildVideoProps({ memory, media, plan: { scenes: scenes([1]) } }, signed);
  assert.deepEqual([old.scenes[0].pace, old.scenes[0].word, old.scenes[0].remoriLine], [null, null, null], "古い構成には演出がない");
  const photo = (extra) => ({ kind: "photo", src: "x", caption: "", durationSec: null, ...extra });
  assert.equal(schema.sceneSeconds(photo({ pace: "slow" })), 3.2 * 1.35);
  assert.equal(schema.sceneSeconds(photo({ pace: "quick" })), Math.max(2.4, 3.2 * 0.8));
  assert.equal(schema.sceneSeconds(photo({ remoriLine: "3時間はすごい" })), 3.2 + 0.8);
});

test("1102_04：12場面の上限と本人の言葉を描画入口でも守る。日付不明・期間外は空", async () => {
  const input = Array.from({length: 20}, (_,i) => ({ kind: "photo", src: `${i}`, caption: i === 17 ? "汽車でほっとした" : "", durationSec: null, said: i === 17, peak: i === 19 }));
  const kept = schema.selectedScenes(input);
  assert.equal(kept.length, 12);
  assert.equal(kept.at(-1).src, "19");
  assert.ok(kept.some(s => s.src === "17" && s.said));
  assert.equal(selection.sceneDateLabel("2026-10-11T11:00:00Z", memory), "2日目");
  for (const date of [null, "", "invalid", "2026-10-12T00:00:00Z", "2026-02-30T00:00:00Z"]) assert.equal(selection.sceneDateLabel(date, memory), "");
  assert.equal(selection.sceneDateLabel("2026-10-11T11:00:00Z", {...memory, start_date: null}), "");
});

test('1102_04：確認待ちの動画は署名URLの発行より先に止める', async () => {
  let calls=0;
  await assert.rejects(buildVideoProps({memory,media,plan:{scenes:scenes([1]),word_review:{state:'pending'}}},async()=>{calls++;return ''; }));
  assert.equal(calls,0);
});
