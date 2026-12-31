-- 店舗の新規登録でつまずく点の直し（2026-12-31 調査）
--
-- 1) 予約サイトの公開申請を運営に知らせる
--    これまで: apply_for_booking_site は状態を pending にするだけで、運営は組織管理ページを開かない限り気づけなかった。
--    これから: 申請した時点で
--      - 運営組織（is_license_manager = true）の管理者のベルに通知を1件ずつ入れる
--      - 運営組織の「開催・中止通知」の Discord チャンネル（organization_settings.discord_business_channel_id）へ 1 通積む
--        （送信先が未設定なら積まない。確認サイトは未設定のため Discord へは飛ばない）
--    申請そのものは、通知に失敗しても成功させる（通知のせいで申請できない、を避ける）。
--
-- 2) 共通マスタに承認済みで残っていたクインズワルツの内部メモ 9 件を「却下」にする
--    （他店の「マスタから追加」の先頭に並んでいた。どの組織も使っておらず公演も 0 件＝本番 2026-12-31 確認）
--    戻すときは同じ id を master_status = 'approved' に戻す。

CREATE OR REPLACE FUNCTION public.apply_for_booking_site()
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_org_id UUID;
  v_status TEXT;
  v_org_name TEXT;
  v_org_slug TEXT;
  v_store_count INTEGER;
  v_scenario_count INTEGER;
  v_event_count INTEGER;
  v_manager RECORD;
  v_channel TEXT;
  v_message TEXT;
BEGIN
  -- 呼び出し元の組織を取得
  SELECT organization_id INTO v_org_id
  FROM public.users
  WHERE id = auth.uid();

  IF v_org_id IS NULL THEN
    RAISE EXCEPTION 'org_not_found: 組織に所属していません';
  END IF;

  -- 現在のステータスを確認
  SELECT booking_site_status, name, slug INTO v_status, v_org_name, v_org_slug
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

  -- 運営への通知（失敗しても申請は成功させる）
  BEGIN
    SELECT count(*) INTO v_store_count FROM public.stores
     WHERE organization_id = v_org_id AND COALESCE(is_temporary, false) = false;
    SELECT count(*) INTO v_scenario_count FROM public.organization_scenarios
     WHERE organization_id = v_org_id;
    SELECT count(*) INTO v_event_count FROM public.schedule_events
     WHERE organization_id = v_org_id AND date >= CURRENT_DATE AND COALESCE(is_cancelled, false) = false;

    v_message := format(
      '【予約サイトの公開申請】%s（/%s）から公開の申請がありました。店舗 %s・作品 %s・今後の公演 %s。組織管理ページで確認して、承認してください。',
      v_org_name, v_org_slug, v_store_count, v_scenario_count, v_event_count
    );

    FOR v_manager IN
      SELECT o.id AS organization_id, o.slug
      FROM public.organizations o
      WHERE o.is_license_manager IS TRUE AND o.is_active IS TRUE AND o.id <> v_org_id
    LOOP
      INSERT INTO public.user_notifications(user_id, organization_id, type, title, message, link, metadata)
      SELECT u.id, v_manager.organization_id, 'system', '予約サイトの公開申請', v_message,
             '/' || v_manager.slug || '/organizations',
             jsonb_build_object('kind', 'booking_site_application', 'applicant_organization_id', v_org_id)
      FROM public.users u
      WHERE u.organization_id = v_manager.organization_id
        AND u.role IN ('admin', 'license_admin');

      SELECT s.discord_business_channel_id INTO v_channel
      FROM public.organization_settings s
      WHERE s.organization_id = v_manager.organization_id;

      IF v_channel IS NOT NULL AND v_channel ~ '^[0-9]+$' THEN
        INSERT INTO public.discord_notification_queue(
          organization_id, webhook_url, message_payload, notification_type,
          reference_id, dedupe_key, max_retries, next_retry_at
        ) VALUES (
          v_manager.organization_id,
          'https://discord.com/api/v10/channels/' || v_channel || '/messages',
          jsonb_build_object('content', v_message, 'allowed_mentions', jsonb_build_object('parse', '[]'::jsonb)),
          'booking_site_application',
          v_org_id,
          'booking_site_application:' || v_org_id::text || ':' || to_char(clock_timestamp(), 'YYYYMMDDHH24MISS'),
          3,
          now()
        ) ON CONFLICT DO NOTHING;
      END IF;
    END LOOP;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'apply_for_booking_site: 運営への通知を積めませんでした (%)', SQLERRM;
  END;

  RETURN json_build_object('status', 'pending', 'org_id', v_org_id);
END;
$function$;

REVOKE ALL ON FUNCTION public.apply_for_booking_site() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apply_for_booking_site() TO authenticated, service_role;

-- 2) 内部メモ 9 件（題名が括弧で始まる、どこからも使われていないもの）
UPDATE public.scenario_masters
   SET master_status = 'rejected', updated_at = now()
 WHERE master_status = 'approved'
   AND id IN (
     '1f1aa1ae-f80c-4ca5-871a-6d98f26a4e66', -- (ソラ朝大久保机分解→引き渡し）
     '122685f2-2957-4e1f-b991-112625f91769', -- （貸）古鐘
     '48bae2be-ded9-4ada-be09-d30b5de1d94e', -- （貸）Bright 14.5-18.5
     'adb6bbbc-4dd9-45f9-80c1-281644a13b6f', -- （16-18)あき
     'da86e96b-d963-40ab-9cb7-f401cd74d8d4', -- （募）クラウンの館
     '28b73f9d-88cc-43ee-818f-9777d8056a49', -- (募）古鐘
     '61f0e111-247c-4e35-a12a-44d616a5b4c4', -- （9-12)
     'a2d1749a-4481-4886-b265-c02a1a22187f', -- （貸）クラウンの館
     '69b7f322-321d-4a11-8cc0-eae42f70d5c4'  -- （募）純白の悪意
   )
   AND NOT EXISTS (SELECT 1 FROM public.organization_scenarios os WHERE os.scenario_master_id = scenario_masters.id);
