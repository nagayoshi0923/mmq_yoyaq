-- 20261229090000_monthly_actual_expenses の巻き戻し。
-- RPC と表を消す。入力済みの実績は消す前に rollback_backup へ退避する（監査 R5）。
-- 戻す前に画面を旧版（売上ページに「実際の出金」欄が無い版）へ戻すこと。新しい画面のままだと欄の読み込みが失敗する（ほかの集計は動く）。
BEGIN;
CREATE SCHEMA IF NOT EXISTS rollback_backup;
REVOKE ALL ON SCHEMA rollback_backup FROM PUBLIC, anon, authenticated;
DO $backup$
DECLARE v_dst text := 'monthly_actual_expenses_backup_' || to_char(now() AT TIME ZONE 'Asia/Tokyo', 'YYYYMMDD'); v_rows bigint;
BEGIN
  IF to_regclass('public.monthly_actual_expenses') IS NULL THEN RETURN; END IF;
  IF to_regclass(format('rollback_backup.%I', v_dst)) IS NOT NULL THEN
    RAISE EXCEPTION '退避先 rollback_backup.% が既にあります。中身を確かめて別名へ移してから流し直してください', v_dst;
  END IF;
  EXECUTE format('CREATE TABLE rollback_backup.%I AS TABLE public.monthly_actual_expenses', v_dst);
  EXECUTE format('REVOKE ALL ON rollback_backup.%I FROM PUBLIC, anon, authenticated', v_dst);
  EXECUTE format('SELECT count(*) FROM rollback_backup.%I', v_dst) INTO v_rows;
  RAISE NOTICE '退避しました: public.monthly_actual_expenses → rollback_backup.% (% 行)', v_dst, v_rows;
END $backup$;
DROP FUNCTION IF EXISTS public.save_monthly_actual_expenses(date, jsonb);
DROP FUNCTION IF EXISTS public.list_monthly_actual_expenses(date, date);
DROP FUNCTION IF EXISTS public.monthly_actual_expenses_admin_org();
DROP TABLE IF EXISTS public.monthly_actual_expenses;
COMMIT;
