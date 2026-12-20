// 架空の固定データ。会話生成・本番アクセスなし。写真は同梱の見本。
export const fixtures = [
  { key:'camp',title:'旅先で見つけた、小さな灯り',replies:['オレンジの光がきれいだった。','ただのキャンプだと思ってた。','同じところで笑っていた。','気をつかわずに笑えた時間を忘れたくない。'],touches:[{media:1,material:'色',words:'オレンジの光がきれいだった。',color:'yuyake',word:'オレンジ',word_style:'soft'},{media:2,material:'期待',words:'ただのキャンプだと思ってた。',light:'warm',pace:'quick'}],label:'灯りを囲む仲間',sentence:'オレンジの光を見ながら、同じところで笑える時間を大事にしたかったのかも。'},
  { key:'quiet',title:'自分の歩幅で、ひと休み',replies:['ゆっくり歩けて楽しかった。','予定を決めずに出かけた。','座っているだけで満たされた。','自分の歩幅で過ごせたことを覚えていたい。'],touches:[{media:1,material:'時間',words:'ゆっくり歩けて楽しかった。',pace:'slow',light:'warm',word:'ゆっくり',word_style:'soft'}],label:'自分の歩幅の旅人',sentence:'予定を決めずに歩いて、ひと休みする時間も大切にしていたのかも。'},
  { key:'sound',title:'音まで、覚えていたい',video:true,replies:['みんなで笑って楽しかった。','思わず撮っていた。','この音を聞くとあの日に戻れる。','音と一緒にあの日の時間を覚えていたい。'],touches:[{media:1,material:'気持ち',words:'みんなで笑って楽しかった。',word:'楽しかった',word_style:'beat',remori_mood:'happy'}],label:'音で戻れる仲間',sentence:'思わず撮った音を、あの日に戻る手がかりにしているのかも。'},
];
