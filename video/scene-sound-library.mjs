// make-scene-sounds.mjsから生成。音色と尺を保持し、主動作へ等速で同期する。
export const sceneSoundLibrary = {
  "bus": {
    "anchorProgress": 0.45,
    "description": "バスの始動と走り去る低いエンジン",
    "takes": [
      {
        "file": "sounds/scenes/bus.wav",
        "seconds": 2.8,
        "hitAt": 2.482688,
        "sourceId": "edit:c793d40f19d5e78603eb75dc9e28a8f586c1468f8b0325c57ef98b817daef7c0",
        "sourceIds": [
          "opensfx-bus"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "3c3d8adb8ac3e74e8e5b2796224ac51cf899922e4dd4fdf260c95eea4b20a8d4",
        "method": "実際のバス走行録音の前半。低域の振動と高域を整理し、接近から発車へ。"
      },
      {
        "file": "sounds/scenes/bus-alt.wav",
        "seconds": 2.6,
        "hitAt": 2.040521,
        "sourceId": "edit:a52bf85428a8f1025bb8f36ac96a8c6de738150ac386113d27c99ae60097a36d",
        "sourceIds": [
          "opensfx-bus"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "361c1b59d080e77272575345cfe2c0cbce7e63d6678680ee42a229889dd81eae",
        "method": "同録音の後半を別に切り出し、走り去る余韻を残す。"
      }
    ]
  },
  "train": {
    "anchorProgress": 0.5,
    "description": "車輪の細かな継ぎ目と低い走行音のフォーリー",
    "takes": [
      {
        "file": "sounds/scenes/train.wav",
        "seconds": 2.25,
        "hitAt": 1.128208,
        "sourceId": "edit:4fb1cc99ad5a8c54823d1b12fdce4e16c54df106f834d9e40e721cc86d094ba6",
        "sourceIds": [
          "opensfx-bus",
          "soft-tap-1",
          "soft-tap-2"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "2edd5584fcb9e2dbdf924cf108f2f6aa63153923a415c7cbea584d2b7aa16464",
        "method": "バス録音を走行の下地にし、木の接点を短く重ねて車輪のリズムに編集。実際の電車録音ではない。"
      },
      {
        "file": "sounds/scenes/train-alt.wav",
        "seconds": 2.25,
        "hitAt": 1.248646,
        "sourceId": "edit:29f64bf448f477d986a5b8e75a1187957a46dca63066a7dc844dbe3032bae8c3",
        "sourceIds": [
          "opensfx-bus",
          "soft-tap-2",
          "soft-tap-1"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "16bd9434d92d0112d73194cb56db5f12c08ac4e7bca2d9cfeb3055638dbbd3ce",
        "method": "バス録音を走行の下地にし、木の接点を短く重ねて車輪のリズムに編集。実際の電車録音ではない。"
      }
    ]
  },
  "walk": {
    "anchorProgress": 0.48,
    "description": "砂を軽く踏む足音",
    "takes": [
      {
        "file": "sounds/scenes/walk.wav",
        "seconds": 0.55,
        "hitAt": 0.252458,
        "sourceId": "edit:bced6f6d71c17a7f79e73d1b5a426e6505b5097adad65994bd5b3f93bab09772",
        "sourceIds": [
          "sparklin-sand-step",
          "soft-whoosh-1"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "f225f61b79f7143ae8f5fd13ebf7399ef55524a033b11e049fe800bb825aab74",
        "method": "中央の一歩だけに砂の足音を合わせる。場面の長さが変わっても足音を連打しない。"
      },
      {
        "file": "sounds/scenes/walk-alt.wav",
        "seconds": 0.55,
        "hitAt": 0.173333,
        "sourceId": "edit:6892ecfe19df9aad24896b8328fd862c0532cc0639ac0b2e68747cae37870a55",
        "sourceIds": [
          "sparklin-sand-step",
          "soft-whoosh-2"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "5ce2b526988e2b128b945f83d8ac7d5929a7737b82eff80d9d6e23ccb56cc7fc",
        "method": "中央の一歩だけに砂の足音を合わせる。場面の長さが変わっても足音を連打しない。"
      }
    ]
  },
  "photo": {
    "anchorProgress": 0.49,
    "description": "短い二段の機械シャッターのフォーリー",
    "takes": [
      {
        "file": "sounds/scenes/photo.wav",
        "seconds": 0.32,
        "hitAt": 0.138125,
        "sourceId": "edit:8e32f120318e9c1623d2c5b7105fc452a1ea9b4f1a00baceb754ac2490140c96",
        "sourceIds": [
          "soft-switch-1",
          "soft-pen-1"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "c3634cf6a80ce63ca343711f1b58400f1efdd4c69299b80a1c02538930f2de28",
        "method": "小さなスイッチとペンのクリックを組み合わせたシャッター。電子音は加えない。"
      },
      {
        "file": "sounds/scenes/photo-alt.wav",
        "seconds": 0.32,
        "hitAt": 0.01025,
        "sourceId": "edit:a43b8b9518818b2eeed9a6cd2b01b3f32dcb892186c0df30e828342bac4e3243",
        "sourceIds": [
          "fukui-switch",
          "soft-pen-2"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "50d21c9989f60259fd7750e1db5c4ede7c6d5a2d294a297b39286e8806d4690b",
        "method": "小さなスイッチとペンのクリックを組み合わせたシャッター。電子音は加えない。"
      }
    ]
  },
  "meal": {
    "anchorProgress": 0.63,
    "description": "器にそっと触れる小さな音",
    "takes": [
      {
        "file": "sounds/scenes/meal.wav",
        "seconds": 0.72,
        "hitAt": 0.010625,
        "sourceId": "edit:e6a237041d3d08a1a2db756bb2b7fe0b95426da464c216199a4dc017e8d92a55",
        "sourceIds": [
          "soft-marble-1"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "1493660c7dd26c4501c6c11fb46fa877bc04875abaea5eac9b74187e4d4e5b57",
        "method": "陶器鉢とビー玉の生成フォーリーを食器が触れる小さな響きとして編集。"
      },
      {
        "file": "sounds/scenes/meal-alt.wav",
        "seconds": 0.72,
        "hitAt": 0.009417,
        "sourceId": "edit:dc50aba42d267035965e68ef1f69d05231943d46707e501eaa7fbc5f4d3da3b9",
        "sourceIds": [
          "soft-marble-2"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "78387f7ab13bca0db75a03af8abd70583ebcdd02645ce84f96e61744832575b9",
        "method": "陶器鉢とビー玉の生成フォーリーを食器が触れる小さな響きとして編集。"
      }
    ]
  },
  "telescope": {
    "anchorProgress": 0.54,
    "description": "望遠鏡のつまみを回し、止める機構音",
    "takes": [
      {
        "file": "sounds/scenes/telescope.wav",
        "seconds": 0.95,
        "hitAt": 0.758146,
        "sourceId": "edit:0152008005c0523a2e7c69cba6629a61124ad9fe4c05507633ea1840fd751073",
        "sourceIds": [
          "vcsl-ratchet-1",
          "soft-switch-1"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "290c616c0ca81a3927116a76c0f0c1ed909aedc08a9c12a4fcac91d2b3480810",
        "method": "実録ラチェットを短く柔らかくし、つまみの停止に小さなクリックを置く。"
      },
      {
        "file": "sounds/scenes/telescope-alt.wav",
        "seconds": 0.95,
        "hitAt": 0.630271,
        "sourceId": "edit:d0ca454fe6506805a2c9bcc3e6532992d08da00e7102aa79423fb2d9c0cc49fa",
        "sourceIds": [
          "vcsl-ratchet-2",
          "soft-switch-2"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "b6a3d70315e29d2c46975e146aa74040f7c0cb34683bcb3e6d583e4c7c1477ed",
        "method": "実録ラチェットを短く柔らかくし、つまみの停止に小さなクリックを置く。"
      }
    ]
  },
  "sleep": {
    "anchorProgress": 0.3,
    "description": "寝具へ身を寄せる柔らかな布の擦れ",
    "takes": [
      {
        "file": "sounds/scenes/sleep.wav",
        "seconds": 0.8,
        "hitAt": 0.238604,
        "sourceId": "edit:fb49a59ffcd0f05f1629096d8481e1eb6f7fb3afa8b16909541b90ca5cc9c6ba",
        "sourceIds": [
          "soft-whoosh-1"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "4b3bf8753dace8384861cfef798e4ba7c9be6fbf91976b7271e65e7bb25cef5e",
        "method": "絹の布を振る生成フォーリーを寝具の擦れへ編集。呼吸・いびき・声は加えない。"
      },
      {
        "file": "sounds/scenes/sleep-alt.wav",
        "seconds": 0.8,
        "hitAt": 0.628375,
        "sourceId": "edit:50ea8fa252d574b2a647e5fdb9d55c9d2ea0c6017c58c1f5a2d437135b9ec35c",
        "sourceIds": [
          "soft-whoosh-2"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "bd9d8e8e613afb2d402383b509ba03dc8973133180a69efdb0919832b3890590",
        "method": "絹の布を振る生成フォーリーを寝具の擦れへ編集。呼吸・いびき・声は加えない。"
      }
    ]
  },
  "study": {
    "anchorProgress": 0.6,
    "description": "ノートを開き、ペンを持つ",
    "takes": [
      {
        "file": "sounds/scenes/study.wav",
        "seconds": 1.14,
        "hitAt": 0.787854,
        "sourceId": "edit:9fe0c7f9efbabae8b93f16f828076464b18911fc331826b89b8b7e83a93c3b0d",
        "sourceIds": [
          "soft-paper-1",
          "soft-pen-1"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "d2a23509dcb96f1c59f9b8f2f0210fee45b9c46d74bb890bfdc58c344abe62de",
        "method": "ノートの紙とペンのクリック。クリックを筆記音と呼ばず、書き始める前の仕草に合わせる。"
      },
      {
        "file": "sounds/scenes/study-alt.wav",
        "seconds": 1.14,
        "hitAt": 0.962083,
        "sourceId": "edit:9b6a853915a5d0c18207859403613474aba3ca45ca72843f21476092983f53ad",
        "sourceIds": [
          "soft-paper-2",
          "soft-pen-2"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "e0cf88f7615844503aa614a6401f01ffe4c254bc7ba08c89271c5c504b06df5c",
        "method": "ノートの紙とペンのクリック。クリックを筆記音と呼ばず、書き始める前の仕草に合わせる。"
      }
    ]
  },
  "bicycle": {
    "anchorProgress": 0.48,
    "description": "軽いチェーンと一度の控えめなベル",
    "takes": [
      {
        "file": "sounds/scenes/bicycle.wav",
        "seconds": 1.8,
        "hitAt": 0.712875,
        "sourceId": "edit:c06b026efea8f7d574a88c89e212895c18e1f92bb39cf0b8ae06b91fb6d1b250",
        "sourceIds": [
          "vcsl-ratchet-1",
          "vcsl-handbell-1"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "4532d9664de14ff45bc9f7cff387c6d46549dc5cfc73c453b5491f4131d3bba9",
        "method": "ラチェットと実録ハンドベルを自転車の機構とベルに見立てたフォーリー。"
      },
      {
        "file": "sounds/scenes/bicycle-alt.wav",
        "seconds": 1.8,
        "hitAt": 0.708563,
        "sourceId": "edit:5bbe0e505d26adddb043c0f1e83e2790e364b83b5f20f6923823d2166ba4d6ca",
        "sourceIds": [
          "vcsl-ratchet-2",
          "vcsl-handbell-2"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "e0e15b1027725f7a21ac04f419822b648102ee6ca953485203c164edb66263d0",
        "method": "ラチェットと実録ハンドベルを自転車の機構とベルに見立てたフォーリー。"
      }
    ]
  },
  "car": {
    "anchorProgress": 0.56,
    "description": "手前へ近づき、抜けていく走行音",
    "takes": [
      {
        "file": "sounds/scenes/car.wav",
        "seconds": 2.25,
        "hitAt": 1.449708,
        "sourceId": "edit:82b32ae658167c31739664525de188a6885023e4aaf3f57ff38e88b25004fb75",
        "sourceIds": [
          "opensfx-bus",
          "soft-whoosh-1"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "807357ec48a045b06b6493897756d2c90e6e3bc53d04db278eb2a691a5341709",
        "method": "バスの実エンジンと布の空気音から小さな車の通過音を編集。乗用車の実録とは表記しない。"
      },
      {
        "file": "sounds/scenes/car-alt.wav",
        "seconds": 2.25,
        "hitAt": 1.411667,
        "sourceId": "edit:d3a1e43f5019444f88400a93827a1e571d6706de74930601e6535e85f6dbd27f",
        "sourceIds": [
          "opensfx-bus",
          "soft-whoosh-2"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "dddcd08ee1ff7d3b3b5c889ef46ba8142cc9e2602c465e7e5b4b660c4a6b0b76",
        "method": "バスの実エンジンと布の空気音から小さな車の通過音を編集。乗用車の実録とは表記しない。"
      }
    ]
  },
  "boat": {
    "anchorProgress": 0.55,
    "description": "船べりの小さな水の揺れ",
    "takes": [
      {
        "file": "sounds/scenes/boat.wav",
        "seconds": 1.65,
        "hitAt": 0.856646,
        "sourceId": "edit:4aa4619a1f9f47382a726f3281d45a101e7affa62633eab60d2ef0b0e0cf81a3",
        "sourceIds": [
          "opensfx-bubbles",
          "soft-drop-1",
          "soft-whoosh-1"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "3db5f9a1fe1902433a336be6d33685711ed973ba840a5be60d20d37bc5a4eb1c",
        "method": "水泡・水滴と布の空気音を小さな水の揺れに編集。実際の船録音ではない。"
      },
      {
        "file": "sounds/scenes/boat-alt.wav",
        "seconds": 1.65,
        "hitAt": 0.959313,
        "sourceId": "edit:6bfa37f7b9535a9b7ab982a475816d864d54ac15b64dc411b4bf4347d21627bb",
        "sourceIds": [
          "opensfx-bubbles",
          "soft-drop-2",
          "soft-whoosh-2"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "35c9ed38b218b4ea84a9b16bedeae03f1b5e6cc5b67e35d065e26d2e44a08ecd",
        "method": "水泡・水滴と布の空気音を小さな水の揺れに編集。実際の船録音ではない。"
      }
    ]
  },
  "airplane": {
    "anchorProgress": 0.52,
    "description": "近づいて横切り、遠ざかる実際のジェット音",
    "takes": [
      {
        "file": "sounds/scenes/airplane.wav",
        "seconds": 2.85,
        "hitAt": 1.706792,
        "sourceId": "edit:dca07c5922b2a423763044afc358fec9110683d9a8012ea3e4da73f98c26b43d",
        "sourceIds": [
          "opensfx-jet"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "80f91ec11312c04c419d63effd7bfd61aa5bdb52c2de261c9e0d0e46de1b6fc5",
        "method": "Blue Angelsの実録ジェット通過音を低い音量で編集。旅客機の原音とは表記しない。"
      },
      {
        "file": "sounds/scenes/airplane-alt.wav",
        "seconds": 2.5,
        "hitAt": 1.356813,
        "sourceId": "edit:5beeca067b10490d33ad0e3d59142e016188f2e4402872b65103538da37a83ff",
        "sourceIds": [
          "opensfx-jet"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "de6612260a174aba109f04df6b5214d0e391477b6f6468aea7d6a85b29662d00",
        "method": "同じ通過録音の別の時間範囲。飛行の頂点と横切る動きを合わせる。"
      }
    ]
  },
  "coffee": {
    "anchorProgress": 0.56,
    "description": "カップが受け皿へ触れる、丸い響き",
    "takes": [
      {
        "file": "sounds/scenes/coffee.wav",
        "seconds": 0.66,
        "hitAt": 0.010438,
        "sourceId": "edit:6e69ea05f708b6737ee4a1280732e8eafef0c2177b5e33cb7523a3ad8721e37e",
        "sourceIds": [
          "soft-marble-3"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "324248f3c532c29a1720df6d4f5313f1692900fe74afd5174e20a68b4552208b",
        "method": "陶器鉢とビー玉の別takeから、カップが触れる小さなフォーリーへ。"
      },
      {
        "file": "sounds/scenes/coffee-alt.wav",
        "seconds": 0.66,
        "hitAt": 0.00975,
        "sourceId": "edit:176edab761d13f9506a3e90b4300519c719d5e0b712160a934b6a811594c4903",
        "sourceIds": [
          "soft-marble-4"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "6ee60fcfe1dc15358dd6b0829edd105438efd8520213a6d6e43e945a372409f1",
        "method": "陶器鉢とビー玉の別takeから、カップが触れる小さなフォーリーへ。"
      }
    ]
  },
  "cook": {
    "anchorProgress": 0.46,
    "description": "木の道具と鍋の小さな接点",
    "takes": [
      {
        "file": "sounds/scenes/cook.wav",
        "seconds": 0.85,
        "hitAt": 0.21125,
        "sourceId": "edit:57dc1803a359bd7f37b3d763924b3508750acb9a46032c4afd2ec94072e12e07",
        "sourceIds": [
          "soft-paper-1",
          "soft-tap-1",
          "fukui-steel"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "7c60db8ac89469184db3491ca91c93e29dbbe2d8a276b4bca767d20e85db58d1",
        "method": "一度の道具の動作へ木の接点とスチールパンを合わせる。紙はごく小さい調理の質感として編集。"
      },
      {
        "file": "sounds/scenes/cook-alt.wav",
        "seconds": 0.85,
        "hitAt": 0.208729,
        "sourceId": "edit:4df1fb7bcdcd85e23eab6ac6aa5c201aa232bdf56d701bbfc9fdf844fb8b7bab",
        "sourceIds": [
          "soft-paper-2",
          "soft-tap-2",
          "fukui-steel"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "d1b7aad911ba72db3935d0f8be086c112ed4c71e1c7b93876fa710b9a105e7d1",
        "method": "一度の道具の動作へ木の接点とスチールパンを合わせる。紙はごく小さい調理の質感として編集。"
      }
    ]
  },
  "read": {
    "anchorProgress": 0.48,
    "description": "本を一枚めくる紙の音",
    "takes": [
      {
        "file": "sounds/scenes/read.wav",
        "seconds": 0.8,
        "hitAt": 0.216521,
        "sourceId": "edit:ad92581083e1f8e095ef30d700b7da352aa37a9abb6717fc8ebc0fb09dd21058",
        "sourceIds": [
          "soft-paper-3"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "56b4048e3871e5b733243d150b362878c6ebc0779d3791753419535ccb4dcc35",
        "method": "厚手ノートの別ページを一度だけめくる。連打して読書の静けさを壊さない。"
      },
      {
        "file": "sounds/scenes/read-alt.wav",
        "seconds": 0.8,
        "hitAt": 0.192583,
        "sourceId": "edit:ef9b82052b63ed20c6e1a9c7419a897de9ac352291238e8acd3d6d2c1c143ebf",
        "sourceIds": [
          "soft-paper-4"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "fc1afb934ddf43f2b464609e388adf658c23eaca60d4e3ec6fa4db01e55ec289",
        "method": "厚手ノートの別ページを一度だけめくる。連打して読書の静けさを壊さない。"
      }
    ]
  },
  "music": {
    "anchorProgress": 0.5,
    "description": "指で弦をつまびく柔らかな響き",
    "takes": [
      {
        "file": "sounds/scenes/music.wav",
        "seconds": 1.2,
        "hitAt": 0.011542,
        "sourceId": "edit:91ada93d450663ddbe3d5371dd3cb44c98a5e90af9900666356084c2236efe13",
        "sourceIds": [
          "vcsl-string-1"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "4cadf252b16b83bb2ac4ee91648d852a18304d4068171aa7220d22f54bf80d4c",
        "method": "実録ストラムスティックの単音。既成曲の旋律は使わない。"
      },
      {
        "file": "sounds/scenes/music-alt.wav",
        "seconds": 1.2,
        "hitAt": 0.011646,
        "sourceId": "edit:93c5d8d8fe441585c8bdcbc1022fa868a70658358bc539019f72a797acca2cd6",
        "sourceIds": [
          "vcsl-string-2"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "12422876e063e50c085669647655af29999a1feea709b0cbe9c2cee38fac67b0",
        "method": "実録ストラムスティックの単音。既成曲の旋律は使わない。"
      }
    ]
  },
  "paint": {
    "anchorProgress": 0.62,
    "description": "紙へ刷毛を滑らせる短い擦れ",
    "takes": [
      {
        "file": "sounds/scenes/paint.wav",
        "seconds": 0.85,
        "hitAt": 0.545313,
        "sourceId": "edit:854ae87de0a7e3141bf13a8880fd16ae4e9c1efedfcfe94cb6bf840950c8481e",
        "sourceIds": [
          "soft-paper-1",
          "soft-whoosh-1"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "72411222b1a73d12a04b3b82b1d9a0d77bf31fffe06bfa8b289e5a46ad489ea7",
        "method": "紙と絹の擦れを重ねた筆運びのフォーリー。実際の筆の録音ではない。"
      },
      {
        "file": "sounds/scenes/paint-alt.wav",
        "seconds": 0.85,
        "hitAt": 0.391896,
        "sourceId": "edit:31bbe2a1e8f1e5650ea3a65a2c1167fa30fc9e43eabd168dbe80ca79029f9f25",
        "sourceIds": [
          "soft-paper-2",
          "soft-whoosh-2"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "95c287bdc0f9cc7aa97f93cf28d9cb3a179a51b7df769e734f37a1202e4a94ae",
        "method": "紙と絹の擦れを重ねた筆運びのフォーリー。実際の筆の録音ではない。"
      }
    ]
  },
  "picnic": {
    "anchorProgress": 0.27,
    "description": "布を広げ、かごを置く音",
    "takes": [
      {
        "file": "sounds/scenes/picnic.wav",
        "seconds": 1.2,
        "hitAt": 0.325854,
        "sourceId": "edit:7e36047af7a38404b42b6283b489db1483546c82c1781d98600cf3511bed49aa",
        "sourceIds": [
          "soft-whoosh-1",
          "soft-tap-1",
          "soft-cork-1"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "bef7f1e884199cd67347235c5ce38d7ae2f0c917a111cdc1fc23815616c2cb19",
        "method": "絹の布・木・コルクから、敷物とかごを広げる仕草を編集。"
      },
      {
        "file": "sounds/scenes/picnic-alt.wav",
        "seconds": 1.2,
        "hitAt": 0.271021,
        "sourceId": "edit:c29ed2de921eca01f35924a1da0081c97352ac413571ed18a2a54411db34c324",
        "sourceIds": [
          "soft-whoosh-2",
          "soft-tap-2",
          "soft-cork-2"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "d90b77feac97c0e14626c86435177fdf868a80132ba52aee63ee076535ba8d9c",
        "method": "絹の布・木・コルクから、敷物とかごを広げる仕草を編集。"
      }
    ]
  },
  "hike": {
    "anchorProgress": 0.55,
    "description": "足元を確かめながら砂利を踏む一歩",
    "takes": [
      {
        "file": "sounds/scenes/hike.wav",
        "seconds": 0.65,
        "hitAt": 0.312458,
        "sourceId": "edit:c6105607872d0c019d2e67e385149fbe8648775147e6f1795652d218e5b17576",
        "sourceIds": [
          "sparklin-sand-step",
          "soft-stone-1"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "2a0ee917a8e7a18134e8a3d5eb801ea9d6b043cbe8e072bd5749f00704a5bb9f",
        "method": "中央の一歩に砂の足音と小石の接点を重ねる。"
      },
      {
        "file": "sounds/scenes/hike-alt.wav",
        "seconds": 0.65,
        "hitAt": 0.233333,
        "sourceId": "edit:4940125f47186206c8b6e6d4f9408a83da6997bd0d738a607d155fb84fd2f588",
        "sourceIds": [
          "sparklin-sand-step",
          "soft-stone-2"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "672da6481966cde21f245b03bd9ee8a051e056f3a981d1cf70eee69b8f3e1196",
        "method": "中央の一歩に砂の足音と小石の接点を重ねる。"
      }
    ]
  },
  "camp": {
    "anchorProgress": 0.7,
    "description": "焚き火の小さなはぜる質感",
    "takes": [
      {
        "file": "sounds/scenes/camp.wav",
        "seconds": 1.6,
        "hitAt": 1.087417,
        "sourceId": "edit:1523413050f74d538d473ca738f9d2d921c5b16bd4be171295d0b9f3a91b75e8",
        "sourceIds": [
          "soft-paper-1",
          "soft-paper-3",
          "opensfx-splat"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "8c90c7d1c3b7084a95efc160e1191ee9f59fcbaeacc557eea5c67de3a3d8990e",
        "method": "紙と実録の薄い包装プラスチックの細かな擦れを焚き火に見立てたフォーリー。実際の火の録音ではない。"
      },
      {
        "file": "sounds/scenes/camp-alt.wav",
        "seconds": 1.6,
        "hitAt": 1.051417,
        "sourceId": "edit:f12f74118e3ee3ef62703e8e36e229aca5b10d32bd67bc5b7076c227d756a52a",
        "sourceIds": [
          "soft-paper-2",
          "soft-paper-4",
          "opensfx-splat"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "0717a533cfbb532407a07ffc0fcf0a93ee4264600199c67c38afd136f37073ae",
        "method": "紙と実録の薄い包装プラスチックの細かな擦れを焚き火に見立てたフォーリー。実際の火の録音ではない。"
      }
    ]
  },
  "fish": {
    "anchorProgress": 0.48,
    "description": "糸が動き、水が小さく跳ねる",
    "takes": [
      {
        "file": "sounds/scenes/fish.wav",
        "seconds": 1,
        "hitAt": 0.479896,
        "sourceId": "edit:be241865f91a16f81c3306404236aa3858267be1da588f0c5a28a0c45145ce2c",
        "sourceIds": [
          "soft-whoosh-1",
          "opensfx-bubbles",
          "soft-drop-1"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "94bb1a407bacb1226e3031bdd9db72d5748b1cec0f05692d2580549df85a3723",
        "method": "布の空気音・水泡・水滴で、竿を引き上げる小さな水の反応を編集。"
      },
      {
        "file": "sounds/scenes/fish-alt.wav",
        "seconds": 1,
        "hitAt": 0.513312,
        "sourceId": "edit:b94c0b59117f8e1d60d6350c0d3c79582b6f816d12389fb35a31a458cff9b5d1",
        "sourceIds": [
          "soft-whoosh-2",
          "opensfx-bubbles",
          "soft-drop-2"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "f723042693befc1c346bd080edc4fa60bd0243532220671723d3bf45edefe08b",
        "method": "布の空気音・水泡・水滴で、竿を引き上げる小さな水の反応を編集。"
      }
    ]
  },
  "swim": {
    "anchorProgress": 0.5,
    "description": "左右の水かきが生む小さな水音",
    "takes": [
      {
        "file": "sounds/scenes/swim.wav",
        "seconds": 1.8,
        "hitAt": 0.830021,
        "sourceId": "edit:590ba8879bba04808036b4b6f0d8108bcbe16eb50545bf9c9e5a7dc5d7ce613b",
        "sourceIds": [
          "opensfx-bubbles",
          "soft-drop-1",
          "soft-drop-2"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "95948195c9c6c4773716038e9dee6c2c9f623cd4d3fe9936d75fbd060ee77a6c",
        "method": "水泡の違う部分と水滴で水かきのリズムを編集。水泳の現場録音ではない。"
      },
      {
        "file": "sounds/scenes/swim-alt.wav",
        "seconds": 1.8,
        "hitAt": 0.859125,
        "sourceId": "edit:6004a8b67273e702cebfe2b342302c06a963277dbcfbab65ad19367b303454ca",
        "sourceIds": [
          "opensfx-bubbles",
          "soft-drop-2",
          "soft-drop-1"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "c5f0c3347eb81a4e6d0a8ea614c5f92eec136e8855a3f3efafd63e1d68fb728b",
        "method": "水泡の違う部分と水滴で水かきのリズムを編集。水泳の現場録音ではない。"
      }
    ]
  },
  "surf": {
    "anchorProgress": 0.49,
    "description": "波に乗る短い水しぶきのフォーリー",
    "takes": [
      {
        "file": "sounds/scenes/surf.wav",
        "seconds": 1.6,
        "hitAt": 0.789625,
        "sourceId": "edit:e7fc59357ea2248f9e38c07e81a72080c2e3e08060b692fd545a496f9fe6038a",
        "sourceIds": [
          "soft-whoosh-1",
          "soft-whoosh-2",
          "opensfx-bubbles",
          "soft-drop-1"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "4e858f8720ebe7ea2ab8edd6b9273e5d1c872a23d1e72b37b89c36ab0ce1e47f",
        "method": "絹の空気音を水泡・水滴へなじませた波のフォーリー。海の実録ではない。"
      },
      {
        "file": "sounds/scenes/surf-alt.wav",
        "seconds": 1.6,
        "hitAt": 0.824229,
        "sourceId": "edit:ec0f07660853fcec106b95a2fc58eae4e911f57b271127078f5b1ae06cbfa14a",
        "sourceIds": [
          "soft-whoosh-2",
          "soft-whoosh-1",
          "opensfx-bubbles",
          "soft-drop-2"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "5811ee61217118fdeeb3960ef930b4546a7aed156a1a5dc6d5addf44938a7a94",
        "method": "絹の空気音を水泡・水滴へなじませた波のフォーリー。海の実録ではない。"
      }
    ]
  },
  "ski": {
    "anchorProgress": 0.55,
    "description": "雪面を切り替える二度の滑走",
    "takes": [
      {
        "file": "sounds/scenes/ski.wav",
        "seconds": 1.45,
        "hitAt": 0.811979,
        "sourceId": "edit:a7f27285f513172f922672b524f08e6d47a9b57fdd7e512f3cdaf11b1aee7d92",
        "sourceIds": [
          "soft-whoosh-1",
          "soft-whoosh-2"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "a777af0f6a6d6087e156f95bd20915dd6f644ec97f58d8e14ac494941f136e12",
        "method": "布を振る空気音を雪を切る滑走に見立てる。雪の実録ではない。"
      },
      {
        "file": "sounds/scenes/ski-alt.wav",
        "seconds": 1.45,
        "hitAt": 0.965292,
        "sourceId": "edit:0ab1b47b5161c14116ae0d8431c003f6a8dd4d2ca414854c2d873ea08edade33",
        "sourceIds": [
          "soft-whoosh-2",
          "soft-whoosh-1"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "56c775c0389ed09c4cd9ea9e86bf11e97e3943a9c22e938398bdf3140dc06422",
        "method": "布を振る空気音を雪を切る滑走に見立てる。雪の実録ではない。"
      }
    ]
  },
  "skate": {
    "anchorProgress": 0.6,
    "description": "車輪が回り、板が軽く着地する",
    "takes": [
      {
        "file": "sounds/scenes/skate.wav",
        "seconds": 1.25,
        "hitAt": 0.716021,
        "sourceId": "edit:bcb3c4ee48435b1cb7a741d13c6e6be5a674c3f0df424157cb453aadf74627ae",
        "sourceIds": [
          "vcsl-ratchet-1",
          "vcsl-wood-1",
          "soft-tap-1"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "82d7411329892ffa0291f9baf33428f9c93e187163c0311a360a87512f740d8b",
        "method": "ラチェットと実録ウッドブロックで車輪と板の着地を編集。"
      },
      {
        "file": "sounds/scenes/skate-alt.wav",
        "seconds": 1.25,
        "hitAt": 0.716042,
        "sourceId": "edit:dc02d3150459141bc818b2973a97e6cc65533034d41fe0f3d1179e7a25ad1be4",
        "sourceIds": [
          "vcsl-ratchet-2",
          "vcsl-wood-2",
          "soft-tap-2"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "c923fc47a802bddd1ec0fb3a04800598584ed025bd20efacd04424605255ca38",
        "method": "ラチェットと実録ウッドブロックで車輪と板の着地を編集。"
      }
    ]
  },
  "run": {
    "anchorProgress": 0.5,
    "description": "小気味よい軽い駆け足",
    "takes": [
      {
        "file": "sounds/scenes/run.wav",
        "seconds": 0.48,
        "hitAt": 0.242458,
        "sourceId": "edit:6e4d37847e84774f015fd4634c1da34b75d9e503be87069a3bf0de4822ddba5f",
        "sourceIds": [
          "sparklin-sand-step",
          "soft-whoosh-1"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "1db9b4e3fc7a841117adba85821e42ef889bb681f72e85f3e0f2abca8fd0e9da",
        "method": "中央の一歩を軽く短くし、衣服の小さな擦れを添える。"
      },
      {
        "file": "sounds/scenes/run-alt.wav",
        "seconds": 0.48,
        "hitAt": 0.163333,
        "sourceId": "edit:33d6d3ebb64a5ba0c13e9789888345f4e5626fc370f93bed5dcf13ea42cf67c0",
        "sourceIds": [
          "sparklin-sand-step",
          "soft-whoosh-2"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "ef70f268611f37e815ace73a86a36ccadb0d36d9df4096a13bf22501824ddafb",
        "method": "中央の一歩を軽く短くし、衣服の小さな擦れを添える。"
      }
    ]
  },
  "umbrella": {
    "anchorProgress": 0.49,
    "description": "傘の布が開き、一滴落ちる",
    "takes": [
      {
        "file": "sounds/scenes/umbrella.wav",
        "seconds": 1.05,
        "hitAt": 0.258271,
        "sourceId": "edit:dac65bf4f5609468b3ca5d6fb829bc18575d05afa75371579eb107df5d202fe5",
        "sourceIds": [
          "soft-whoosh-1",
          "soft-switch-1",
          "soft-drop-1"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "ff8494295ca273b0190553832df56fd5eb910c116cca40beedfd04513de1e8fb",
        "method": "布・機構の接点・水滴から傘が開く動作を編集。雨の環境音を常時敷かない。"
      },
      {
        "file": "sounds/scenes/umbrella-alt.wav",
        "seconds": 1.05,
        "hitAt": 0.290958,
        "sourceId": "edit:5387efde84474188c200b9000e4af1c59b4b4bcc0cf5b3d2fe86b0d6113011c6",
        "sourceIds": [
          "soft-whoosh-2",
          "soft-switch-2",
          "soft-drop-2"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "77610ce2c07af5b22c18fb1f0d4727a33305baf91e9ddb16745254a352e50af1",
        "method": "布・機構の接点・水滴から傘が開く動作を編集。雨の環境音を常時敷かない。"
      }
    ]
  },
  "flower": {
    "anchorProgress": 0.56,
    "description": "花を差し出す手元の柔らかな擦れ",
    "takes": [
      {
        "file": "sounds/scenes/flower.wav",
        "seconds": 0.7,
        "hitAt": 0.21075,
        "sourceId": "edit:507790503f2147c73c14fb768f1f4d726313735e890dad14ebeef70eb43728c0",
        "sourceIds": [
          "soft-whoosh-3"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "761ce8f512a1a408ee8d05130a2f9032d09b4f007d9d2962bffc0922a6b9f917",
        "method": "絹の擦れを手元の小さな動きに合わせる。毎回きらめく電子音にはしない。"
      },
      {
        "file": "sounds/scenes/flower-alt.wav",
        "seconds": 0.7,
        "hitAt": 0.268271,
        "sourceId": "edit:580d402a84f1403fdd62cb7054f680353aeb170e7beaf42d22c5539e7d8733c7",
        "sourceIds": [
          "soft-whoosh-4"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "26a886c1437c33896c3aeb40e3435270bdd0c920cfb13f2893b66e47bf7da998",
        "method": "絹の擦れを手元の小さな動きに合わせる。毎回きらめく電子音にはしない。"
      }
    ]
  },
  "garden": {
    "anchorProgress": 0.59,
    "description": "じょうろから落ちる三つの水滴",
    "takes": [
      {
        "file": "sounds/scenes/garden.wav",
        "seconds": 1.23,
        "hitAt": 0.623313,
        "sourceId": "edit:da82deba7653a377c668ee8516e310f40aacdac502cf1edd314cba69a217d2aa",
        "sourceIds": [
          "soft-drop-1",
          "soft-drop-2"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "4cc30ba730d2795ddb0725e6c0580b92f919f6d68153a5b359ea03efe710e922",
        "method": "別takeの水滴を不等間隔で配置。長い注水の実録とは表記しない。"
      },
      {
        "file": "sounds/scenes/garden-alt.wav",
        "seconds": 1.23,
        "hitAt": 0.589917,
        "sourceId": "edit:dec979df1015a60a841b6055c19380937683a737e6909cd7ec6f25f8bd258d56",
        "sourceIds": [
          "soft-drop-2",
          "soft-drop-1"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "4449840afd4a2cc91056e5ca722fc88c638092983e574c142e0208c34829e450",
        "method": "別takeの水滴を不等間隔で配置。長い注水の実録とは表記しない。"
      }
    ]
  },
  "star": {
    "anchorProgress": 0.62,
    "description": "星を見つける、一度だけの小さな鈴の余韻",
    "takes": [
      {
        "file": "sounds/scenes/star.wav",
        "seconds": 1.18,
        "hitAt": 0.018833,
        "sourceId": "edit:cc50ba37e1990a47667b625b3914aaba7a2967a96b5ecba1ce11b5fe6eb4accc",
        "sourceIds": [
          "vcsl-chime-1"
        ],
        "sourcePeak": 0.268035888671875,
        "sha256": "c2de6e459fff75793f6849d4ed2ccb29e563628eb042ad459d7366e520f50de8",
        "method": "実録ハンドチャイムを単音で短く。余韻を残し、連打しない。"
      },
      {
        "file": "sounds/scenes/star-alt.wav",
        "seconds": 1.18,
        "hitAt": 0.009021,
        "sourceId": "edit:a3f9a8b4cc47c43b2a2ba718871582045a3357f0d85d9423d8502f7706c431f8",
        "sourceIds": [
          "vcsl-chime-2"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "fc613a2a82895f2df73c90924f104f5714a4eaaa6a2d82dd7b3a1f7949f8140d",
        "method": "実録ハンドチャイムを単音で短く。余韻を残し、連打しない。"
      }
    ]
  },
  "fireworks": {
    "anchorProgress": 0.4,
    "description": "遠くで一度、柔らかく開く花火のフォーリー",
    "takes": [
      {
        "file": "sounds/scenes/fireworks.wav",
        "seconds": 1.25,
        "hitAt": 0.299396,
        "sourceId": "edit:ece525c59de1ad200f2d2bdfe4312167d4c8fd7d791ce93f5097cbcddd4398fc",
        "sourceIds": [
          "soft-whoosh-1",
          "fukui-cracker-1",
          "soft-paper-3"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "09080159c5c5cfbeb19318b00fb10f8228d44fb95cc00c7657027403135c166d",
        "method": "パーティークラッカーの実録を柔らかく加工し花火に見立てる。爆発を強調しない。"
      },
      {
        "file": "sounds/scenes/fireworks-alt.wav",
        "seconds": 1.25,
        "hitAt": 0.301146,
        "sourceId": "edit:1bf771b5fd33a783d79578b6e2c26339f014583347c758b2bd633ca61068d653",
        "sourceIds": [
          "soft-whoosh-2",
          "fukui-cracker-2",
          "soft-paper-4"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "5f154d16e74dbc49f000417ef84e5a1fb025ddd3440913066203b9e00146f7c0",
        "method": "パーティークラッカーの実録を柔らかく加工し花火に見立てる。爆発を強調しない。"
      }
    ]
  },
  "shopping": {
    "anchorProgress": 0.43,
    "description": "買い物袋が一度揺れる",
    "takes": [
      {
        "file": "sounds/scenes/shopping.wav",
        "seconds": 1.1,
        "hitAt": 0.317104,
        "sourceId": "edit:5032c7368c4d552de3a499dc389f0f5ac4ca72d6ef35d0b173bf9a20fd756905",
        "sourceIds": [
          "soft-paper-1",
          "soft-whoosh-3"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "ea4ace8ca6ec41a48872817d90d1fa023222c833dee67b6c9aafc84104f9332e",
        "method": "厚手の紙と布の生成フォーリーを袋の揺れへ編集。"
      },
      {
        "file": "sounds/scenes/shopping-alt.wav",
        "seconds": 1.1,
        "hitAt": 0.264063,
        "sourceId": "edit:012d693f4db8889ec09ec675a16848d7def82962b1bf2c5ab8bb71f8e046aa8c",
        "sourceIds": [
          "soft-paper-2",
          "soft-whoosh-4"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "e0270fad00cc5a89cedb22cddc2f3c13bff0185d8650a4406bc465588682d2dd",
        "method": "厚手の紙と布の生成フォーリーを袋の揺れへ編集。"
      }
    ]
  },
  "museum": {
    "anchorProgress": 0.63,
    "description": "一歩近づき、静かに立ち止まる",
    "takes": [
      {
        "file": "sounds/scenes/museum.wav",
        "seconds": 0.68,
        "hitAt": 0.188333,
        "sourceId": "edit:dab7b680d1a85df8d941e6f275190585becb372f68c3d0eb66306c470e722de5",
        "sourceIds": [
          "sparklin-sand-step",
          "soft-whoosh-3"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "e74da6f98b127b20180b57893d1135e899f1bf33bde4e38252682a98bb3c693e",
        "method": "砂の足音を柔らかくし、衣服の擦れを添えた一歩。館内の実録とは表記しない。"
      },
      {
        "file": "sounds/scenes/museum-alt.wav",
        "seconds": 0.68,
        "hitAt": 0.078333,
        "sourceId": "edit:d5cdb335e81a3b3f35e1305bee8c228e2f1d640a924e6ddc9d7b47e9c48c283b",
        "sourceIds": [
          "sparklin-sand-step",
          "soft-whoosh-4"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "231442c0b4a8ac566cd2d80b9f1e56d385bf55cea161186cada479404566b31d",
        "method": "砂の足音を柔らかくし、衣服の擦れを添えた一歩。館内の実録とは表記しない。"
      }
    ]
  },
  "temple": {
    "anchorProgress": 0.5,
    "description": "一礼に添える、静かな実録の鈴",
    "takes": [
      {
        "file": "sounds/scenes/temple.wav",
        "seconds": 1.3,
        "hitAt": 0.012917,
        "sourceId": "edit:48b24a836450c03685bf6b04727c529173568e7c638395226fed8579e4cb2683",
        "sourceIds": [
          "vcsl-handbell-1"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "ce0eb6991dbf2e3163e06213351da3dcff9f5245b61909c6765ab1dfd62aac91",
        "method": "ネパール製ハンドベルの実録を一度だけ。実在の寺院の鐘だと主張しない。"
      },
      {
        "file": "sounds/scenes/temple-alt.wav",
        "seconds": 1.3,
        "hitAt": 0.008208,
        "sourceId": "edit:5f81268a7b95109e842e0b56c4d45615da9008b56f31039111fadaf645dba1b4",
        "sourceIds": [
          "vcsl-handbell-2"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "3cbdb1bf7cc45135b8e6419b3c434964e6ddb3090201282b4149e2d2314594e6",
        "method": "ネパール製ハンドベルの実録を一度だけ。実在の寺院の鐘だと主張しない。"
      }
    ]
  },
  "tunnel": {
    "anchorProgress": 0.58,
    "description": "低く響き、向こうへ抜ける走行音",
    "takes": [
      {
        "file": "sounds/scenes/tunnel.wav",
        "seconds": 2.3,
        "hitAt": 1.510896,
        "sourceId": "edit:283acf86165c0a6736b38db7ded039da42a9c19b7bae5ee2c7e5b37ac8d21198",
        "sourceIds": [
          "opensfx-bus"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "d9524fb946cbbf50b78cd7c38f382a67a0b1bd4c54e95280d4df43c815951c52",
        "method": "バス走行録音に小さな遅延を重ねたトンネルのフォーリー。"
      },
      {
        "file": "sounds/scenes/tunnel-alt.wav",
        "seconds": 2.3,
        "hitAt": 1.552896,
        "sourceId": "edit:ee5df0a107f3b7f7b351efd1f30fd63ef20112330e49b37898c8f554755c9534",
        "sourceIds": [
          "opensfx-bus"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "e19bc8eef711da3607dceefcb1ba8bdd0a3854b0f7c1edf99978d61651649b3b",
        "method": "バス走行録音に小さな遅延を重ねたトンネルのフォーリー。"
      }
    ]
  },
  "beach": {
    "anchorProgress": 0.49,
    "description": "水ぎわと、貝が軽く触れる音",
    "takes": [
      {
        "file": "sounds/scenes/beach.wav",
        "seconds": 1.4,
        "hitAt": 0.609083,
        "sourceId": "edit:1255c1eee2241ad7d02009038d685605793cbf2b415feb0ff3c27fdc63adb7a2",
        "sourceIds": [
          "soft-whoosh-3",
          "soft-marble-1",
          "soft-drop-1"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "92cab52266d14d4461874e943ab77486276bd2309ec35407c224454c254cfc62",
        "method": "布の空気音・陶器とビー玉・水滴を水ぎわと貝のフォーリーに編集。実際の海の録音ではない。"
      },
      {
        "file": "sounds/scenes/beach-alt.wav",
        "seconds": 1.4,
        "hitAt": 0.609438,
        "sourceId": "edit:88e5ba20ad8a87c2778e70cdbb72f002fd0f688a5d60533e69c81899922e7a08",
        "sourceIds": [
          "soft-whoosh-4",
          "soft-marble-2",
          "soft-drop-2"
        ],
        "sourcePeak": 0.319976806640625,
        "sha256": "171f759ef5e343ca7406c753c799e4dea8976a50a6882b8f321c2a19cfe163e1",
        "method": "布の空気音・陶器とビー玉・水滴を水ぎわと貝のフォーリーに編集。実際の海の録音ではない。"
      }
    ]
  }
};
