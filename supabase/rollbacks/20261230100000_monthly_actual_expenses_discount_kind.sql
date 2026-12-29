-- 20261230100000 の取り消し: 割引の行を消し、kind を expense / income に戻す。
BEGIN;
DELETE FROM public.monthly_actual_expenses WHERE kind = 'discount';
ALTER TABLE public.monthly_actual_expenses DROP CONSTRAINT IF EXISTS monthly_actual_expenses_kind_check;
ALTER TABLE public.monthly_actual_expenses
  ADD CONSTRAINT monthly_actual_expenses_kind_check CHECK (kind IN ('expense', 'income'));
COMMIT;
