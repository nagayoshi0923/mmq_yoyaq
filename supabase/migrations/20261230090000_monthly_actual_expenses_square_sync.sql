-- 売上ページ: Square の売上・カード手数料・資金調達の返済額を自動で取り込む（2026-12-30 えいきち「はい」）。
-- monthly_actual_expenses に「出どころ」（manual=手入力 / square=Square から自動）と取り込み時刻を足す。
-- 手入力の保存（save_monthly_actual_expenses）は手入力の行だけを置き換え、Square の行と同じ項目名は入れない（二重を防ぐ）。
-- Square の行は service_role だけが呼べる upsert_square_monthly_actuals で入れる（Edge Function sync-square-actuals、1時間ごと）。
-- 戻し方: 末尾のコメントを参照。
BEGIN;

ALTER TABLE public.monthly_actual_expenses
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS synced_at timestamptz;
DO $$ BEGIN
  ALTER TABLE public.monthly_actual_expenses
    ADD CONSTRAINT monthly_actual_expenses_source_check CHECK (source IN ('manual', 'square'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DROP FUNCTION IF EXISTS public.list_monthly_actual_expenses(date, date);
CREATE FUNCTION public.list_monthly_actual_expenses(p_from date, p_to date)
RETURNS TABLE (month date, kind text, category text, amount integer, note text, updated_at timestamptz, source text, synced_at timestamptz)
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE v_org uuid := public.monthly_actual_expenses_admin_org();
BEGIN
  IF v_org IS NULL THEN RAISE EXCEPTION '実際の入出金を見られるのは管理者だけです' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
    SELECT e.month, e.kind, e.category, e.amount, e.note, e.updated_at, e.source, e.synced_at
    FROM public.monthly_actual_expenses e
    WHERE e.organization_id = v_org
      AND e.month BETWEEN date_trunc('month', p_from)::date AND date_trunc('month', p_to)::date
    ORDER BY e.month, e.kind, e.amount DESC, e.category;
END;
$function$;

-- 1か月・1種類分の「手入力の行」をまとめて置き換える。Square の行は残し、同じ項目名の手入力は入れない。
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
  v_skipped integer;
BEGIN
  IF v_org IS NULL THEN RAISE EXCEPTION '実際の入出金を入れられるのは管理者だけです' USING ERRCODE = '42501'; END IF;
  IF v_kind NOT IN ('expense', 'income') THEN RAISE EXCEPTION '種類は expense か income です' USING ERRCODE = '22023'; END IF;
  IF p_month IS NULL OR jsonb_typeof(coalesce(p_items, 'null'::jsonb)) <> 'array' THEN
    RAISE EXCEPTION '月と項目の一覧が必要です' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_items) > 100 THEN RAISE EXCEPTION '項目は100件までです' USING ERRCODE = '22023'; END IF;

  DELETE FROM public.monthly_actual_expenses
  WHERE organization_id = v_org AND month = v_month AND kind = v_kind AND source = 'manual';
  INSERT INTO public.monthly_actual_expenses (organization_id, month, kind, category, amount, note, updated_by, source)
  SELECT v_org, v_month, v_kind, btrim(i->>'category'), (i->>'amount')::integer, nullif(btrim(coalesce(i->>'note', '')), ''), auth.uid(), 'manual'
  FROM jsonb_array_elements(p_items) AS i
  ON CONFLICT (organization_id, month, kind, category) DO NOTHING;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  v_skipped := jsonb_array_length(p_items) - v_count;
  RETURN jsonb_build_object('success', true, 'month', v_month, 'kind', v_kind, 'count', v_count, 'skipped_square', v_skipped);
END;
$function$;

-- Square から自動で入れる（service_role だけ）。その月の Square の行を p_items と同じにする。
-- 同じ項目名の手入力の行があれば Square の行に置き換える（二重を防ぐ）。
CREATE OR REPLACE FUNCTION public.upsert_square_monthly_actuals(p_org uuid, p_month date, p_items jsonb, p_synced_at timestamptz DEFAULT now())
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_month date := date_trunc('month', p_month)::date;
  v_count integer;
  v_removed integer;
BEGIN
  IF p_org IS NULL OR p_month IS NULL OR jsonb_typeof(coalesce(p_items, 'null'::jsonb)) <> 'array' THEN
    RAISE EXCEPTION '組織・月・項目の一覧が必要です' USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.monthly_actual_expenses AS e (organization_id, month, kind, category, amount, note, source, synced_at, updated_at)
  SELECT p_org, v_month, i->>'kind', btrim(i->>'category'), (i->>'amount')::integer, nullif(btrim(coalesce(i->>'note', '')), ''), 'square', p_synced_at, now()
  FROM jsonb_array_elements(p_items) AS i
  ON CONFLICT (organization_id, month, kind, category) DO UPDATE
    SET amount = EXCLUDED.amount, note = EXCLUDED.note, source = 'square', synced_at = EXCLUDED.synced_at,
        updated_by = NULL, updated_at = now();
  GET DIAGNOSTICS v_count = ROW_COUNT;

  DELETE FROM public.monthly_actual_expenses e
  WHERE e.organization_id = p_org AND e.month = v_month AND e.source = 'square'
    AND NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(p_items) AS i
      WHERE i->>'kind' = e.kind AND btrim(i->>'category') = e.category
    );
  GET DIAGNOSTICS v_removed = ROW_COUNT;
  RETURN jsonb_build_object('success', true, 'month', v_month, 'count', v_count, 'removed', v_removed);
END;
$function$;

REVOKE ALL ON FUNCTION public.list_monthly_actual_expenses(date, date) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.save_monthly_actual_expenses(date, jsonb, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.upsert_square_monthly_actuals(uuid, date, jsonb, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_monthly_actual_expenses(date, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_monthly_actual_expenses(date, jsonb, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.upsert_square_monthly_actuals(uuid, date, jsonb, timestamptz) TO service_role;

-- 1時間ごと（毎時7分）に Square から取り込む。鍵（SQUARE_ACCESS_TOKEN）が無いあいだは Edge Function が何もせず終わる。
DO $$
BEGIN
  PERFORM cron.unschedule('sync-square-actuals') WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'sync-square-actuals');
  PERFORM cron.schedule(
    'sync-square-actuals',
    '7 * * * *',
    $job$
    SELECT CASE
      WHEN (SELECT value FROM public.app_config WHERE key = 'supabase_url') IS NOT NULL
       AND (SELECT value FROM public.app_config WHERE key = 'supabase_anon_key') IS NOT NULL
       AND (SELECT value FROM public.app_config WHERE key = 'trigger_secret') IS NOT NULL
      THEN net.http_post(
        url := (SELECT value FROM public.app_config WHERE key = 'supabase_url') || '/functions/v1/sync-square-actuals',
        headers := jsonb_build_object(
          'Content-Type', 'application/json',
          'Authorization', 'Bearer ' || (SELECT value FROM public.app_config WHERE key = 'supabase_anon_key'),
          'x-cron-secret', (SELECT value FROM public.app_config WHERE key = 'trigger_secret')
        ),
        body := '{}'::jsonb,
        timeout_milliseconds := 120000
      )
      ELSE NULL
    END;
    $job$
  );
EXCEPTION
  WHEN undefined_table OR undefined_object OR undefined_function THEN
    RAISE NOTICE 'ℹ️ pg_cron が利用できないため、Square 取り込みの定期実行をスキップしました';
END $$;

COMMIT;

-- 戻し方:
--   SELECT cron.unschedule('sync-square-actuals');
--   DROP FUNCTION public.upsert_square_monthly_actuals(uuid, date, jsonb, timestamptz);
--   save/list は 20261229130000 の定義を流し直す。
--   ALTER TABLE public.monthly_actual_expenses DROP COLUMN synced_at, DROP COLUMN source;
