// 絵の反応は、確かに写った対象から選べる。本人がしたことを語る文章には使わない。
// 会話・字幕の根拠とは独立した、REMORIだけが演じる小さな場面。
export const activities = ['bus', 'train', 'walk', 'photo', 'meal', 'telescope', 'sleep', 'study',
  'bicycle', 'car', 'boat', 'airplane', 'coffee', 'cook', 'read', 'music', 'paint', 'picnic',
  'hike', 'camp', 'fish', 'swim', 'surf', 'ski', 'skate', 'run', 'umbrella', 'flower',
  'garden', 'star', 'fireworks', 'shopping', 'museum', 'temple', 'tunnel', 'beach'];

// あいまい・否定された読み取りを、短いlabelだけで肯定に戻さない。
const unsureVisual = /[?？]|かもしれ|かも|ように見え|ようにも|らしき|と思われ|おそらく|多分|たぶん|不明|分から|わから|判別でき|確認でき|見えない|写っていない|映っていない|写ってない|映ってない|ではない|じゃない|ではなく|じゃなく|(?:\b(?:not|without|unclear|unknown|maybe|possibly|might)\b)/iu;
// 具体的な道具を、広い背景より先に選ぶ。『バス停』『キャンバス』をバスにしない。
const visualRules = [
  ['telescope', /望遠鏡|天体望遠鏡|双眼鏡|\btelescope\b|\bbinoculars\b/iu],
  ['fireworks', /花火|\bfireworks?\b/iu],
  ['surf', /サーフボード|サーフィン|\bsurf(?:ing|board)?\b/iu],
  ['ski', /スキー|スノーボード|ゲレンデ|\bski(?:ing|s)?\b|\bsnowboard\b/iu],
  ['skate', /スケート|スケボー|\bskat(?:e|ing|eboard)\b/iu],
  ['bicycle', /自転車|サイクリング|\bbicycle\b|\bbike\b/iu],
  ['airplane', /飛行機|航空機|空港|\bair(?:plane|craft|port)\b/iu],
  ['train', /電車|列車|新幹線|地下鉄|路面電車|鉄道|\btrain\b|\brailway\b/iu],
  ['bus', /(?<!キャン)バス(?!停|タブ|ケット|ルーム)|\bbus(?:es)?\b/iu],
  ['boat', /船|ボート|ヨット|カヌー|カヤック|\bboat\b|\bship\b|\bferry\b/iu],
  ['car', /自動車|乗用車|タクシー|ドライブ|駐車|(?<!電|列|転|観覧|貨|客|汽|機関)車(?:が|の|は|を|に|と|$)|\bcar\b|\btaxi\b/iu],
  ['sleep', /ベッド|布団|寝具|寝室|寝ている|眠っている|\bbed\b|\bbedroom\b/iu],
  ['study', /教科書|ノート|黒板|教室|勉強|学習机|\btextbook\b|\bclassroom\b|\bstudy\b/iu],
  ['photo', /カメラ|三脚|撮影|\bcamera\b|\btripod\b/iu],
  ['coffee', /コーヒー|珈琲|喫茶|カフェ|ティーカップ|紅茶|\bcoffee\b|\bcafe\b|\btea\b/iu],
  ['cook', /キッチン|台所|フライパン|鍋|調理|包丁|\bkitchen\b|\bcooking\b/iu],
  ['picnic', /ピクニック|レジャーシート|\bpicnic\b/iu],
  ['camp', /キャンプ|テント|焚き火|たき火|\bcamp(?:ing)?\b|\btent\b/iu],
  ['fish', /釣り|釣竿|釣り竿|釣人|\bfishing\b/iu],
  ['swim', /プール|水泳|泳い|\bpool\b|\bswim(?:ming)?\b/iu],
  ['hike', /登山|山道|登山道|山頂|ハイキング|\bhik(?:e|ing)\b|\bmountain\b/iu],
  ['run', /ランニング|ジョギング|競技場|走って|\brun(?:ning)?\b|\bjog(?:ging)?\b/iu],
  ['umbrella', /傘|雨粒|雨が|雨の|\bumbrella\b|\brain\b/iu],
  ['music', /楽器|ピアノ|ギター|バイオリン|ヴァイオリン|太鼓|演奏|音符|\bpiano\b|\bguitar\b|\binstrument\b/iu],
  ['museum', /博物館|美術館|展示室|展示品|\bmuseum\b|\bgallery\b/iu],
  ['paint', /絵筆|絵の具|画材|キャンバス|パレット|絵画|\bpaint(?:ing|brush)?\b|\bcanvas\b/iu],
  ['read', /本棚|書棚|図書館|書店|読書|本を|本が|本の|\bbooks?\b|\blibrary\b/iu],
  ['shopping', /買い物|商店|ショッピング|買物|市場|売店|\bshopping\b|\bmarket\b/iu],
  ['temple', /神社|寺院|お寺|鳥居|仏像|\btemple\b|\bshrine\b/iu],
  ['tunnel', /トンネル|洞窟|\btunnel\b|\bcave\b/iu],
  ['garden', /庭園|庭|ガーデン|植木鉢|盆栽|\bgarden\b/iu],
  ['flower', /花畑|花壇|花束|桜|梅の花|ひまわり|チューリップ|花が|花の|\bflowers?\b|\bblossom\b/iu],
  ['star', /星空|星座|天の川|夜空|星が|\bstars?\b|\bconstellation\b/iu],
  ['beach', /砂浜|海岸|ビーチ|波打ち際|海辺|海が|海の|\bbeach\b|\bseaside\b|\bocean\b/iu],
  ['meal', /食卓|食事|料理|ご飯|ごはん|弁当|おにぎり|ラーメン|カレー|うどん|蕎麦|ケーキ|パン(?!ダ|ツ|フレット)|\bmeal\b|\bfood\b/iu],
  ['walk', /歩道|遊歩道|散歩|歩いて|並木道|小道|\bwalk(?:ing)?\b|\bpath\b/iu],
];
// 対象そのものの絵がない景色には、景色を見つけるREMORIで応える。
// 建物の用途・宗教や、水辺にない船・星を補わない。どちらも本人の行動の説明ではない。
// バスや花などの具体的な対象があるときは、上の絵を先に選ぶ。
const sceneryRules = [
  ['walk', /入口|入り口|入場口|門柱|門扉|城門|山門|(?<!専|部|入|訪|名|関|破)門(?=が|の|を|と|は|、|。|$)|ゲート|アーチ|石段|参道|路地|石畳|遊歩橋|歩道橋|橋が|橋の|\bgate(?:way)?\b|\bentrance\b|\bfootbridge\b|\bbridge\b|\balley\b/iu],
  ['photo', /建物|建築|ドーム|屋根|時計塔|展望塔|塔が|塔の|街並み|街なみ|町並み|町なみ|水辺|水面|湖畔|湖面|川岸|川面|河畔|運河|噴水|港の|港が|夜景|街灯|ライトアップ|イルミネーション|山並み|山々|渓谷|滝が|滝の|夕焼け|朝焼け|夕日|夕陽|朝日|朝陽|\bbuildings?\b|\barchitecture\b|\bdome\b|\btower\b|\bwaterfront\b|\briverside\b|\blakeside\b|\bcanal\b|\bfountain\b|\bskyline\b|\blandscape\b|\bsunset\b|\bsunrise\b/iu],
];
const fingerprint = value => {
  let hash = 2166136261;
  for (const char of value) hash = Math.imul(hash ^ char.codePointAt(0), 16777619) >>> 0;
  return hash.toString(16);
};
const reaction = (texts, mediaId, source, excluded) => {
  const text = texts.filter(t => typeof t === 'string' && t.trim()).join('。');
  if (!text || unsureVisual.test(text)) return null;
  // 撮影の説明に引っ張られて、写っている花や食べ物よりカメラを先に出さない。
  const rules = [...visualRules.filter(([activity]) => activity !== 'photo'), ...visualRules.filter(([activity]) => activity === 'photo'), ...sceneryRules];
  const match = rules.find(([activity, rule]) => {
    if (excluded.includes(activity)) return false;
    const found = rule.exec(text);
    if (!found) return false;
    const before = text.slice(0, found.index), after = text.slice(found.index + found[0].length);
    // 別の対象の不在（『人がいないバス』）と、その対象自体の不在を混同しない。
    return !/\bno\s*$/iu.test(before) && !/^(?:が|は|も|の)?(?:ない|いない|なし|無い|ありません|見当たらない|写らない|映らない)/u.test(after);
  });
  return match ? { activity: match[0], mediaId, evidenceId: `reading:${source}:${mediaId}:${fingerprint(text)}` } : null;
};
const finite = value => typeof value === 'number' && Number.isFinite(value);
function visualActivity(book, mediaId, interval, excluded) {
  const current = texts => !texts.some(text => typeof text === 'string' && (book?.items ?? []).some(item =>
    item.source === 'reading' && item.mediaId === mediaId && item.text === text
    && (item.sure !== true || item.retired || item.supersededBy)));
  const photo = book?.reading?.photos?.[mediaId];
  if (photo?.sure === true) {
    const texts = [photo.what, photo.label, photo.detail?.what];
    return current(texts) ? reaction(texts, mediaId, 'photo', excluded) : null;
  }
  const clip = book?.reading?.clips?.[mediaId];
  if (clip?.sure !== true) return null;
  const bounded = interval && finite(interval.from) && finite(interval.to) && interval.to > interval.from;
  const moments = Array.isArray(clip.moments) ? clip.moments : [];
  const visible = moments.filter(m => m?.sure === true && finite(m.from) && finite(m.to) && m.to > m.from
    && (!bounded || m.from < interval.to && m.to > interval.from));
  for (const moment of visible) {
    if (!current([moment.what])) continue;
    const found = reaction([moment.what], mediaId, `clip:${moment.from}-${moment.to}`, excluded);
    if (found) return found;
  }
  // 時刻つきの読み取りがあるなら、別の区間にだけ写ったものを全体要約から戻さない。
  const texts = [clip.summary, clip.label];
  return moments.length || !current(texts) ? null : reaction(texts, mediaId, 'clip', excluded);
}
const uncertain = /[?？「」『』"“”]|ない|なかった|なく|ません|ずに|ぬまま|じゃな|ではな|わけ|つもり|予定|たい|たかった|たく|れば|たら|なら|はず|かも|多分|たぶん|おそらく|ような|みたい|らしい|そうだ|そうです|そうだった|だろう|でしょう|と思|って思|気が|聞いた|聞いて|言った|言って|と言|って話|覚えて|記憶が|昔は|以前は|前回|次は|次に|今度|明日|これから|いつか|例えば|たとえば|もし|嘘|うそ|冗談|夢|映画|アニメ|小説|ゲーム/u;
const otherSubject = /(?:友だち|友達|友人|家族|母|父|兄|姉|弟|妹|祖母|祖父|彼女|彼氏|彼|あの人|その人|誰か|だれか|みんな|皆|人|さん|ちゃん|くん|君)(?:だけ)?(?:は|が|も)/u;
const ownerOrTime = /^(?:私|わたし|僕|ぼく|俺|自分|今日|昨日|この日|その日|あの日|帰り|行き|朝|昼|夜|最後|最初)$/u;
// 文末まで言い切った行動だけ。『乗った友だち』『撮った写真を見た』は別の出来事。
const end = '(?:んだ|んです|の|んだよ|んだよね|んですよね|んだね|よ|よね|ね|な|なあ|なぁ)?$';
const rules = [
  ['bus', `バス(?:に(?:乗った|乗りました|乗っていた|乗ってた|乗っています|乗っていました)|で(?:移動した|移動しました|行った|行きました|帰った|帰りました|向かった))${end}`],
  ['train', `(?:電車|列車|新幹線|地下鉄)(?:に(?:乗った|乗りました|乗っていた|乗ってた|乗っています|乗っていました)|で(?:移動した|移動しました|行った|行きました|帰った|帰りました|向かった))${end}`],
  ['walk', `(?:歩いた|歩きました|歩いていた|歩いてた|歩いていました|散歩した|散歩しました)${end}`],
  ['photo', `(?:写真|一枚|1枚)(?:を)?(?:撮った|撮りました|撮っていた|撮ってた|撮っていました)${end}`],
  ['meal', `(?:ごはん|ご飯|朝食|昼食|夕食|朝ごはん|昼ごはん|晩ごはん|お弁当|弁当|おにぎり|パン|カレー|ラーメン|うどん|そば|蕎麦|ケーキ|アイス)(?:を)?(?:食べた|食べました|食べていた|食べてた|食べていました)${end}`],
].map(([activity, pattern]) => [activity, new RegExp(pattern, 'u')]);

export function activityForMedia(book, mediaId, interval, excluded = []) {
  const visual = visualActivity(book, mediaId, interval, excluded);
  if (visual) return visual;
  const candidates = (book?.items ?? []).filter(item => item?.source === 'owner' && item.sure === true
    && !item.retired && !item.supersededBy && item.mediaId === mediaId
    && ['scene', 'words', 'contrast', 'peak'].includes(item.kind) && typeof item.id === 'string' && item.id
    && typeof item.text === 'string');
  // 最新の説明を優先する。新しい否定や説明が分類できないとき、昔の肯定を復活させない。
  for (const item of candidates.slice(-1)) {
    // 訂正・否定を含む発言の一部だけ拾って、肯定へ反転しない。
    if (uncertain.test(item.text) || otherSubject.test(item.text)) continue;
    for (const sentence of item.text.split(/[。！？!\n]/u)) {
      const value = sentence.trim();
      const match = rules.find(([activity, pattern]) => {
        if (excluded.includes(activity)) return false;
        const result = pattern.exec(value);
        if (!result) return false;
        const prefix = value.slice(0, result.index).trim();
        // 『太郎だけバスに乗った』『友だち、バスに乗った』の省略された主語も採らない。
        // 前置きは本人・時刻、または場所/同行を表す助詞まで言えたものに限る。
        const barePrefix = prefix.replace(/[、,\s]+$/u, '');
        if (barePrefix && !ownerOrTime.test(barePrefix) && !/(?:に|で|を|へ|から|まで|と|は|が|も)$/u.test(barePrefix)
          && !/^(?:夜行|高速|路線|観光)$/u.test(barePrefix)) return false;
        // 名前の一覧では防げない第三者の主語も採らない。曖昧な文は場面演出なしで残す。
        return [...prefix.matchAll(/([^、,\s]*?)(?:は|が|も)/gu)].every(m => ownerOrTime.test(m[1]));
      });
      if (match) return { activity: match[0], mediaId, evidenceId: item.id };
    }
  }
  return null;
}

// カメラは広い景色の代役にもなるため1回まで。他の絵も最大2回、
// 間に通常の本体を挟んでも、同じ場面の絵を続けて出さない。
export function sceneActivityBudget() {
  const counts = new Map(); let previous;
  return {
    excluded: () => activities.filter(activity => activity === previous || (counts.get(activity) ?? 0) >= (activity === 'photo' ? 1 : 2)),
    use: activity => { previous = activity; counts.set(activity, (counts.get(activity) ?? 0) + 1); },
  };
}

// 保存された編集・根拠の失効後にも同じ制限を適用する。元のcueや文章は書き換えない。
export function limitSceneActivities(cues) {
  const budget = sceneActivityBudget(), excluded = new Set(); let previousEnd = -Infinity;
  for (const { cue, index } of cues.map((cue, index) => ({ cue, index })).sort((a, b) => a.cue.at - b.cue.at)) {
    if (cue.activity === undefined) continue;
    if (cue.at < previousEnd - .04 || budget.excluded().includes(cue.activity)) excluded.add(index);
    else { budget.use(cue.activity); previousEnd = cue.at + cue.duration; }
  }
  return cues.map((cue, index) => {
    if (!excluded.has(index)) return cue;
    const reaction = { ...cue };
    delete reaction.activity; delete reaction.evidenceId;
    return reaction;
  });
}
