-- 承認前の店の予約サイトを、その店のページ（組織トップ・作品・予約）では見られるようにする（2027-01-03 えいきち決定）
--
-- これまで（20261209185748）: 承認（booking_site_status = 'approved'）前の店は、お客様側のどこにも出なかった。
-- これから:
--   - 店のページ（/{店}、作品、予約・貸切の申込）は、承認前（none / pending）でも使える。
--   - MMQ 全体の案内（MMQトップ・作品一覧・参加店舗一覧など）に載るのは承認済みの店だけ（画面側で絞る。参加店舗一覧の RPC はここで絞る）。
--   - 運営は、公序良俗に反すると判断した店を「公開停止」（suspended）にできる。公開停止の店は、これまでの承認前と同じくお客様側のどこにも出ない。
--
-- is_organization_booking_site_public（= 承認済み）は「MMQ 全体に載せてよいか」の判定としてそのまま使う。

-- 1) 状態に「公開停止」を足す
ALTER TABLE public.organizations DROP CONSTRAINT IF EXISTS organizations_booking_site_status_check;
ALTER TABLE public.organizations ADD CONSTRAINT organizations_booking_site_status_check
  CHECK (booking_site_status = ANY (ARRAY['none'::text, 'pending'::text, 'approved'::text, 'suspended'::text]));

-- 2) 店のページを見せてよいか: 稼働中で公開停止でなければよい（自組織のスタッフ・運営は公開停止でも確認できる）
CREATE OR REPLACE FUNCTION public.can_show_organization_publicly(p_organization_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT coalesce(auth.role(), '') NOT IN ('anon', 'authenticated')  -- service_role・定期処理・DB 直接
    OR EXISTS (
      SELECT 1 FROM public.organizations o
      WHERE o.id = p_organization_id
        AND o.is_active IS TRUE
        AND o.booking_site_status IS DISTINCT FROM 'suspended'
    )
    OR (
      auth.uid() IS NOT NULL
      AND (
        (public.is_staff_or_admin() AND p_organization_id = public.get_user_organization_id())
        OR public.is_license_admin()
      )
    );
$function$;

-- 3) 参加店舗一覧（MMQ 全体の案内）は承認済みの店だけ
CREATE OR REPLACE FUNCTION public.get_all_public_stores()
 RETURNS TABLE(id uuid, name text, short_name text, ownership_type text, region text, address text, display_order integer, organization_id uuid, organization_name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT
    s.id,
    s.name::TEXT,
    s.short_name::TEXT,
    s.ownership_type::TEXT,
    s.region::TEXT,
    s.address::TEXT,
    s.display_order,
    s.organization_id,
    o.name::TEXT AS organization_name
  FROM public.stores s
  LEFT JOIN public.organizations o ON s.organization_id = o.id
  WHERE s.organization_id IN (SELECT o.id FROM public.organizations o WHERE public.is_organization_booking_site_public(o.id))
  ORDER BY s.display_order NULLS LAST, s.name;
$function$;

-- 4) 店のページ・予約で使う公開 RPC の「承認済みだけ」を「公開停止でなければ」に（中身はそのまま、条件の1か所だけ置き換える）
DO $do$
DECLARE
  v_fn text;
  v_def text;
  v_new text;
BEGIN
  FOREACH v_fn IN ARRAY ARRAY[
    'public.get_public_payment_settings',
    'public.get_public_cancellation_policy_for_context',
    'public.get_public_preparation_context',
    'public.get_public_private_booking_scenario_timing',
    'public.get_public_performance_judgment'
  ] LOOP
    SELECT pg_get_functiondef(p.oid) INTO v_def
    FROM pg_proc p WHERE p.oid = to_regproc(v_fn);
    IF v_def IS NULL THEN
      RAISE EXCEPTION '% が見つからないため止めました', v_fn;
    END IF;
    v_new := replace(replace(v_def,
      'booking_site_status = ''approved''', 'booking_site_status IS DISTINCT FROM ''suspended'''),
      'booking_site_status=''approved''', 'booking_site_status IS DISTINCT FROM ''suspended''');
    IF v_new = v_def THEN
      RAISE EXCEPTION '% の定義が想定と違うため止めました', v_fn;
    END IF;
    EXECUTE v_new;
  END LOOP;
END
$do$;

-- 5) 公開停止の店は自分で申請し直して戻れない
CREATE OR REPLACE FUNCTION public.apply_for_booking_site_guard_suspended()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  IF OLD.booking_site_status = 'suspended' AND NEW.booking_site_status IS DISTINCT FROM 'suspended'
     AND coalesce(auth.role(), '') IN ('anon', 'authenticated')
     AND NOT public.is_license_admin() THEN
    RAISE EXCEPTION 'suspended: この予約サイトは運営が公開を停止しています。運営にお問い合わせください'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.apply_for_booking_site_guard_suspended() FROM PUBLIC, anon, authenticated, service_role;

CREATE OR REPLACE TRIGGER guard_booking_site_suspended
  BEFORE UPDATE OF booking_site_status ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION public.apply_for_booking_site_guard_suspended();

-- 6) 運営が公開を止める・戻す
CREATE OR REPLACE FUNCTION public.set_booking_site_suspended(p_org_id uuid, p_suspended boolean)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_status text;
BEGIN
  IF NOT public.is_license_admin() THEN
    RAISE EXCEPTION 'forbidden: ライセンス管理者のみ実行できます';
  END IF;

  SELECT booking_site_status INTO v_status FROM public.organizations WHERE id = p_org_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'org_not_found: 組織が見つかりません';
  END IF;
  IF EXISTS (SELECT 1 FROM public.organizations WHERE id = p_org_id AND is_license_manager IS TRUE) THEN
    RAISE EXCEPTION 'forbidden: 運営の組織は止められません';
  END IF;

  IF p_suspended THEN
    UPDATE public.organizations SET booking_site_status = 'suspended', updated_at = NOW() WHERE id = p_org_id;
    RETURN json_build_object('status', 'suspended', 'org_id', p_org_id);
  END IF;

  -- 戻すときは承認前（none）に戻す。MMQ 全体に載せるなら改めて承認する
  IF v_status = 'suspended' THEN
    UPDATE public.organizations SET booking_site_status = 'none', updated_at = NOW() WHERE id = p_org_id;
  END IF;
  RETURN json_build_object('status', CASE WHEN v_status = 'suspended' THEN 'none' ELSE v_status END, 'org_id', p_org_id);
END;
$function$;

REVOKE ALL ON FUNCTION public.set_booking_site_suspended(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_booking_site_suspended(uuid, boolean) TO authenticated, service_role;

-- 7) 申請: 公開停止中は申請できない（トリガーでも止まるが、分かる言葉で返す）
DO $do$
DECLARE v_def text; v_new text;
BEGIN
  v_def := pg_get_functiondef('public.apply_for_booking_site()'::regprocedure);
  v_new := replace(v_def,
    E'  IF v_status = ''pending'' THEN',
    E'  IF v_status = ''suspended'' THEN\n    RAISE EXCEPTION ''suspended: この予約サイトは運営が公開を停止しています。運営にお問い合わせください'';\n  END IF;\n\n  IF v_status = ''pending'' THEN');
  IF v_new = v_def THEN
    RAISE EXCEPTION 'apply_for_booking_site の定義が想定と違うため止めました';
  END IF;
  EXECUTE v_new;
END
$do$;
REVOKE ALL ON FUNCTION public.apply_for_booking_site() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apply_for_booking_site() TO authenticated, service_role;

-- 8) 特集の作品: 店を決めない（MMQ 全体の特集）は承認済みの店だけ、店の特集は公開停止でなければ
--    （これまでは承認を見ていなかった）
DO $do$
DECLARE v_def text; v_new text;
BEGIN
  -- 特集（ブログ）の関数は main 側の変更で作られる。まだ無い DB（staging の再現など）では何もしない
  IF to_regprocedure('public.get_public_feature_scenarios(uuid, uuid[], text[], text[])') IS NULL THEN
    RAISE NOTICE 'get_public_feature_scenarios が無いので特集の絞り込みは飛ばします';
    RETURN;
  END IF;
  v_def := pg_get_functiondef('public.get_public_feature_scenarios(uuid, uuid[], text[], text[])'::regprocedure);
  IF (length(v_def) - length(replace(v_def, 'coalesce(o.is_active, true) = true', ''))) / length('coalesce(o.is_active, true) = true') <> 1 THEN
    RAISE EXCEPTION 'get_public_feature_scenarios の定義が想定と違うため止めました';
  END IF;
  v_new := replace(v_def, 'coalesce(o.is_active, true) = true',
    'coalesce(o.is_active, true) = true AND (CASE WHEN p_organization_id IS NULL THEN o.booking_site_status = ''approved'' ELSE o.booking_site_status IS DISTINCT FROM ''suspended'' END)');
  EXECUTE v_new;
END
$do$;

-- 9) 申請は「MMQ全体への掲載」の申請になったので、運営への通知の文言を合わせる
DO $do$
DECLARE v_def text; v_new text;
BEGIN
  v_def := pg_get_functiondef('public.apply_for_booking_site()'::regprocedure);
  v_new := replace(replace(replace(v_def,
    '【予約サイトの公開申請】%s（/%s）から公開の申請がありました。', '【MMQへの掲載申請】%s（/%s）から、MMQトップ・作品一覧への掲載の申請がありました。'),
    '組織管理ページで確認して、承認してください。', '予約サイトを確認して、問題なければ組織管理ページで承認してください。'),
    '''予約サイトの公開申請''', '''MMQへの掲載申請''');
  IF v_new = v_def THEN
    RAISE EXCEPTION 'apply_for_booking_site の文言が想定と違うため止めました';
  END IF;
  EXECUTE v_new;
END
$do$;
REVOKE ALL ON FUNCTION public.apply_for_booking_site() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apply_for_booking_site() TO authenticated, service_role;
