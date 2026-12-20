// 1102_04の本を切り出した素材。縦の本文を保ち、絵の形は引き伸ばさない。
export const openBookArt = {
  paper: require('./paper.webp'), cover: require('./cover.webp'), knot: require('./knot.webp'),
  wave: require('./wave.webp'), paperWave: require('./paper-wave.webp'), ring: require('./ring.webp'),
  left: require('./edge-left.webp'), right: require('./edge-right.webp'),
  top: require('./edge-top.webp'), bottom: require('./edge-bottom.webp'),
};
export const paperColors = { paper: '#fffdf8', back: '#f3ebdc', edge: '#d2bb93', ring: '#af9468', wave: '#dcc9a6', skeleton: '#e9e2d6' };
export const bookCovers = {
  progress: require('../shelf/book-in-progress.webp'),
  complete: require('../shelf/book-complete.webp'),
};
