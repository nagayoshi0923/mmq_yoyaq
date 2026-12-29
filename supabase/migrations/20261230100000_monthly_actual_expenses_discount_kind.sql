-- 売上ページ: Square で使われた割引（クラファン5,000円券・ポイントカード1,000円券など）を月ごとに残す（2026-12-30 えいきち）。
-- kind に discount（入金からすでに引かれた割引。合計・利益には足さない）を足す。入れるのは Square の自動取り込みだけ。
BEGIN;
ALTER TABLE public.monthly_actual_expenses DROP CONSTRAINT IF EXISTS monthly_actual_expenses_kind_check;
ALTER TABLE public.monthly_actual_expenses
  ADD CONSTRAINT monthly_actual_expenses_kind_check CHECK (kind IN ('expense', 'income', 'discount'));
COMMIT;
