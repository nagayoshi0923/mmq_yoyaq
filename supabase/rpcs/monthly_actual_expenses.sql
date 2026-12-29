-- 売上ページの実際の出金（migration 20261229090000）
-- 自組織の管理者なら組織 ID を返す（それ以外は NULL）
CREATE OR REPLACE FUNCTION public.monthly_actual_expenses_admin_org()
RETURNS uuid
LANGUAGE sql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
  SELECT CASE WHEN EXISTS (SELECT 1 FROM public.users WHERE id = auth.uid() AND role = 'admin')
    THEN public.get_user_organization_id() END
$function$;
REVOKE ALL ON FUNCTION public.monthly_actual_expenses_admin_org() FROM PUBLIC, anon, authenticated;

-- 期間に重なる月の実績を返す
CREATE OR REPLACE FUNCTION public.list_monthly_actual_expenses(p_from date, p_to date)
RETURNS TABLE (month date, category text, amount integer, note text, updated_at timestamptz)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_org uuid := public.monthly_actual_expenses_admin_org();
BEGIN
  IF v_org IS NULL THEN RAISE EXCEPTION '実際の出金を見られるのは管理者だけです' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
    SELECT e.month, e.category, e.amount, e.note, e.updated_at
    FROM public.monthly_actual_expenses e
    WHERE e.organization_id = v_org
      AND e.month BETWEEN date_trunc('month', p_from)::date AND date_trunc('month', p_to)::date
    ORDER BY e.month, e.amount DESC, e.category;
END;
$function$;

-- 1か月分をまとめて置き換える。p_items = [{"category":"家賃","amount":440000,"note":"..."}, ...]。空配列でその月を消す
CREATE OR REPLACE FUNCTION public.save_monthly_actual_expenses(p_month date, p_items jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_org uuid := public.monthly_actual_expenses_admin_org();
  v_month date := date_trunc('month', p_month)::date;
  v_count integer;
BEGIN
  IF v_org IS NULL THEN RAISE EXCEPTION '実際の出金を入れられるのは管理者だけです' USING ERRCODE = '42501'; END IF;
  IF p_month IS NULL OR jsonb_typeof(coalesce(p_items, 'null'::jsonb)) <> 'array' THEN
    RAISE EXCEPTION '月と項目の一覧が必要です' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_items) > 100 THEN RAISE EXCEPTION '項目は100件までです' USING ERRCODE = '22023'; END IF;

  DELETE FROM public.monthly_actual_expenses WHERE organization_id = v_org AND month = v_month;
  INSERT INTO public.monthly_actual_expenses (organization_id, month, category, amount, note, updated_by)
  SELECT v_org, v_month, btrim(i->>'category'), (i->>'amount')::integer, nullif(btrim(coalesce(i->>'note', '')), ''), auth.uid()
  FROM jsonb_array_elements(p_items) AS i;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN jsonb_build_object('success', true, 'month', v_month, 'count', v_count);
END;
$function$;

REVOKE ALL ON FUNCTION public.list_monthly_actual_expenses(date, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.save_monthly_actual_expenses(date, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_monthly_actual_expenses(date, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_monthly_actual_expenses(date, jsonb) TO authenticated;
