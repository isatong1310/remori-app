-- 2026-10-05 1冊の最大ページ数（6）をDBでも守る。
alter table pages add constraint pages_position_range check (position between 1 and 6);
