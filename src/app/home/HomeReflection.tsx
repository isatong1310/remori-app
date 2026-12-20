import { dotDate } from "@/components/remori/ui";
import type { ReflectionView } from "@/lib/reflection";
import styles from "./home.module.css";

export function HomeReflection({ reflection, tripCount }: { reflection: ReflectionView | null; tripCount: number }) {
  const hasNote = !!reflection && (reflection.tendencies.length > 0 || reflection.changes.length > 0);
  return (
    <section className={styles.reflection} aria-labelledby="reflection-title">
      <h2 id="reflection-title" tabIndex={-1}>ぼくが覚えていること</h2>
      {!reflection ? (
        <p>いまは、覚えていることを読み込めなかったよ。時間をおいて、もう一度開いてね。</p>
      ) : (
        <>
          {hasNote ? (
            <>
              {reflection.tendencies.length > 0 && <div className={styles.note}>
                <h3>くり返し見えてきたこと</h3>
                <ul>{reflection.tendencies.map((t, i) => <li key={i}>
                  <p>{t.text}</p>
                  <p className={styles.evidence}>この旅から：{t.trips.map((name) => `「${name}」`).join("、")}</p>
                </li>)}</ul>
              </div>}
              {reflection.changes.length > 0 && <div className={styles.note}>
                <h3>変わってきたこと</h3>
                <ul>{reflection.changes.map((change, i) => <li key={i}><p>{change}</p></li>)}</ul>
              </div>}
            </>
          ) : (
            <p>{tripCount < 2
              ? "旅が2つになると、くり返し出てくることが見えてくるよ。"
              : "旅を振り返って、きみが確かめたことから、くり返し出てくることを見つけていくよ。"}</p>
          )}
          {reflection.trips.length > 0 ? (
            <div className={styles.timeline}>
              <h3>旅ごとの、きみ</h3>
              <ol>{reflection.trips.map((trip) => <li key={trip.id}>
                {trip.startDate && <time dateTime={trip.startDate} className="latin">{dotDate(trip.startDate)}</time>}
                <h4>{trip.title}</h4>
                <p>{trip.text}</p>
                <span className={styles.reaction}>{trip.revised ? "きみの言い直し" : trip.reaction === "yes" ? "合ってる、と確かめたこと" : "ちょっと違う、と答えたこと"}</span>
              </li>)}</ol>
            </div>
          ) : <p className={styles.evidence}>旅の振り返りで「この旅のあなた」を確かめると、ここに並ぶよ。</p>}
        </>
      )}
    </section>
  );
}
