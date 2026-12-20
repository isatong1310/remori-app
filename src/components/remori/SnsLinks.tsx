// REMORIの公式SNS（10/23 社長「それぞれアイコンとかタップしたら、このリンク飛べるように」）。アイコンは1色の線（文字の色に合わせる）
const SNS = [
  {
    name: "TikTok",
    href: "https://www.tiktok.com/@remori.jp",
    icon: <path d="M16.6 3c.4 2.3 1.9 3.9 4.2 4.1v3.1c-1.5 0-3-.5-4.2-1.3v6.4a5.9 5.9 0 1 1-5.9-5.9h.6v3.2h-.6a2.7 2.7 0 1 0 2.7 2.7V3h3.2z" fill="currentColor" />,
  },
  {
    name: "YouTube",
    href: "https://www.youtube.com/@remori-jp",
    icon: (
      <>
        <rect x="2.5" y="5.5" width="19" height="13" rx="4" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <path d="M10 9.2v5.6l4.8-2.8z" fill="currentColor" />
      </>
    ),
  },
  {
    name: "Instagram",
    href: "https://www.instagram.com/remori.jp/",
    icon: (
      <>
        <rect x="3.5" y="3.5" width="17" height="17" rx="5" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <circle cx="17.2" cy="6.8" r="1.2" fill="currentColor" />
      </>
    ),
  },
];

export function SnsLinks({ label }: { label?: string }) {
  return (
    <div className="r-sns">
      {label && <p className="r-sns-label">{label}</p>}
      <ul className="r-sns-list">
        {SNS.map((s) => (
          <li key={s.name}>
            <a href={s.href} target="_blank" rel="noopener noreferrer" aria-label={`REMORIの${s.name}（新しいタブで開く）`}>
              <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden focusable="false">
                {s.icon}
              </svg>
              <span>{s.name}</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
