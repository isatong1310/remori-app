// 朱は主操作。藍は記録、藤は選択・本人の確認、金は結ぶ節目。状態は文字と印も添える。
export const theme = {
  color: {
    background: '#fffefc', surface: '#ffffff', brand: '#fc1a1c',
    action: '#c91e28', pressed: '#ac1821', soft: '#fff0ee',
    ink: '#332d2b', muted: '#685d58', gold: '#c5a264',
    line: '#e5d9c9', input: '#8c7970', warm: '#f7f2ea', disabled: '#efeae4',
    indigo: '#375775', indigoSoft: '#edf2f8', wisteria: '#6b527d', wisteriaSoft: '#f3edf7', amber: '#966825', amberSoft: '#fbf1da',
  },
  space: { page: 24, gap: 18, top: 16, footer: 20 },
  size: { body: 16, caption: 12, button: 17, title: 26, largeTitle: 30, touch: 44, action: 56 },
  font: { ja: 'ZenMaruGothic_700Bold', latin: 'Nunito_800ExtraBold' },
} as const;
