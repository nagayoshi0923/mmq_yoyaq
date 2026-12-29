-- 月ごとの実際の入金・出金（項目別）。migration 20261229090000・20261229130000（kind）
-- 読み書きは supabase/rpcs/monthly_actual_expenses.sql の RPC だけ（組織の管理者のみ）。表への直接権限なし。
CREATE TABLE IF NOT EXISTS public.monthly_actual_expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  month date NOT NULL CHECK (month = date_trunc('month', month)::date),
  kind text NOT NULL DEFAULT 'expense' CONSTRAINT monthly_actual_expenses_kind_check CHECK (kind IN ('expense', 'income')),
  category text NOT NULL CHECK (length(btrim(category)) BETWEEN 1 AND 60),
  amount integer NOT NULL CHECK (amount >= 0),
  note text CHECK (note IS NULL OR length(note) <= 500),
  updated_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT monthly_actual_expenses_org_month_kind_category_key UNIQUE (organization_id, month, kind, category)
);
ALTER TABLE public.monthly_actual_expenses ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.monthly_actual_expenses FROM PUBLIC, anon, authenticated;
