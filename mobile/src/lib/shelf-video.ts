import type { HomeBook } from './home';

export function shelfVideoState(book: HomeBook) {
  const waiting = book.pages.filter(page => page.status === 'simmering');
  if (waiting.some(page => page.renderStatus === 'queued' || page.renderStatus === 'rendering')) return '動画を作っているよ';
  if (waiting.some(page => page.renderStatus === 'failed')) return '動画づくりを確かめてね';
  if (waiting.some(page => page.renderStatus === 'done')) return '動画ができたよ';
  return null;
}
