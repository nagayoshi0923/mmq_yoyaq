-- 売上ページ: 実際の入金も月ごと・項目別に入れられるようにする（2026-12-29 えいきち「入金も」）。
-- monthly_actual_expenses に kind（expense=出金 / income=入金）を足し、一意を (組織, 月, 種類, 項目) にする。
-- RPC は種類を受け取り・返す。既存の行はすべて出金（expense）として残る。
BEGIN;

ALTER TABLE public.monthly_actual_expenses
  ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'expense';
DO $$ BEGIN
  ALTER TABLE public.monthly_actual_expenses
    ADD CONSTRAINT monthly_actual_expenses_kind_check CHECK (kind IN ('expense', 'income'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
ALTER TABLE public.monthly_actual_expenses
  DROP CONSTRAINT IF EXISTS monthly_actual_expenses_organization_id_month_category_key;
DO $$ BEGIN
  ALTER TABLE public.monthly_actual_expenses
    ADD CONSTRAINT monthly_actual_expenses_org_month_kind_category_key UNIQUE (organization_id, month, kind, category);
EXCEPTION WHEN duplicate_object OR duplicate_table THEN NULL; END $$;

DROP FUNCTION IF EXISTS public.list_monthly_actual_expenses(date, date);
CREATE FUNCTION public.list_monthly_actual_expenses(p_from date, p_to date)
RETURNS TABLE (month date, kind text, category text, amount integer, note text, updated_at timestamptz)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_org uuid := public.monthly_actual_expenses_admin_org();
BEGIN
  IF v_org IS NULL THEN RAISE EXCEPTION '実際の入出金を見られるのは管理者だけです' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
    SELECT e.month, e.kind, e.category, e.amount, e.note, e.updated_at
    FROM public.monthly_actual_expenses e
    WHERE e.organization_id = v_org
      AND e.month BETWEEN date_trunc('month', p_from)::date AND date_trunc('month', p_to)::date
    ORDER BY e.month, e.kind, e.amount DESC, e.category;
END;
$function$;

-- 1か月・1種類分をまとめて置き換える（空配列でその月のその種類を消す）
DROP FUNCTION IF EXISTS public.save_monthly_actual_expenses(date, jsonb);
CREATE FUNCTION public.save_monthly_actual_expenses(p_month date, p_items jsonb, p_kind text DEFAULT 'expense')
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_org uuid := public.monthly_actual_expenses_admin_org();
  v_month date := date_trunc('month', p_month)::date;
  v_kind text := coalesce(p_kind, 'expense');
  v_count integer;
BEGIN
  IF v_org IS NULL THEN RAISE EXCEPTION '実際の入出金を入れられるのは管理者だけです' USING ERRCODE = '42501'; END IF;
  IF v_kind NOT IN ('expense', 'income') THEN RAISE EXCEPTION '種類は expense か income です' USING ERRCODE = '22023'; END IF;
  IF p_month IS NULL OR jsonb_typeof(coalesce(p_items, 'null'::jsonb)) <> 'array' THEN
    RAISE EXCEPTION '月と項目の一覧が必要です' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_items) > 100 THEN RAISE EXCEPTION '項目は100件までです' USING ERRCODE = '22023'; END IF;

  DELETE FROM public.monthly_actual_expenses WHERE organization_id = v_org AND month = v_month AND kind = v_kind;
  INSERT INTO public.monthly_actual_expenses (organization_id, month, kind, category, amount, note, updated_by)
  SELECT v_org, v_month, v_kind, btrim(i->>'category'), (i->>'amount')::integer, nullif(btrim(coalesce(i->>'note', '')), ''), auth.uid()
  FROM jsonb_array_elements(p_items) AS i;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN jsonb_build_object('success', true, 'month', v_month, 'kind', v_kind, 'count', v_count);
END;
$function$;

REVOKE ALL ON FUNCTION public.list_monthly_actual_expenses(date, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.save_monthly_actual_expenses(date, jsonb, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_monthly_actual_expenses(date, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_monthly_actual_expenses(date, jsonb, text) TO authenticated;

COMMIT;
