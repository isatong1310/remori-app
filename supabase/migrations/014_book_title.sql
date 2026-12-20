-- 本の名前（表紙に出る名前）。依頼1031_03。社長 10/31「思い出の本っていう名前を自分たちで好みに変更できるようにだけしといて」
-- null＝まだ名前を変えていない（アプリは「思い出の本」と出す）。label は管理用メモなので使わない。
-- サーバーを新しくする前に、SupabaseのSQL Editorで1回だけ実行する。列を足すだけなので、今のサーバーはそのまま動く。
-- 元に戻すとき：alter table books drop column if exists title;（サーバーも前の版に戻すこと）

alter table books add column if not exists title text
  check (title is null or (char_length(title) between 1 and 12 and title = btrim(title)));
