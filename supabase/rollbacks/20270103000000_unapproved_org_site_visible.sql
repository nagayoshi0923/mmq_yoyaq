-- 20270103000000 の取り消し: 承認前の店を再びお客様側のどこにも出さない形（20261209185748 の状態）に戻す。
-- 公開停止（suspended）の店は承認前（none）に戻す（戻したあとは承認前なので、どこにも出ない）。
BEGIN;

DROP TRIGGER IF EXISTS guard_booking_site_suspended ON public.organizations;
DROP FUNCTION IF EXISTS public.apply_for_booking_site_guard_suspended();
DROP FUNCTION IF EXISTS public.set_booking_site_suspended(uuid, boolean);

UPDATE public.organizations SET booking_site_status = 'none', updated_at = now() WHERE booking_site_status = 'suspended';

ALTER TABLE public.organizations DROP CONSTRAINT IF EXISTS organizations_booking_site_status_check;
ALTER TABLE public.organizations ADD CONSTRAINT organizations_booking_site_status_check
  CHECK (booking_site_status = ANY (ARRAY['none'::text, 'pending'::text, 'approved'::text]));

CREATE OR REPLACE FUNCTION public.can_show_organization_publicly(p_organization_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT coalesce(auth.role(), '') NOT IN ('anon', 'authenticated')  -- service_role・定期処理・DB 直接
    OR public.is_organization_booking_site_public(p_organization_id)
    OR (
      auth.uid() IS NOT NULL
      AND (
        (public.is_staff_or_admin() AND p_organization_id = public.get_user_organization_id())
        OR public.is_license_admin()
      )
    );
$function$;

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
  WHERE s.organization_id IN (SELECT o.id FROM public.organizations o WHERE public.can_show_organization_publicly(o.id))
  ORDER BY s.display_order NULLS LAST, s.name;
$function$;

DO $do$
DECLARE v_fn text; v_def text;
BEGIN
  FOREACH v_fn IN ARRAY ARRAY[
    'public.get_public_payment_settings',
    'public.get_public_cancellation_policy_for_context',
    'public.get_public_preparation_context',
    'public.get_public_private_booking_scenario_timing',
    'public.get_public_performance_judgment'
  ] LOOP
    SELECT pg_get_functiondef(p.oid) INTO v_def FROM pg_proc p WHERE p.oid = to_regproc(v_fn);
    EXECUTE replace(v_def, 'booking_site_status IS DISTINCT FROM ''suspended''', 'booking_site_status = ''approved''');
  END LOOP;

  IF to_regprocedure('public.get_public_feature_scenarios(uuid, uuid[], text[], text[])') IS NOT NULL THEN
    v_def := pg_get_functiondef('public.get_public_feature_scenarios(uuid, uuid[], text[], text[])'::regprocedure);
    EXECUTE replace(v_def, ' AND (CASE WHEN p_organization_id IS NULL THEN o.booking_site_status = ''approved'' ELSE o.booking_site_status IS DISTINCT FROM ''suspended'' END)', '');
  END IF;

  v_def := pg_get_functiondef('public.apply_for_booking_site()'::regprocedure);
  v_def := replace(replace(replace(v_def,
    '【MMQへの掲載申請】%s（/%s）から、MMQトップ・作品一覧への掲載の申請がありました。', '【予約サイトの公開申請】%s（/%s）から公開の申請がありました。'),
    '予約サイトを確認して、問題なければ組織管理ページで承認してください。', '組織管理ページで確認して、承認してください。'),
    '''MMQへの掲載申請''', '''予約サイトの公開申請''');
  EXECUTE replace(v_def,
    E'  IF v_status = ''suspended'' THEN\n    RAISE EXCEPTION ''suspended: この予約サイトは運営が公開を停止しています。運営にお問い合わせください'';\n  END IF;\n\n',
    '');
END
$do$;
REVOKE ALL ON FUNCTION public.apply_for_booking_site() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apply_for_booking_site() TO authenticated, service_role;

COMMIT;
