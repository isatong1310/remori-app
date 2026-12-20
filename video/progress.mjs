// 書き出しの実測値だけを、順番に残す。途中では100%にしない。
// updated_atは注文を取った印なので変えず、古い係からの更新を防ぐ。
export function renderProgress(supabase, job, log = () => {}) {
  let chain = Promise.resolve(), last = -1;
  const report = (value) => {
    if (!Number.isFinite(value)) return;
    const progress = Math.min(.99, Math.max(0, Math.floor(value * 100) / 100));
    if (progress <= last) return;
    last = progress;
    chain = chain.then(async () => {
      const { error } = await supabase.from('render_jobs').update({ progress })
        .eq('id', job.id).eq('status', 'rendering').eq('updated_at', job.claimedAt);
      if (error) log('進み具合を記録できませんでした');
    }).catch(() => log('進み具合を記録できませんでした'));
  };
  return { report, flush: () => chain };
}
