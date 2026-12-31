-- 20261231120000 の取り消し: 公開申請の通知をやめて元の本文に戻し、内部メモ 9 件を承認済みに戻す。
-- （申請のときに入れたベルの通知・Discord の送信待ちは残す。消すなら kind / notification_type = 'booking_site_application' で探す）
BEGIN;

CREATE OR REPLACE FUNCTION public.apply_for_booking_site()
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_org_id UUID;
  v_status TEXT;
BEGIN
  -- 呼び出し元の組織を取得
  SELECT organization_id INTO v_org_id
  FROM public.users
  WHERE id = auth.uid();

  IF v_org_id IS NULL THEN
    RAISE EXCEPTION 'org_not_found: 組織に所属していません';
  END IF;

  -- 現在のステータスを確認
  SELECT booking_site_status INTO v_status
  FROM public.organizations
  WHERE id = v_org_id;

  IF v_status = 'approved' THEN
    RAISE EXCEPTION 'already_approved: 既に承認済みです';
  END IF;

  IF v_status = 'pending' THEN
    RAISE EXCEPTION 'already_pending: 既に申請中です';
  END IF;

  -- 申請中に更新
  UPDATE public.organizations
    SET booking_site_status = 'pending',
        updated_at = NOW()
  WHERE id = v_org_id;

  RETURN json_build_object('status', 'pending', 'org_id', v_org_id);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.apply_for_booking_site() TO PUBLIC, anon, authenticated, service_role;

UPDATE public.scenario_masters
   SET master_status = 'approved', updated_at = now()
 WHERE master_status = 'rejected'
   AND id IN (
     '1f1aa1ae-f80c-4ca5-871a-6d98f26a4e66',
     '122685f2-2957-4e1f-b991-112625f91769',
     '48bae2be-ded9-4ada-be09-d30b5de1d94e',
     'adb6bbbc-4dd9-45f9-80c1-281644a13b6f',
     'da86e96b-d963-40ab-9cb7-f401cd74d8d4',
     '28b73f9d-88cc-43ee-818f-9777d8056a49',
     '61f0e111-247c-4e35-a12a-44d616a5b4c4',
     'a2d1749a-4481-4886-b265-c02a1a22187f',
     '69b7f322-321d-4a11-8cc0-eae42f70d5c4'
   );

COMMIT;
