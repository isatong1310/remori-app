// 暗い会話の共通色。React Nativeを読み込まずにコントラストも検査できる。
export const talkColor = {
  background: '#211d1c', surface: '#332d2b', ink: '#fffefc', muted: '#d2c5bc',
  line: '#76665d', input: '#ad998c', action: '#c91e28', disabled: '#51453f', warm: '#edba85',
} as const;

// 本人の発言と、暗い面に載せる操作の文字。1つの旅の画面だけで使う。
export const tripTalkColor = { me: '#463831', accent: '#ffb2ae' } as const;
