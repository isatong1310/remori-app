import { Audio } from '@remotion/media';
import { getStaticFiles, Sequence, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import type { EditPlan, RemoriCue } from '../edit-plan.mjs';
import { sceneSoundCues, sceneSoundVolumeAt, type SceneSound } from '../scene-sounds.mjs';

function Sound({ edit, sound, from, duration }: { edit: EditPlan; sound: SceneSound; from: number; duration: number }) {
  const frame = useCurrentFrame(), { fps } = useVideoConfig();
  // 音源を途中から使う場合も、音量の判定は動画側の時刻を使う。音源側のtrim時刻を混ぜない。
  return <Audio src={staticFile(sound.file)} playbackRate={1} trimBefore={Math.round(sound.trimBefore * fps)} durationInFrames={duration}
    volume={sceneSoundVolumeAt(edit, sound, (from + frame) / fps, fps)} />;
}

// RemoriSceneのillustrated側へ入れる。読込失敗で既存本体へ戻る時は音も外れる。
export function SceneSounds({ edit, cue }: { edit: EditPlan; cue?: RemoriCue }) {
  const { fps } = useVideoConfig();
  return <>{sceneSoundCues(edit, getStaticFiles(), cue).map(sound => {
    const from = Math.round(sound.at * fps), duration = Math.round((sound.at + sound.duration) * fps) - from;
    if (duration < 1) return null;
    return <Sequence key={`${sound.activity}:${from}`} from={from} durationInFrames={duration} layout="none" name={`REMORIの音:${sound.activity}`}>
      <Sound edit={edit} sound={sound} from={from} duration={duration} />
    </Sequence>;
  })}</>;
}
