// 同じ写真の文章ページは1回の登場として描く。旧JSONの時刻・原文は書き換えない。
export function visualShots(shots) {
  return shots.reduce((runs, shot) => {
    const previous = runs.at(-1);
    const sameImage = previous?.kind === shot.kind && (shot.kind === 'photo' || (shot.kind === 'freeze' && previous.freezeAt === shot.freezeAt));
    if (previous && sameImage && previous.presentation === shot.presentation && previous.mediaId === shot.mediaId && previous.caption === shot.caption && previous.captionKind === shot.captionKind && Math.abs(previous.at + previous.duration - shot.at) < .04) {
      previous.duration = Math.round((previous.duration + shot.duration) * 30) / 30;
    } else runs.push({ ...shot });
    return runs;
  }, []);
}

// shot分割だけを画面切替と数えない。動画→同素材の静止も連続して見せた時間に含める。
export function mediaRuns(shots) {
  return shots.reduce((runs, shot) => {
    const previous = runs.at(-1);
    if (previous?.mediaId === shot.mediaId && Math.abs(previous.at + previous.duration - shot.at) < .04) previous.duration = Math.round((previous.duration + shot.duration) * 30) / 30;
    else runs.push({ mediaId: shot.mediaId, at: shot.at, duration: shot.duration });
    return runs;
  }, []);
}
