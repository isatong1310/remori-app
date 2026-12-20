-- 2026-10-08 持ち主がREMORIに付ける呼び名（画面05）。見た目で1〜12文字（APIで確認。絵文字の合成を考えDBは40文字まで）。空なら「REMORI」と呼ぶ。ブランド名は変えない。
alter table owners add column remori_name text check (remori_name is null or char_length(remori_name) between 1 and 40);
