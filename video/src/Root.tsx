import { CalculateMetadataFunction, Composition, getInputProps, staticFile } from "remotion";
import { Dish } from "./Dish";
import { DishProps, DishSchema, totalFrames } from "./schema";
import { FPS, HEIGHT, WIDTH } from "./theme";

const calculateMetadata: CalculateMetadataFunction<DishProps> = ({ props }) => ({
  durationInFrames: totalFrames(props),
});

// Studio と render:sample 用の見本（本番は書き出し係が構成から props を渡す）
export const sample: DishProps = {
  title: "川井キャンプ場の旅",
  dateText: "2026.10.10 – 10.11",
  place: "川井キャンプ場",
  cover: staticFile("sample/1.jpeg"),
  scenes: [
    // 語りの背骨（第3版）：行く前（本人の言葉）→ 撮った日時の場面 → でも（想像とちがったこと）→ 山場
    { kind: "photo", src: staticFile("sample/1.jpeg"), caption: "ただのキャンプだと思ってた", durationSec: null, talked: true, beat: "before", said: true },
    // 覚えている色：本人がこの写真で「水色」と言ったので、川の水色だけが残る
    { kind: "photo", src: staticFile("sample/camp/0.jpg"), caption: "川が水色ですごくきれいだった", durationSec: null, talked: true, motif: "river", beat: "moment", said: true, color: "mizuiro", colorWord: "水色" },
    // 素材と演出（10/18）：口ぐせの「別格」を大きく＋REMORIのつっこみ／「でも、」の場面はゆっくり、あたたかい光
    { kind: "photo", src: staticFile("sample/2.jpeg"), caption: "焼きそばが別格", durationSec: null, motif: "food", beat: "moment", said: true, word: "別格", wordStyle: "big", remoriLine: "「別格」、3回目だよ", remoriMood: "happy" },
    { kind: "photo", src: staticFile("sample/1.jpeg"), caption: "釣りは全然できなかったのに、それが楽しかった", durationSec: null, beat: "turn", said: true, pace: "slow", light: "warm" },
    // 山場（会話でいちばん気持ちが動いた場面）は写真の最後。長く出て、背景にも残る
    { kind: "photo", src: staticFile("sample/3.jpeg"), caption: "向けたらすぐポーズ", durationSec: null, peak: true, talked: true, motif: "laugh" },
  ],
  closingCover: staticFile("sample/3.jpeg"),
  quote: "この時間がずっと続けばいいなと思ってた。",
  insightLabel: "高校タイムトラベラー",
  insightSentence: "「昔のノリ」で友だちと久しぶりに話せて、2日間だけ高校時代に戻っていたのかも。",
  // おわりの結び（本人の「残したい理由」。空なら決まった言葉）
  keepQuote: "あの2人だと何も考えなくていいから、素のままでいられた。",
  keepDate: "2026.10.12",
  tripColor: "mizuiro",
};

export const RemotionRoot: React.FC = () => {
  // Remotionは入力にない値をdefaultPropsで補う。見本の色や引用を古い構成へ混ぜない。
  // 入力なしのStudio/render:sampleだけは、色つきの見本をそのまま使う。
  const input = typeof window === "undefined" ? {} : getInputProps<Partial<DishProps>>();
  const defaults = Object.keys(input).length
    ? { ...sample, closingCover: null, keepQuote: "", keepDate: "", tripColor: null }
    : sample;
  return (
    <Composition
      id="Dish"
      component={Dish}
      schema={DishSchema}
      defaultProps={defaults}
      calculateMetadata={calculateMetadata}
      durationInFrames={totalFrames(sample)}
      fps={FPS}
      width={WIDTH}
      height={HEIGHT}
    />
  );
};
