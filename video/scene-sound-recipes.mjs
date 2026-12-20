// 録音・配布済みのフォーリーを編集するレシピ。発振器・乱数ノイズは使わない。
// sourceの由来と利用条件はscene-sound-sources.json。絵の変化点はscenePerformanceに合わせる。
const layer = (source, at = 0, seconds = .4, gain = 1, options = {}) =>
  ({ source, at, seconds, gain, start: 0, trim: true, highpass: 65, lowpass: 6500, attack: .004, release: .045, ...options });
const soft = (kind, variant) => `soft-${kind}-${variant + 1}`;
const sweep = (variant, at = 0, seconds = .55, gain = .7, options = {}) =>
  layer(soft('whoosh', variant), at, seconds, gain, { highpass: 100, lowpass: 4400, attack: .035, release: .12, ...options });
const paper = (variant, at = 0, seconds = .48, gain = .6, options = {}) =>
  layer(soft('paper', variant), at, seconds, gain, { lowpass: 5200, attack: .012, release: .07, ...options });
const tap = (variant, at, gain = .6, options = {}) =>
  layer(soft('tap', variant), at, .2, gain, { lowpass: 3300, ...options });
const drop = (variant, at, gain = .45) =>
  layer(soft('drop', variant), at, .25, gain, { lowpass: 4900 });
const water = (variant, at, gain = .5) =>
  layer('opensfx-bubbles', at, .42, gain, { start: variant ? .22 : .015, trim: false, lowpass: 3800, attack: .025, release: .09 });
const engine = (start, seconds, gain = .8, options = {}) =>
  layer('opensfx-bus', 0, seconds, gain, { start, trim: false, highpass: 100, lowpass: 3200, attack: .15, release: .3, ...options });
const footsteps = (variant, times, gain = .55) => times.map((at, index) =>
  layer('sparklin-sand-step', at, .23, gain * (index % 2 ? .79 : 1),
    { start: variant ? .12 : .035, trim: false, highpass: 120, lowpass: 3800, attack: .007, release: .06 }));
const take = (seconds, hitAt, layers, description) => ({ seconds, hitAt, layers, description,
  // 単音は全体から実際の接点を測る。複合音は狙った主動作の近くを測る。
  hitWindow: layers.length === 1 ? [0, seconds] : [Math.max(0, hitAt - .1), Math.min(seconds, hitAt + .28)],
});

export const sceneSoundRecipes = {
  bus: { anchorProgress: .45, description: 'バスの始動と走り去る低いエンジン', takes: [
    take(2.8, 1.5, [engine(.42, 2.8)], '実際のバス走行録音の前半。低域の振動と高域を整理し、接近から発車へ。'),
    take(2.6, 1.5, [engine(1.2, 2.6, .8, { lowpass: 2900 })], '同録音の後半を別に切り出し、走り去る余韻を残す。'),
  ] },
  train: { anchorProgress: .5, description: '車輪の細かな継ぎ目と低い走行音のフォーリー', takes: [0, 1].map(v =>
    take(2.25, 1.08, [engine(v ? .65 : .25, 2.25, .52, { lowpass: 1500 }),
      ...[.18, .54, .90, 1.26, 1.62].flatMap((at, index) => [
        tap(v, at, index === 2 ? .22 : .16), tap(1 - v, at + .075, .11),
      ])], 'バス録音を走行の下地にし、木の接点を短く重ねて車輪のリズムに編集。実際の電車録音ではない。')) },
  walk: { anchorProgress: .48, description: '砂を軽く踏む足音', takes: [0, 1].map(v =>
    take(.55, .08, [...footsteps(v, [.06]), sweep(v, .18, .28, .07, { lowpass: 2000 })], '中央の一歩だけに砂の足音を合わせる。場面の長さが変わっても足音を連打しない。')) },
  photo: { anchorProgress: .49, description: '短い二段の機械シャッターのフォーリー', takes: [0, 1].map(v =>
    take(.32, .07, [layer(v ? 'fukui-switch' : soft('switch', 0), 0, .19, .8, { lowpass: 4200 }),
      layer(soft('pen', v), .07, .16, .36, { lowpass: 3800 })], '小さなスイッチとペンのクリックを組み合わせたシャッター。電子音は加えない。')) },
  meal: { anchorProgress: .63, description: '器にそっと触れる小さな音', takes: [0, 1].map(v =>
    take(.72, .045, [layer(soft('marble', v), 0, .65, .65, { lowpass: 4200 })], '陶器鉢とビー玉の生成フォーリーを食器が触れる小さな響きとして編集。')) },
  telescope: { anchorProgress: .54, description: '望遠鏡のつまみを回し、止める機構音', takes: [0, 1].map(v =>
    take(.95, .64, [layer(`vcsl-ratchet-${v + 1}`, 0, .66, .24, { highpass: 170, lowpass: 2400, attack: .025, release: .07 }),
      layer(soft('switch', v), .62, .18, .38, { lowpass: 2500 })], '実録ラチェットを短く柔らかくし、つまみの停止に小さなクリックを置く。')) },
  sleep: { anchorProgress: .3, description: '寝具へ身を寄せる柔らかな布の擦れ', takes: [0, 1].map(v =>
    take(.8, .25, [sweep(v, 0, v ? .78 : .56, .6, { highpass: 80, lowpass: 2000, attack: .07, release: .16 })], '絹の布を振る生成フォーリーを寝具の擦れへ編集。呼吸・いびき・声は加えない。')) },
  study: { anchorProgress: .6, description: 'ノートを開き、ペンを持つ', takes: [0, 1].map(v =>
    take(1.14, .8, [paper(v, 0, .5, .6), layer(soft('pen', v), .78, .24, .38, { lowpass: 3300 })], 'ノートの紙とペンのクリック。クリックを筆記音と呼ばず、書き始める前の仕草に合わせる。')) },
  bicycle: { anchorProgress: .48, description: '軽いチェーンと一度の控えめなベル', takes: [0, 1].map(v =>
    take(1.8, .72, [layer(`vcsl-ratchet-${v + 1}`, 0, 1.2, .22, { highpass: 240, lowpass: 2800, attack: .06, release: .14 }),
      layer(`vcsl-handbell-${v + 1}`, .7, 1.05, .42, { lowpass: 5000, release: .25 })], 'ラチェットと実録ハンドベルを自転車の機構とベルに見立てたフォーリー。')) },
  car: { anchorProgress: .56, description: '手前へ近づき、抜けていく走行音', takes: [0, 1].map(v =>
    take(2.25, 1.32, [engine(v ? 1.1 : .85, 2.25, .7, { highpass: 125, lowpass: 3900, attack: .2, release: .38 }),
      sweep(v, .84, .75, .12, { lowpass: 2300 })], 'バスの実エンジンと布の空気音から小さな車の通過音を編集。乗用車の実録とは表記しない。')) },
  boat: { anchorProgress: .55, description: '船べりの小さな水の揺れ', takes: [0, 1].map(v =>
    take(1.65, .8, [water(v, .08, .25), drop(v, .46, .32), water(1 - v, .82, .21), sweep(v, .32, .62, .12, { lowpass: 2200 })], '水泡・水滴と布の空気音を小さな水の揺れに編集。実際の船録音ではない。')) },
  airplane: { anchorProgress: .52, description: '近づいて横切り、遠ざかる実際のジェット音', takes: [
    take(2.85, 1.63, [layer('opensfx-jet', 0, 2.85, .8, { start: .1, trim: false, highpass: 160, lowpass: 3500, attack: .18, release: .3 })], 'Blue Angelsの実録ジェット通過音を低い音量で編集。旅客機の原音とは表記しない。'),
    take(2.5, 1.3, [layer('opensfx-jet', 0, 2.5, .8, { start: .45, trim: false, highpass: 130, lowpass: 3100, attack: .22, release: .26 })], '同じ通過録音の別の時間範囲。飛行の頂点と横切る動きを合わせる。'),
  ] },
  coffee: { anchorProgress: .56, description: 'カップが受け皿へ触れる、丸い響き', takes: [0, 1].map(v =>
    take(.66, .07, [layer(soft('marble', v + 2), 0, .62, .65, { highpass: 180, lowpass: 3500 })], '陶器鉢とビー玉の別takeから、カップが触れる小さなフォーリーへ。')) },
  cook: { anchorProgress: .46, description: '木の道具と鍋の小さな接点', takes: [0, 1].map(v =>
    take(.85, .22, [paper(v, .04, .65, .13, { highpass: 900, lowpass: 4500 }), tap(v, .2, .58),
      layer('fukui-steel', .21, .39, .14, { start: v ? .06 : .02, trim: false, lowpass: 2700 })], '一度の道具の動作へ木の接点とスチールパンを合わせる。紙はごく小さい調理の質感として編集。')) },
  read: { anchorProgress: .48, description: '本を一枚めくる紙の音', takes: [0, 1].map(v =>
    take(.8, .28, [paper(v + 2, 0, .72, .7, { lowpass: 4900, release: .13 })], '厚手ノートの別ページを一度だけめくる。連打して読書の静けさを壊さない。')) },
  music: { anchorProgress: .5, description: '指で弦をつまびく柔らかな響き', takes: [0, 1].map(v =>
    take(1.2, .02, [layer(`vcsl-string-${v + 1}`, 0, 1.18, .65, { highpass: 100, lowpass: 5000, release: .24 })], '実録ストラムスティックの単音。既成曲の旋律は使わない。')) },
  paint: { anchorProgress: .62, description: '紙へ刷毛を滑らせる短い擦れ', takes: [0, 1].map(v =>
    take(.85, .36, [paper(v, .02, .48, .42, { highpass: 600, lowpass: 3800 }),
      sweep(v, .22, .5, .22, { highpass: 400, lowpass: 3100 })], '紙と絹の擦れを重ねた筆運びのフォーリー。実際の筆の録音ではない。')) },
  picnic: { anchorProgress: .27, description: '布を広げ、かごを置く音', takes: [0, 1].map(v =>
    take(1.2, .34, [sweep(v, 0, .65, .55), tap(v, .32, .33),
      layer(soft('cork', v), .77, .35, .16, { lowpass: 2700 })], '絹の布・木・コルクから、敷物とかごを広げる仕草を編集。')) },
  hike: { anchorProgress: .55, description: '足元を確かめながら砂利を踏む一歩', takes: [0, 1].map(v =>
    take(.65, .14, [...footsteps(v, [.12], .58),
      layer(soft('stone', v), .14, .13, .12, { lowpass: 2600 })], '中央の一歩に砂の足音と小石の接点を重ねる。')) },
  camp: { anchorProgress: .7, description: '焚き火の小さなはぜる質感', takes: [0, 1].map(v =>
    take(1.6, 1.03, [paper(v, 0, .55, .14, { highpass: 500, lowpass: 3600 }),
      paper(v + 2, .52, .55, .11, { highpass: 550, lowpass: 3100 }),
      ...[.22, .67, 1.02, 1.27].map((at, i) => layer('opensfx-splat', at, .13, i === 2 ? .16 : .09,
        { start: .06 + (v * 2 + i) * .018, trim: false, highpass: 300, lowpass: 3400, release: .06 }))],
    '紙と実録の薄い包装プラスチックの細かな擦れを焚き火に見立てたフォーリー。実際の火の録音ではない。')) },
  fish: { anchorProgress: .48, description: '糸が動き、水が小さく跳ねる', takes: [0, 1].map(v =>
    take(1, .48, [sweep(v, 0, .48, .25, { highpass: 450, lowpass: 3200 }), water(v, .4, .34), drop(v, .47, .36)], '布の空気音・水泡・水滴で、竿を引き上げる小さな水の反応を編集。')) },
  swim: { anchorProgress: .5, description: '左右の水かきが生む小さな水音', takes: [0, 1].map(v =>
    take(1.8, .83, [water(v, .08, .27), water(1 - v, .72, .36), water(v, 1.27, .22),
      drop(v, .82, .3), drop(1 - v, 1.42, .15)], '水泡の違う部分と水滴で水かきのリズムを編集。水泳の現場録音ではない。')) },
  surf: { anchorProgress: .49, description: '波に乗る短い水しぶきのフォーリー', takes: [0, 1].map(v =>
    take(1.6, .78, [sweep(v, 0, .9, .4, { highpass: 180, lowpass: 3600, attack: .1, release: .2 }),
      sweep(1 - v, .55, .9, .3, { highpass: 250, lowpass: 3100, attack: .1, release: .22 }),
      water(v, .69, .14), drop(v, .78, .18)], '絹の空気音を水泡・水滴へなじませた波のフォーリー。海の実録ではない。')) },
  ski: { anchorProgress: .55, description: '雪面を切り替える二度の滑走', takes: [0, 1].map(v =>
    take(1.45, .73, [sweep(v, .02, .6, .47, { highpass: 700, lowpass: 4700 }),
      sweep(1 - v, .64, .68, .62, { highpass: 650, lowpass: 4300 })], '布を振る空気音を雪を切る滑走に見立てる。雪の実録ではない。')) },
  skate: { anchorProgress: .60, description: '車輪が回り、板が軽く着地する', takes: [0, 1].map(v =>
    take(1.25, .71, [layer(`vcsl-ratchet-${v + 1}`, 0, .6, .15, { highpass: 150, lowpass: 1900, release: .14 }),
      layer(`vcsl-wood-${v + 1}`, .70, .3, .48, { lowpass: 2500 }), tap(v, .78, .25)], 'ラチェットと実録ウッドブロックで車輪と板の着地を編集。')) },
  run: { anchorProgress: .5, description: '小気味よい軽い駆け足', takes: [0, 1].map(v =>
    take(.48, .07, [...footsteps(v, [.05], .48),
      sweep(v, .1, .3, .1, { lowpass: 1800 })], '中央の一歩を軽く短くし、衣服の小さな擦れを添える。')) },
  umbrella: { anchorProgress: .49, description: '傘の布が開き、一滴落ちる', takes: [0, 1].map(v =>
    take(1.05, .33, [sweep(v, .02, .7, .58, { lowpass: 3700 }),
      layer(soft('switch', v), .31, .14, .15, { lowpass: 2800 }), drop(v, .75, .13)], '布・機構の接点・水滴から傘が開く動作を編集。雨の環境音を常時敷かない。')) },
  flower: { anchorProgress: .56, description: '花を差し出す手元の柔らかな擦れ', takes: [0, 1].map(v =>
    take(.7, .25, [sweep(v + 2, 0, .65, .4, { highpass: 150, lowpass: 2400, attack: .055, release: .14 })], '絹の擦れを手元の小さな動きに合わせる。毎回きらめく電子音にはしない。')) },
  garden: { anchorProgress: .59, description: 'じょうろから落ちる三つの水滴', takes: [0, 1].map(v =>
    take(1.23, .59, [drop(v, .12, .22), drop(1 - v, .58, .36), drop(v, .9, .17)], '別takeの水滴を不等間隔で配置。長い注水の実録とは表記しない。')) },
  star: { anchorProgress: .62, description: '星を見つける、一度だけの小さな鈴の余韻', takes: [0, 1].map(v =>
    take(1.18, .025, [layer(`vcsl-chime-${v + 1}`, 0, 1.15, .5, { highpass: 350, lowpass: 4800, attack: .006, release: .26 })], '実録ハンドチャイムを単音で短く。余韻を残し、連打しない。')) },
  fireworks: { anchorProgress: .4, description: '遠くで一度、柔らかく開く花火のフォーリー', takes: [0, 1].map(v =>
    take(1.25, .30, [sweep(v, 0, .35, .10, { lowpass: 2600 }),
      layer(`fukui-cracker-${v + 1}`, .29, .61, .65, { highpass: 90, lowpass: 2200, attack: .004, release: .17 }),
      paper(v + 2, .69, .46, .07, { highpass: 1000, lowpass: 3300 })], 'パーティークラッカーの実録を柔らかく加工し花火に見立てる。爆発を強調しない。')) },
  shopping: { anchorProgress: .43, description: '買い物袋が一度揺れる', takes: [0, 1].map(v =>
    take(1.1, .34, [paper(v, .02, .56, .4, { lowpass: 4200 }), sweep(v + 2, .31, .6, .2, { lowpass: 3000 })], '厚手の紙と布の生成フォーリーを袋の揺れへ編集。')) },
  museum: { anchorProgress: .63, description: '一歩近づき、静かに立ち止まる', takes: [0, 1].map(v =>
    take(.68, .08, [layer('sparklin-sand-step', 0, .3, .25, { start: v ? .15 : .04, trim: false, lowpass: 1800, release: .1 }),
      sweep(v + 2, .21, .4, .06, { lowpass: 1500 })], '砂の足音を柔らかくし、衣服の擦れを添えた一歩。館内の実録とは表記しない。')) },
  temple: { anchorProgress: .5, description: '一礼に添える、静かな実録の鈴', takes: [0, 1].map(v =>
    take(1.3, .018, [layer(`vcsl-handbell-${v + 1}`, 0, 1.27, .5, { highpass: 160, lowpass: 3500, attack: .004, release: .32 })], 'ネパール製ハンドベルの実録を一度だけ。実在の寺院の鐘だと主張しない。')) },
  tunnel: { anchorProgress: .58, description: '低く響き、向こうへ抜ける走行音', takes: [0, 1].map(v =>
    take(2.3, 1.27, [engine(v ? .62 : .32, 2.12, .55, { lowpass: 1500, attack: .19, release: .33 }),
      engine(v ? .62 : .32, 1.93, .09, { at: .18, lowpass: 1100, attack: .2, release: .4 })], 'バス走行録音に小さな遅延を重ねたトンネルのフォーリー。')) },
  beach: { anchorProgress: .49, description: '水ぎわと、貝が軽く触れる音', takes: [0, 1].map(v =>
    take(1.4, .63, [sweep(v + 2, .02, .63, .16, { lowpass: 2600, attack: .09, release: .15 }),
      layer(soft('marble', v), .6, .55, .25, { highpass: 200, lowpass: 3600 }), drop(v, .93, .11)], '布の空気音・陶器とビー玉・水滴を水ぎわと貝のフォーリーに編集。実際の海の録音ではない。')) },
};
