-- 20261230090000_monthly_actual_expenses_square_sync の巻き戻し。
-- Square から自動で入れた行（source='square'）は消す前に rollback_backup へ退避する。定期実行と取り込み関数を外し、
-- list/save を 20261229130000 の版へ戻し、source・synced_at 列を外す。戻す前に画面を「いつ時点」表示の無い版へ戻すこと。
BEGIN;
CREATE SCHEMA IF NOT EXISTS rollback_backup;
REVOKE ALL ON SCHEMA rollback_backup FROM PUBLIC, anon, authenticated;
DO $backup$
DECLARE v_dst text := 'monthly_actual_expenses_square_backup_' || to_char(now() AT TIME ZONE 'Asia/Tokyo', 'YYYYMMDD'); v_rows bigint;
BEGIN
  IF to_regclass(format('rollback_backup.%I', v_dst)) IS NOT NULL THEN
    RAISE EXCEPTION '退避先 rollback_backup.% が既にあります。中身を確かめて別名へ移してから流し直してください', v_dst;
  END IF;
  EXECUTE format('CREATE TABLE rollback_backup.%I AS TABLE public.monthly_actual_expenses', v_dst);
  EXECUTE format('REVOKE ALL ON rollback_backup.%I FROM PUBLIC, anon, authenticated', v_dst);
  EXECUTE format('SELECT count(*) FROM rollback_backup.%I', v_dst) INTO v_rows;
  RAISE NOTICE '退避しました: public.monthly_actual_expenses → rollback_backup.% (% 行)', v_dst, v_rows;
END $backup$;

DO $$ BEGIN
  PERFORM cron.unschedule('sync-square-actuals') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'sync-square-actuals');
EXCEPTION WHEN undefined_table OR undefined_object OR undefined_function THEN NULL; END $$;
DROP FUNCTION IF EXISTS public.upsert_square_monthly_actuals(uuid, date, jsonb, timestamptz);
DELETE FROM public.monthly_actual_expenses WHERE source = 'square';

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

CREATE OR REPLACE FUNCTION public.save_monthly_actual_expenses(p_month date, p_items jsonb, p_kind text DEFAULT 'expense')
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
GRANT EXECUTE ON FUNCTION public.list_monthly_actual_expenses(date, date) TO authenticated;

ALTER TABLE public.monthly_actual_expenses DROP CONSTRAINT IF EXISTS monthly_actual_expenses_source_check;
ALTER TABLE public.monthly_actual_expenses DROP COLUMN IF EXISTS synced_at, DROP COLUMN IF EXISTS source;
COMMIT;
