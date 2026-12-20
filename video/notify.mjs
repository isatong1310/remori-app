import { createHash } from 'node:crypto';

const endpoint = 'https://exp.host/--/api/v2/push/';
const tokenHash = token => createHash('sha256').update(token).digest('hex');
const receiptFolder = '_push-receipts';
const minute = 60_000;

// DBと送信・時計・非公開の受領票置き場を入れ替え、実際の通知を送らず検証できる。
export function createVideoNotifier({ supabase, storage, fetcher = fetch, now = Date.now, log = console.log }) {
  const bucket = storage.from('dishes');
  async function post(path, body) {
    const response = await fetcher(`${endpoint}${path}`, {
      method: 'POST', signal: AbortSignal.timeout(10_000),
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(process.env.EXPO_ACCESS_TOKEN ? { Authorization: `Bearer ${process.env.EXPO_ACCESS_TOKEN}` } : {}) },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error('通知窓口への接続に失敗');
    const result = await response.json();
    if (result.errors?.length || !result.data) throw new Error('通知窓口の応答が不正');
    return result.data;
  }
  async function forget(row) {
    const { error } = await supabase.from('push_tokens').delete().eq('token', row.token).eq('owner_id', row.owner_id).eq('updated_at', row.updated_at);
    if (error) throw new Error('届かない宛先を消せませんでした');
  }
  async function notify(job) {
    try {
      const { data: memory, error: memoryError } = await supabase.from('memories').select('id, owner_id, page_id, title').eq('id', job.memory_id).maybeSingle();
      if (memoryError || !memory) return;
      const { data: tokens, error: tokenError } = await supabase.from('push_tokens').select('token, owner_id, updated_at').eq('owner_id', memory.owner_id);
      if (tokenError || !tokens?.length) return;
      // 送る前に原子的に一度だけ取る。送った返事が失われても再送しない。
      // 外部送信とDB更新は同一取引にできないので、この直後の停止では通知が欠けうる。
      const { data: claimed, error } = await supabase.from('render_jobs').update({ notified_at: new Date(now()).toISOString() })
        .eq('id', job.id).eq('memory_id', job.memory_id).eq('status', 'done').is('notified_at', null).select('id');
      if (error || !claimed?.length) return;
      const title = Array.from(memory.title?.trim() || 'この思い出').slice(0, 80).join('');
      for (let start = 0; start < tokens.length; start += 100) {
        // ログアウトや別アカウントへの移動後の宛先を、送信直前にも除く。
        const { data: current, error: readError } = await supabase.from('push_tokens').select('token, owner_id, updated_at').eq('owner_id', memory.owner_id);
        if (readError) throw new Error('通知の宛先を確かめられませんでした');
        const rows = tokens.slice(start, start + 100).filter(row => current?.some(value => value.token === row.token && value.updated_at === row.updated_at));
        if (!rows.length) continue;
        try {
          const tickets = await post('send', rows.map(row => ({
            to: row.token, title: 'REMORI', body: `${title}の動画をつくってみたよ。REMORIにさわって、見てみて。`,
            sound: 'default', channelId: 'video-ready', data: { kind: 'video-ready', pageId: memory.page_id, ownerId: memory.owner_id },
          })));
          if (!Array.isArray(tickets) || tickets.length !== rows.length) throw new Error('通知の受領票が不正');
          const receipts = [];
          for (const [index, ticket] of tickets.entries()) {
            if (ticket.status === 'error' && ticket.details?.error === 'DeviceNotRegistered') await forget(rows[index]);
            else if (ticket.status === 'ok' && typeof ticket.id === 'string') receipts.push({ id: ticket.id, hash: tokenHash(rows[index].token), updatedAt: rows[index].updated_at });
          }
          if (receipts.length) {
            // 宛先そのものはファイルにもログにも出さない。非公開の受領票は24時間後の巡回で消す。
            const path = `${receiptFolder}/${now()}-${job.id}-${start}.json`;
            const { error: saveError } = await bucket.upload(path, JSON.stringify({ sentAt: now(), memoryId: memory.id, ownerId: memory.owner_id, receipts }), { contentType: 'application/json', upsert: false });
            if (saveError) throw new Error('通知の受領票を残せませんでした');
          }
        } catch { log('完成通知の一部を送信・確認できませんでした（動画は完成済み）'); }
      }
    } catch { log('完成通知を送信・確認できませんでした（動画は完成済み）'); }
  }
  async function checkReceipts() {
    const deadline = Date.now() + 20_000;
    try {
      const { data: files, error } = await bucket.list(receiptFolder, { includeLegacy: false });
      if (error) throw new Error('受領票を読めませんでした');
      // 順番に調べ、若い受領票は15分待つ。1回の動画処理を長く塞がない。
      const due = (files ?? []).filter(file => /^\d+-[\w-]+-\d+\.json$/.test(file.name) && now() - Number(file.name.split('-')[0]) >= 15 * minute).slice(0, 20);
      for (const file of due) {
        if (Date.now() >= deadline) break;
        const path = `${receiptFolder}/${file.name}`;
        try {
          if (now() - Number(file.name.split('-')[0]) >= 24 * 60 * minute) { await bucket.purge([path]); continue; }
          const { data, error: readError } = await bucket.download(path);
          if (readError) throw new Error('受領票を読めませんでした');
          if (!data) continue;
          const saved = JSON.parse(await data.text());
          const { data: memory, error: memoryError } = await supabase.from('memories').select('id').eq('id', saved.memoryId).eq('owner_id', saved.ownerId).maybeSingle();
          if (memoryError) throw new Error('持ち主を確かめられませんでした');
          if (!memory) { await bucket.purge([path]); continue; }
          const receipts = await post('getReceipts', { ids: saved.receipts.map(receipt => receipt.id) });
          const { data: tokens, error: tokenError } = await supabase.from('push_tokens').select('token, owner_id, updated_at').eq('owner_id', saved.ownerId);
          if (tokenError) throw new Error('宛先を確かめられませんでした');
          for (const receipt of saved.receipts) {
            if (receipts[receipt.id]?.details?.error !== 'DeviceNotRegistered') continue;
            const row = tokens?.find(token => tokenHash(token.token) === receipt.hash && token.updated_at === receipt.updatedAt);
            if (row) await forget(row);
          }
          if (saved.receipts.every(receipt => receipts[receipt.id])) await bucket.purge([path]);
        } catch { log('通知の受領票は次回もう一度確かめます'); }
      }
    } catch { log('通知の受領票は次回もう一度確かめます'); }
  }
  return { notify, checkReceipts };
}
