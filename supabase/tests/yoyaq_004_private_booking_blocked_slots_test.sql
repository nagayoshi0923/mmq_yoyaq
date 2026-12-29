-- YOYAQ-004: 募集停止枠の貸切申請・承認ガード回帰テスト
-- migration適用済みの使い捨てlocal DB専用。staging/prodでは実行しない。
\set ON_ERROR_STOP on

BEGIN;

-- 候補日は今日（日本時間）から動く相対日にする（2026-12-29）。
-- 以前は 2027-01-10〜15 の固定日で、締切（PRIVATE_BOOKING_DEADLINE_PASSED）を過ぎた 12/28 から必ず落ちていた。
-- 本文の日付は読みやすさのため 2027-01-10〜15 のまま書き、pg_temp.d / pg_temp.s で
-- 「今日から30日後以降で、2027-01-10 と同じ曜日」を起点に、同じ週数だけずらして使う（曜日は変わらない）。
SELECT set_config(
  'yoyaq_test.shift_days',
  (ceil((((CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Tokyo')::DATE + 30) - DATE '2027-01-10') / 7.0)::INTEGER * 7)::TEXT,
  FALSE
);

-- 日付1つ（'2027-01-10' など）をずらした日付にする
CREATE FUNCTION pg_temp.d(p_date TEXT) RETURNS DATE LANGUAGE sql STABLE AS $f$
  SELECT p_date::DATE + current_setting('yoyaq_test.shift_days')::INTEGER
$f$;

-- 文字列（JSON など）の中の 2027-01-10〜15 をすべてずらす
CREATE FUNCTION pg_temp.s(p_text TEXT) RETURNS TEXT LANGUAGE plpgsql STABLE AS $f$
DECLARE v_out TEXT := p_text; v_day INTEGER;
BEGIN
  FOR v_day IN 10..15 LOOP
    v_out := replace(v_out, '2027-01-' || v_day, '@@' || to_char(pg_temp.d('2027-01-' || v_day), 'YYYY-MM-DD') || '@@');
  END LOOP;
  RETURN replace(v_out, '@@', '');
END
$f$;

INSERT INTO public.organizations (id, name, slug, plan, is_active)
VALUES
  ('14000000-0000-0000-0000-000000000001', 'YOYAQ-004 org A', 'yoyaq-004-org-a', 'pro', TRUE),
  ('14000000-0000-0000-0000-000000000002', 'YOYAQ-004 org B', 'yoyaq-004-org-b', 'pro', TRUE);

INSERT INTO auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, created_at, updated_at, confirmation_token, recovery_token
)
VALUES
  (
    '64000000-0000-0000-0000-000000000001',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'yoyaq-004-admin-a@example.invalid', '',
    clock_timestamp(), clock_timestamp(), clock_timestamp(), '', ''
  ),
  (
    '64000000-0000-0000-0000-000000000002',
    '00000000-0000-0000-0000-000000000000',
    'authenticated', 'authenticated', 'yoyaq-004-admin-b@example.invalid', '',
    clock_timestamp(), clock_timestamp(), clock_timestamp(), '', ''
  );

INSERT INTO public.users (
  id, email, role, organization_id, created_at, updated_at
)
VALUES
  (
    '64000000-0000-0000-0000-000000000001',
    'yoyaq-004-admin-a@example.invalid',
    'admin',
    '14000000-0000-0000-0000-000000000001',
    clock_timestamp(),
    clock_timestamp()
  ),
  (
    '64000000-0000-0000-0000-000000000002',
    'yoyaq-004-admin-b@example.invalid',
    'admin',
    '14000000-0000-0000-0000-000000000002',
    clock_timestamp(),
    clock_timestamp()
  )
-- auth.users への追加で public.users が自動で作られるため、役割と組織を上書きする
ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email, role = EXCLUDED.role, organization_id = EXCLUDED.organization_id;

INSERT INTO public.customers (
  id, user_id, name, email, organization_id
)
VALUES
  (
    '84000000-0000-0000-0000-000000000001',
    '64000000-0000-0000-0000-000000000001',
    'YOYAQ-004 customer A',
    'yoyaq-004-customer-a@example.invalid',
    '14000000-0000-0000-0000-000000000001'
  ),
  (
    '84000000-0000-0000-0000-000000000002',
    '64000000-0000-0000-0000-000000000002',
    'YOYAQ-004 customer B',
    'yoyaq-004-customer-b@example.invalid',
    '14000000-0000-0000-0000-000000000002'
  );

INSERT INTO public.stores (
  id, name, short_name, organization_id, status, display_order
)
VALUES
  ('24000000-0000-0000-0000-000000000001', 'YOYAQ-004 store A1', '004-A1', '14000000-0000-0000-0000-000000000001', 'active', 1),
  ('24000000-0000-0000-0000-000000000002', 'YOYAQ-004 store A2', '004-A2', '14000000-0000-0000-0000-000000000001', 'active', 2),
  ('24000000-0000-0000-0000-000000000003', 'YOYAQ-004 inactive A3', '004-A3', '14000000-0000-0000-0000-000000000001', 'closed', 3),
  ('24000000-0000-0000-0000-000000000004', 'YOYAQ-004 store B1', '004-B1', '14000000-0000-0000-0000-000000000002', 'active', 1);

INSERT INTO public.scenario_masters (
  id, title, official_duration, master_status
)
VALUES (
  '34000000-0000-0000-0000-000000000001',
  'YOYAQ-004 scenario',
  240,
  'approved'
);

INSERT INTO public.organization_scenarios (
  id, organization_id, scenario_master_id, participation_fee, org_status
)
VALUES
  (
    '44000000-0000-0000-0000-000000000001',
    '14000000-0000-0000-0000-000000000001',
    '34000000-0000-0000-0000-000000000001',
    4000,
    'available'
  ),
  -- グループ B（組織 B）の候補日の締切判定に、組織 B の作品設定が要る
  (
    '44000000-0000-0000-0000-000000000002',
    '14000000-0000-0000-0000-000000000002',
    '34000000-0000-0000-0000-000000000001',
    4000,
    'available'
  );

INSERT INTO public.private_groups (
  id, organization_id, scenario_master_id, organizer_id, name, invite_code,
  status, target_participant_count, preferred_store_ids
)
VALUES
  (
    '94000000-0000-0000-0000-000000000001',
    '14000000-0000-0000-0000-000000000001',
    '34000000-0000-0000-0000-000000000001',
    '64000000-0000-0000-0000-000000000001',
    'YOYAQ-004 group A',
    '004GRPA1',
    'gathering',
    4,
    ARRAY[
      '24000000-0000-0000-0000-000000000001'::UUID,
      '24000000-0000-0000-0000-000000000002'::UUID
    ]
  ),
  (
    '94000000-0000-0000-0000-000000000002',
    '14000000-0000-0000-0000-000000000002',
    '34000000-0000-0000-0000-000000000001',
    '64000000-0000-0000-0000-000000000002',
    'YOYAQ-004 group B',
    '004GRPB1',
    'gathering',
    4,
    ARRAY['24000000-0000-0000-0000-000000000004'::UUID]
  );

-- 店舗の営業設定（毎日 09:00〜23:00・朝昼夜の標準 10:00／13:00／18:00）。申込（create_private_booking_request）も
-- 候補の追加と同じ検査（private_booking_assert_candidate）を通すため、営業設定の無い 2 店舗だと営業時間外になる（2026-10-20）。
INSERT INTO public.business_hours_settings (organization_id, store_id, opening_hours)
SELECT s.organization_id, s.id, (
  SELECT jsonb_object_agg(d, jsonb_build_object(
    'is_open', true, 'open_time', '09:00', 'close_time', '23:00',
    'available_slots', '["morning","afternoon","evening"]'::jsonb,
    'slot_start_times', '{"morning":"10:00","afternoon":"13:00","evening":"18:00"}'::jsonb))
  FROM unnest(ARRAY['monday','tuesday','wednesday','thursday','friday','saturday','sunday']) d)
FROM public.stores s
WHERE s.id IN (
  '24000000-0000-0000-0000-000000000001',
  '24000000-0000-0000-0000-000000000002',
  '24000000-0000-0000-0000-000000000004'
);

INSERT INTO public.private_group_candidate_dates (
  id, group_id, date, time_slot, start_time, end_time, order_num, status
)
VALUES
  (
    '95000000-0000-0000-0000-000000000001',
    '94000000-0000-0000-0000-000000000001',
    pg_temp.d('2027-01-10'), '午後', '13:00', '17:00', 1, 'active'
  ),
  (
    '95000000-0000-0000-0000-000000000002',
    '94000000-0000-0000-0000-000000000001',
    pg_temp.d('2027-01-11'), '午前', '10:00', '14:00', 2, 'active'
  ),
  (
    '95000000-0000-0000-0000-000000000003',
    '94000000-0000-0000-0000-000000000001',
    pg_temp.d('2027-01-12'), '午後', '13:00', '17:00', 3, 'active'
  ),
  (
    '95000000-0000-0000-0000-000000000004',
    '94000000-0000-0000-0000-000000000001',
    pg_temp.d('2027-01-13'), '夜間', '18:00', '22:00', 4, 'active'
  ),
  (
    '95000000-0000-0000-0000-000000000005',
    '94000000-0000-0000-0000-000000000001',
    pg_temp.d('2027-01-14'), '午前', '10:00', '14:00', 5, 'active'
  ),
  (
    '95000000-0000-0000-0000-000000000006',
    '94000000-0000-0000-0000-000000000002',
    pg_temp.d('2027-01-15'), '午後', '13:00', '17:00', 1, 'active'
  );

INSERT INTO public.staff (
  id, name, role, status, organization_id, user_id
)
VALUES (
  '74000000-0000-0000-0000-000000000001',
  'YOYAQ-004 GM',
  ARRAY['staff'],
  'active',
  '14000000-0000-0000-0000-000000000001',
  '64000000-0000-0000-0000-000000000001'
);

SELECT set_config(
  'request.jwt.claims',
  '{"sub":"64000000-0000-0000-0000-000000000001","role":"authenticated"}',
  true
);
SELECT set_config(
  'request.jwt.claim.sub',
  '64000000-0000-0000-0000-000000000001',
  true
);

INSERT INTO public.schedule_blocked_slots (
  organization_id, date, store_id, time_slot, created_at
)
VALUES
  (
    '14000000-0000-0000-0000-000000000001',
    pg_temp.d('2027-01-10'),
    '24000000-0000-0000-0000-000000000001',
    'afternoon',
    '2026-12-01 00:00:00+00'
  ),
  (
    '14000000-0000-0000-0000-000000000001',
    pg_temp.d('2027-01-11'),
    '24000000-0000-0000-0000-000000000001',
    'morning',
    '2026-12-01 00:00:00+00'
  ),
  (
    '14000000-0000-0000-0000-000000000001',
    pg_temp.d('2027-01-11'),
    '24000000-0000-0000-0000-000000000002',
    'morning',
    '2026-12-01 00:00:00+00'
  ),
  (
    '14000000-0000-0000-0000-000000000002',
    pg_temp.d('2027-01-10'),
    '24000000-0000-0000-0000-000000000004',
    'afternoon',
    '2026-12-01 00:00:00+00'
  );

-- 他のauthenticated userは、所有していないcustomer/groupを使えない。
SELECT set_config(
  'request.jwt.claims',
  '{"sub":"64000000-0000-0000-0000-000000000002","role":"authenticated"}',
  true
);
SELECT set_config(
  'request.jwt.claim.sub',
  '64000000-0000-0000-0000-000000000002',
  true
);

DO $$
BEGIN
  BEGIN
    PERFORM public.create_private_booking_request(
      '44000000-0000-0000-0000-000000000001',
      '84000000-0000-0000-0000-000000000001',
      'foreign caller',
      'foreign-caller@example.invalid',
      '09000000000',
      4,
      pg_temp.s('{
        "requestedStores":[{"storeId":"24000000-0000-0000-0000-000000000001"}],
        "candidates":[
          {"date":"2027-01-13","startTime":"18:00","endTime":"22:00","timeSlot":"夜間"}
        ]
      }')::JSONB,
      NULL,
      'YOYAQ-004-FOREIGN-CUSTOMER',
      NULL
    );
    RAISE EXCEPTION '他userのcustomerで申請できました';
  EXCEPTION WHEN SQLSTATE 'P0401' THEN
    NULL;
  END;

  BEGIN
    PERFORM public.create_private_booking_request(
      '44000000-0000-0000-0000-000000000001',
      '84000000-0000-0000-0000-000000000002',
      'foreign organizer',
      'foreign-organizer@example.invalid',
      '09000000000',
      4,
      pg_temp.s('{
        "requestedStores":[
          {"storeId":"24000000-0000-0000-0000-000000000001"},
          {"storeId":"24000000-0000-0000-0000-000000000002"}
        ],
        "candidates":[
          {"date":"2027-01-13","startTime":"18:00","endTime":"22:00","timeSlot":"夜間"}
        ]
      }')::JSONB,
      NULL,
      'YOYAQ-004-FOREIGN-ORGANIZER',
      '94000000-0000-0000-0000-000000000001'
    );
    RAISE EXCEPTION '他user主催のgroupで申請できました';
  EXCEPTION WHEN SQLSTATE 'P0401' THEN
    NULL;
  END;
END;
$$;

SELECT set_config(
  'request.jwt.claims',
  '{"sub":"64000000-0000-0000-0000-000000000001","role":"authenticated"}',
  true
);
SELECT set_config(
  'request.jwt.claim.sub',
  '64000000-0000-0000-0000-000000000001',
  true
);

-- group経路は保存済み店舗集合・候補日時だけを受理し、caller JSON注入を拒否する。
DO $$
DECLARE
  v_before INTEGER;
BEGIN
  SELECT count(*) INTO v_before FROM public.reservations;

  BEGIN
    PERFORM public.create_private_booking_request(
      '44000000-0000-0000-0000-000000000001',
      '84000000-0000-0000-0000-000000000001',
      'foreign store',
      'foreign-store@example.invalid',
      '09000000000',
      4,
      pg_temp.s('{
        "requestedStores":[
          {"storeId":"24000000-0000-0000-0000-000000000001"},
          {"storeId":"24000000-0000-0000-0000-000000000004"}
        ],
        "candidates":[
          {"date":"2027-01-13","startTime":"18:00","endTime":"22:00","timeSlot":"夜間"}
        ]
      }')::JSONB,
      NULL,
      'YOYAQ-004-INJECT-STORE',
      '94000000-0000-0000-0000-000000000001'
    );
    RAISE EXCEPTION 'group外の店舗がcaller JSONから注入されました';
  EXCEPTION WHEN SQLSTATE 'P0042' THEN
    NULL;
  END;

  BEGIN
    PERFORM public.create_private_booking_request(
      '44000000-0000-0000-0000-000000000001',
      '84000000-0000-0000-0000-000000000001',
      'foreign candidate',
      'foreign-candidate@example.invalid',
      '09000000000',
      4,
      pg_temp.s('{
        "requestedStores":[
          {"storeId":"24000000-0000-0000-0000-000000000001"},
          {"storeId":"24000000-0000-0000-0000-000000000002"}
        ],
        "candidates":[
          {"date":"2027-01-15","startTime":"13:00","endTime":"17:00","timeSlot":"午後"}
        ]
      }')::JSONB,
      NULL,
      'YOYAQ-004-INJECT-CANDIDATE',
      '94000000-0000-0000-0000-000000000001'
    );
    RAISE EXCEPTION 'group外の候補がcaller JSONから注入されました';
  EXCEPTION WHEN SQLSTATE 'P0041' THEN
    NULL;
  END;

  BEGIN
    PERFORM public.create_private_booking_request(
      '44000000-0000-0000-0000-000000000001',
      '84000000-0000-0000-0000-000000000001',
      'foreign time slot',
      'foreign-time-slot@example.invalid',
      '09000000000',
      4,
      pg_temp.s('{
        "requestedStores":[
          {"storeId":"24000000-0000-0000-0000-000000000001"},
          {"storeId":"24000000-0000-0000-0000-000000000002"}
        ],
        "candidates":[
          {"date":"2027-01-10","startTime":"13:00","endTime":"17:00","timeSlot":"夜間"}
        ]
      }')::JSONB,
      NULL,
      'YOYAQ-004-INJECT-TIME-SLOT',
      '94000000-0000-0000-0000-000000000001'
    );
    RAISE EXCEPTION 'group候補のtimeSlotがcaller JSONから差し替えられました';
  EXCEPTION WHEN SQLSTATE 'P0041' THEN
    NULL;
  END;

  IF (SELECT count(*) FROM public.reservations) IS DISTINCT FROM v_before THEN
    RAISE EXCEPTION 'caller JSON注入拒否前にreservation mutationが発生しました';
  END IF;
END;
$$;

-- 一部店舗のみ停止: 未停止のA2が残るため申請は作成できる。
DO $$
DECLARE
  v_reservation_id UUID;
  v_payload JSONB := jsonb_build_object(
    'requestedStores', jsonb_build_array(
      jsonb_build_object('storeId', '24000000-0000-0000-0000-000000000001'),
      jsonb_build_object('storeId', '24000000-0000-0000-0000-000000000002')
    ),
    'candidates', jsonb_build_array(
      jsonb_build_object(
        'date', pg_temp.d('2027-01-10'),
        'startTime', '13:00',
        'endTime', '17:00',
        'timeSlot', '午後'
      )
    )
  );
BEGIN
  v_reservation_id := public.create_private_booking_request(
    '44000000-0000-0000-0000-000000000001',
    '84000000-0000-0000-0000-000000000001',
    'fixture',
    'fixture@example.invalid',
    '09000000000',
    4,
    v_payload,
    NULL,
    'YOYAQ-004-PARTIAL',
    '94000000-0000-0000-0000-000000000001'
  );

  IF NOT EXISTS (
    SELECT 1
    FROM public.reservations
    WHERE id = v_reservation_id
      AND organization_id = '14000000-0000-0000-0000-000000000001'
      AND status = 'pending'
      AND customer_id = '84000000-0000-0000-0000-000000000001'
      AND private_group_id = '94000000-0000-0000-0000-000000000001'
      AND candidate_datetimes->'candidates'->0->>'timeSlot' = '午後'
      AND candidate_datetimes->'requestedStores'->0->>'storeName'
        = 'YOYAQ-004 store A1'
  ) THEN
    RAISE EXCEPTION '一部店舗停止の申請が信頼済みtenant/candidateで保持されません';
  END IF;
END;
$$;

-- 申請後に残り店舗を停止しても、既存pending申請は変更・削除しない。
INSERT INTO public.schedule_blocked_slots (
  organization_id, date, store_id, time_slot, created_at
)
VALUES (
  '14000000-0000-0000-0000-000000000001',
  pg_temp.d('2027-01-10'),
  '24000000-0000-0000-0000-000000000002',
  'afternoon',
  clock_timestamp()
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.reservations
    WHERE reservation_number = 'YOYAQ-004-PARTIAL'
      AND status = 'pending'
      AND candidate_datetimes->'candidates'->0->>'timeSlot' = '午後'
  ) THEN
    RAISE EXCEPTION '申請後の募集停止で既存pending申請が変更されました';
  END IF;
END;
$$;

-- 申請後に全希望店舗が停止したpending申請は、承認transactionでもP0040となり不変を保つ。
SELECT set_config(
  'request.jwt.claims',
  '{"sub":"64000000-0000-0000-0000-000000000002","role":"authenticated"}',
  true
);
SELECT set_config(
  'request.jwt.claim.sub',
  '64000000-0000-0000-0000-000000000002',
  true
);

DO $$
DECLARE
  v_reservation RECORD;
  v_event_count INTEGER;
  v_group_status TEXT;
  v_group_reservation_id UUID;
BEGIN
  SELECT *
  INTO STRICT v_reservation
  FROM public.reservations
  WHERE reservation_number = 'YOYAQ-004-PARTIAL';

  SELECT count(*) INTO v_event_count FROM public.schedule_events;
  SELECT status, reservation_id
  INTO STRICT v_group_status, v_group_reservation_id
  FROM public.private_groups
  WHERE id = '94000000-0000-0000-0000-000000000001';

  BEGIN
    PERFORM public.approve_private_booking(
      v_reservation.id,
      pg_temp.d('2027-01-10'),
      '13:00',
      '17:00',
      '24000000-0000-0000-0000-000000000002',
      '74000000-0000-0000-0000-000000000001',
      '{"confirmedStore":{"storeId":"24000000-0000-0000-0000-000000000004"}}'::JSONB,
      'YOYAQ-004 scenario',
      'fixture',
      NULL
    );
    RAISE EXCEPTION '他組織adminが予約を承認しました';
  EXCEPTION WHEN SQLSTATE 'P0010' THEN
    NULL;
  END;

  IF NOT EXISTS (
    SELECT 1
    FROM public.reservations
    WHERE id = v_reservation.id
      AND status = v_reservation.status
      AND schedule_event_id IS NOT DISTINCT FROM v_reservation.schedule_event_id
      AND candidate_datetimes = v_reservation.candidate_datetimes
  ) THEN
    RAISE EXCEPTION '他組織admin拒否前にreservation mutationが発生しました';
  END IF;

  IF (SELECT count(*) FROM public.schedule_events) IS DISTINCT FROM v_event_count THEN
    RAISE EXCEPTION '他組織admin拒否前にevent mutationが発生しました';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.private_groups
    WHERE id = '94000000-0000-0000-0000-000000000001'
      AND status = v_group_status
      AND reservation_id IS NOT DISTINCT FROM v_group_reservation_id
  ) THEN
    RAISE EXCEPTION '他組織admin拒否前にgroup mutationが発生しました';
  END IF;
END;
$$;

SELECT set_config(
  'request.jwt.claims',
  '{"sub":"64000000-0000-0000-0000-000000000001","role":"authenticated"}',
  true
);
SELECT set_config(
  'request.jwt.claim.sub',
  '64000000-0000-0000-0000-000000000001',
  true
);

DO $$
DECLARE
  v_reservation RECORD;
  v_event_count INTEGER;
BEGIN
  SELECT *
  INTO STRICT v_reservation
  FROM public.reservations
  WHERE reservation_number = 'YOYAQ-004-PARTIAL';

  SELECT count(*) INTO v_event_count FROM public.schedule_events;

  BEGIN
    PERFORM public.approve_private_booking(
      v_reservation.id,
      pg_temp.d('2027-01-10'),
      '13:00',
      '17:00',
      '24000000-0000-0000-0000-000000000002',
      '74000000-0000-0000-0000-000000000001',
      v_reservation.candidate_datetimes,
      'YOYAQ-004 scenario',
      'fixture',
      NULL
    );
    RAISE EXCEPTION '募集停止後のpending申請が承認されました';
  EXCEPTION WHEN SQLSTATE 'P0040' THEN
    NULL;
  END;

  IF NOT EXISTS (
    SELECT 1
    FROM public.reservations
    WHERE id = v_reservation.id
      AND status = 'pending'
      AND schedule_event_id IS NULL
      AND candidate_datetimes = v_reservation.candidate_datetimes
  ) THEN
    RAISE EXCEPTION '募集停止承認エラーでpending申請が変更されました';
  END IF;

  IF (SELECT count(*) FROM public.schedule_events) IS DISTINCT FROM v_event_count THEN
    RAISE EXCEPTION '募集停止承認エラー前に公演mutationが発生しました';
  END IF;
END;
$$;

-- 全店舗停止: 日本語timeSlotをcanonical morningへ変換し、mutation前にP0040で拒否する。
DO $$
DECLARE
  v_before INTEGER;
BEGIN
  SELECT count(*) INTO v_before FROM public.reservations;
  BEGIN
    PERFORM public.create_private_booking_request(
      '44000000-0000-0000-0000-000000000001',
      '84000000-0000-0000-0000-000000000001',
      'fixture',
      'fixture@example.invalid',
      '09000000000',
      4,
      pg_temp.s('{
        "requestedStores": [
          {"storeId":"24000000-0000-0000-0000-000000000001"},
          {"storeId":"24000000-0000-0000-0000-000000000002"}
        ],
        "candidates": [
          {
            "date":"2027-01-11",
            "startTime":"10:00",
            "endTime":"14:00",
            "timeSlot":"午前"
          }
        ]
      }')::JSONB,
      NULL,
      'YOYAQ-004-ALL-BLOCKED',
      '94000000-0000-0000-0000-000000000001'
    );
    RAISE EXCEPTION '全店舗停止の申請が拒否されませんでした';
  EXCEPTION WHEN SQLSTATE 'P0040' THEN
    NULL;
  END;

  IF (SELECT count(*) FROM public.reservations) IS DISTINCT FROM v_before THEN
    RAISE EXCEPTION '全店舗停止エラー前に予約mutationが発生しました';
  END IF;
END;
$$;

-- グループなしの申請は、本人確認の後に P0047 で止め、予約を作らない（#834・#842・#852）。
DO $$
DECLARE
  v_before INTEGER;
BEGIN
  SELECT count(*) INTO v_before FROM public.reservations;
  BEGIN
    PERFORM public.create_private_booking_request(
      '44000000-0000-0000-0000-000000000001',
      '84000000-0000-0000-0000-000000000001',
      'fixture',
      'fixture@example.invalid',
      '09000000000',
      4,
      pg_temp.s('{
        "requestedStores": [
          {"storeId":"24000000-0000-0000-0000-000000000002"}
        ],
        "candidates": [
          {
            "date":"2027-01-14",
            "startTime":"10:00",
            "endTime":"14:00",
            "timeSlot":"午前"
          }
        ]
      }')::JSONB,
      NULL,
      'YOYAQ-004-NO-GROUP',
      NULL
    );
    RAISE EXCEPTION 'グループなしの申請が拒否されませんでした';
  EXCEPTION WHEN SQLSTATE 'P0047' THEN
    NULL;
  END;

  IF (SELECT count(*) FROM public.reservations) IS DISTINCT FROM v_before THEN
    RAISE EXCEPTION 'グループなしの申請で予約が作られました';
  END IF;
END;
$$;

-- 他tenantのstore_idは信頼済みorganizationに属さないためP0042で拒否する。
DO $$
BEGIN
  BEGIN
    PERFORM public.create_private_booking_request(
      '44000000-0000-0000-0000-000000000001',
      '84000000-0000-0000-0000-000000000001',
      'fixture',
      'fixture@example.invalid',
      '09000000000',
      4,
      pg_temp.s('{
        "requestedStores": [
          {"storeId":"24000000-0000-0000-0000-000000000004"}
        ],
        "candidates": [
          {
            "date":"2027-01-12",
            "startTime":"18:00",
            "endTime":"22:00",
            "timeSlot":"evening"
          }
        ]
      }')::JSONB,
      NULL,
      'YOYAQ-004-OTHER-TENANT',
      '94000000-0000-0000-0000-000000000001'
    );
    RAISE EXCEPTION '他tenant店舗が申請に使用されました';
  EXCEPTION WHEN SQLSTATE 'P0042' THEN
    NULL;
  END;
END;
$$;

-- 公演競合は募集停止とは別のP0030を返す。
INSERT INTO public.schedule_events (
  id, date, venue, scenario, start_time, end_time, store_id,
  is_cancelled, category, organization_id
)
VALUES
  (
    '54000000-0000-0000-0000-000000000001',
    pg_temp.d('2027-01-12'),
    'A1',
    'existing',
    '12:30',
    '17:30',
    '24000000-0000-0000-0000-000000000001',
    FALSE,
    'open',
    '14000000-0000-0000-0000-000000000001'
  ),
  (
    '54000000-0000-0000-0000-000000000002',
    pg_temp.d('2027-01-12'),
    'A2',
    'existing',
    '12:30',
    '17:30',
    '24000000-0000-0000-0000-000000000002',
    FALSE,
    'open',
    '14000000-0000-0000-0000-000000000001'
  );

DO $$
BEGIN
  BEGIN
    PERFORM public.create_private_booking_request(
      '44000000-0000-0000-0000-000000000001',
      '84000000-0000-0000-0000-000000000001',
      'fixture',
      'fixture@example.invalid',
      '09000000000',
      4,
      pg_temp.s('{
        "requestedStores": [
          {"storeId":"24000000-0000-0000-0000-000000000001"},
          {"storeId":"24000000-0000-0000-0000-000000000002"}
        ],
        "candidates": [
          {
            "date":"2027-01-12",
            "startTime":"13:00",
            "endTime":"17:00",
            "timeSlot":"afternoon"
          }
        ]
      }')::JSONB,
      NULL,
      'YOYAQ-004-EVENT-CONFLICT',
      '94000000-0000-0000-0000-000000000001'
    );
    RAISE EXCEPTION '公演競合の申請が拒否されませんでした';
  EXCEPTION WHEN SQLSTATE 'P0030' THEN
    NULL;
  END;
END;
$$;

-- 申込シート（20261011200000）: グループの希望店舗の一部だけで申し込める。候補日の order は送られた並び（優先順）。
-- グループ外の店舗は従来どおり P0042（上の注入テスト）。ここで作った申請は下の承認テストに残さない（内側で取り消す）。
DO $$
DECLARE
  v_reservation_id UUID;
  v_cd JSONB;
BEGIN
  BEGIN
    v_reservation_id := public.create_private_booking_request(
      '44000000-0000-0000-0000-000000000001',
      '84000000-0000-0000-0000-000000000001',
      'fixture',
      'fixture@example.invalid',
      '09000000000',
      4,
      pg_temp.s('{
        "requestedStores":[
          {"storeId":"24000000-0000-0000-0000-000000000001"}
        ],
        "candidates":[
          {"date":"2027-01-14","startTime":"10:00","endTime":"14:00","timeSlot":"morning"},
          {"date":"2027-01-13","startTime":"18:00","endTime":"22:00","timeSlot":"evening"}
        ]
      }')::JSONB,
      NULL,
      'YOYAQ-004-SHEET-ORDER',
      '94000000-0000-0000-0000-000000000001'
    );
    SELECT candidate_datetimes INTO STRICT v_cd FROM public.reservations WHERE id = v_reservation_id;
    IF jsonb_array_length(v_cd->'requestedStores') IS DISTINCT FROM 1
       OR v_cd->'requestedStores'->0->>'storeId' IS DISTINCT FROM '24000000-0000-0000-0000-000000000001'
    THEN
      RAISE EXCEPTION '希望店舗の一部だけの申請が保持されません: %', v_cd;
    END IF;
    IF v_cd->'candidates'->0->>'date' IS DISTINCT FROM pg_temp.s('2027-01-14')
       OR (v_cd->'candidates'->0->>'order')::INTEGER IS DISTINCT FROM 1
       OR v_cd->'candidates'->1->>'date' IS DISTINCT FROM pg_temp.s('2027-01-13')
       OR (v_cd->'candidates'->1->>'order')::INTEGER IS DISTINCT FROM 2
    THEN
      RAISE EXCEPTION '候補日の order が送られた並びになっていません: %', v_cd;
    END IF;
    RAISE EXCEPTION 'undo' USING ERRCODE = 'P9001';
  EXCEPTION WHEN SQLSTATE 'P9001' THEN
    NULL;
  END;
END;
$$;

-- 承認成功時はclient偽JSONを無視し、locked reservation候補からconfirmed状態を再構築する。
DO $$
DECLARE
  v_reservation_id UUID;
  v_schedule_event_id UUID;
  v_candidate_datetimes JSONB;
  v_event_count INTEGER;
BEGIN
  v_reservation_id := public.create_private_booking_request(
    '44000000-0000-0000-0000-000000000001',
    '84000000-0000-0000-0000-000000000001',
    'fixture',
    'fixture@example.invalid',
    '09000000000',
    4,
    pg_temp.s('{
      "requestedStores":[
        {
          "storeId":"24000000-0000-0000-0000-000000000001",
          "storeName":"caller forged name"
        },
        {"storeId":"24000000-0000-0000-0000-000000000002"}
      ],
      "candidates":[
        {
          "order":91,
          "date":"2027-01-13",
          "startTime":"18:00",
          "endTime":"22:00",
          "timeSlot":"evening",
          "status":"caller-confirmed"
        },
        {
          "order":92,
          "date":"2027-01-14",
          "startTime":"10:00",
          "endTime":"14:00",
          "timeSlot":"morning",
          "status":"caller-confirmed"
        }
      ]
    }')::JSONB,
    NULL,
    'YOYAQ-004-APPROVE-SUCCESS',
    '94000000-0000-0000-0000-000000000001'
  );

  SELECT count(*) INTO v_event_count FROM public.schedule_events;

  v_schedule_event_id := public.approve_private_booking(
    v_reservation_id,
    pg_temp.d('2027-01-13'),
    '18:00',
    '22:00',
    '24000000-0000-0000-0000-000000000001',
    '74000000-0000-0000-0000-000000000001',
    '{
      "clientFake":true,
      "requestedStores":[
        {"storeId":"24000000-0000-0000-0000-000000000004"}
      ],
      "candidates":[
        {
          "date":"2099-12-31",
          "startTime":"00:00",
          "endTime":"00:01",
          "timeSlot":"morning",
          "status":"confirmed"
        }
      ],
      "confirmedStore":{
        "storeId":"24000000-0000-0000-0000-000000000004",
        "storeName":"foreign fake"
      }
    }'::JSONB,
    'YOYAQ-004 scenario',
    'fixture',
    NULL
  );

  SELECT candidate_datetimes
  INTO STRICT v_candidate_datetimes
  FROM public.reservations
  WHERE id = v_reservation_id
    AND status = 'confirmed'
    AND schedule_event_id = v_schedule_event_id;

  IF jsonb_array_length(v_candidate_datetimes->'candidates') IS DISTINCT FROM 2
     OR v_candidate_datetimes ? 'clientFake'
     OR v_candidate_datetimes->'confirmedStore'->>'storeId'
       IS DISTINCT FROM '24000000-0000-0000-0000-000000000001'
     OR v_candidate_datetimes->'confirmedStore'->>'storeName'
       IS DISTINCT FROM 'YOYAQ-004 store A1'
     OR v_candidate_datetimes->'confirmedStore'->>'storeShortName'
       IS DISTINCT FROM '004-A1'
     OR NOT EXISTS (
       SELECT 1
       FROM jsonb_array_elements(v_candidate_datetimes->'candidates') candidate
       WHERE candidate->>'date' = pg_temp.s('2027-01-13')
         AND candidate->>'startTime' = '18:00'
         AND candidate->>'status' = 'confirmed'
     )
     OR NOT EXISTS (
       SELECT 1
       FROM jsonb_array_elements(v_candidate_datetimes->'candidates') candidate
       WHERE candidate->>'date' = pg_temp.s('2027-01-14')
         AND candidate->>'startTime' = '10:00'
         AND candidate->>'status' = 'pending'
     )
  THEN
    RAISE EXCEPTION '承認候補がserver側confirmed stateへ再構築されませんでした: %',
      v_candidate_datetimes;
  END IF;

  IF (SELECT count(*) FROM public.schedule_events) IS DISTINCT FROM v_event_count + 1 THEN
    RAISE EXCEPTION '承認成功時のevent insert件数が不正です';
  END IF;
END;
$$;

-- 公開RPCは指定tenant・active store・期間の最小3列だけを返す。
DO $$
DECLARE
  v_count INTEGER;
  v_row RECORD;
BEGIN
  SELECT count(*) INTO v_count
  FROM public.get_public_private_booking_availability(
    '14000000-0000-0000-0000-000000000001',
    ARRAY[
      '24000000-0000-0000-0000-000000000001'::UUID,
      '24000000-0000-0000-0000-000000000003'::UUID,
      '24000000-0000-0000-0000-000000000004'::UUID
    ],
    pg_temp.d('2027-01-10'),
    pg_temp.d('2027-01-10')
  );
  IF v_count IS DISTINCT FROM 1 THEN
    RAISE EXCEPTION '公開RPCのtenant/active store境界が不正です: %', v_count;
  END IF;

  SELECT * INTO STRICT v_row
  FROM public.get_public_private_booking_availability(
    '14000000-0000-0000-0000-000000000001',
    ARRAY['24000000-0000-0000-0000-000000000001'::UUID],
    pg_temp.d('2027-01-10'),
    pg_temp.d('2027-01-10')
  );
  IF v_row.date IS DISTINCT FROM pg_temp.d('2027-01-10')
    OR v_row.store_id IS DISTINCT FROM '24000000-0000-0000-0000-000000000001'::UUID
    OR v_row.time_slot IS DISTINCT FROM 'afternoon' THEN
    RAISE EXCEPTION '公開RPCの最小availability値が不正です';
  END IF;
END;
$$;

-- transaction race対策・承認時のtrusted candidate/store/date/time_slot再検査を定義上も固定する。
DO $$
DECLARE
  v_create_def TEXT := pg_get_functiondef(
    'public.create_private_booking_request(uuid,uuid,text,text,text,integer,jsonb,text,text,uuid)'::regprocedure
  );
  v_approve_def TEXT := pg_get_functiondef(
    'public.approve_private_booking(uuid,date,time without time zone,time without time zone,uuid,uuid,jsonb,text,text,uuid)'::regprocedure
  );
BEGIN
  IF position('LOCK TABLE schedule_blocked_slots IN SHARE MODE' IN v_create_def) = 0
    OR position('LOCK TABLE schedule_events IN SHARE MODE' IN v_create_def) = 0
    OR position('v_caller_user_id := auth.uid()' IN v_create_def) = 0
    OR position('customer.user_id = v_caller_user_id' IN v_create_def) = 0
    OR position('v_group.organizer_id IS DISTINCT FROM v_caller_user_id' IN v_create_def) = 0
    OR position('FROM private_group_candidate_dates candidate' IN v_create_def) = 0
    OR position('v_trusted_candidate_datetimes' IN v_create_def) = 0
    OR position('blocked.organization_id = v_org_id' IN v_create_def) = 0
    OR position('event.organization_id = v_org_id' IN v_create_def) = 0
    OR position('v_blocked_store_count = v_requested_store_count' IN v_create_def) = 0 THEN
    RAISE EXCEPTION '申請RPCのtransaction/tenant/all-store guardが欠落しています';
  END IF;

  IF position('FROM reservations' IN v_approve_def) = 0
    OR position('FOR UPDATE' IN v_approve_def) = 0
    OR position('v_reservation.candidate_datetimes' IN v_approve_def) = 0
    OR position('v_caller_org_id IS DISTINCT FROM v_org_id' IN v_approve_def) = 0
    OR position('is_org_admin() OR' IN v_approve_def) > 0
    OR position('NOT is_staff_or_admin()' IN v_approve_def) = 0
    OR position('v_candidate_end_time = p_selected_end_time' IN v_approve_def) = 0
    OR position('v_hint_time_slot' IN v_approve_def) = 0
    OR position('v_event_time_slot' IN v_approve_def) = 0
    OR position('v_rebuilt_candidates' IN v_approve_def) = 0
    OR position('candidate_datetimes = v_confirmed_candidate_datetimes' IN v_approve_def) = 0
    OR position('candidate_datetimes = COALESCE(p_candidate_datetimes' IN v_approve_def) > 0
    OR position('requested->>''storeId'' = p_selected_store_id::TEXT' IN v_approve_def) = 0
    OR position('LOCK TABLE schedule_blocked_slots IN SHARE MODE' IN v_approve_def) = 0
    OR position('LOCK TABLE schedule_events IN SHARE ROW EXCLUSIVE MODE' IN v_approve_def) = 0
    OR position('blocked.organization_id = v_org_id' IN v_approve_def) = 0
    OR position('PRIVATE_BOOKING_SLOT_BLOCKED' IN v_approve_def) = 0
    OR position('WHERE organization_id = v_org_id' IN v_approve_def) = 0 THEN
    RAISE EXCEPTION '承認RPCのtrusted candidate/store/transaction/tenant guardが欠落しています';
  END IF;
END;
$$;

DO $$
BEGIN
  IF NOT has_function_privilege(
      'anon',
      'public.get_public_private_booking_availability(uuid,uuid[],date,date)',
      'EXECUTE'
    )
    OR NOT has_function_privilege(
      'authenticated',
      'public.get_public_private_booking_availability(uuid,uuid[],date,date)',
      'EXECUTE'
    )
    OR EXISTS (
      SELECT 1
      FROM pg_proc p
      CROSS JOIN LATERAL aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) acl
      WHERE p.oid = 'public.get_public_private_booking_availability(uuid,uuid[],date,date)'::regprocedure
        AND acl.grantee = 0
        AND acl.privilege_type = 'EXECUTE'
    ) THEN
    RAISE EXCEPTION '公開availability RPCのexecute権限が最小設定ではありません';
  END IF;
END;
$$;

ROLLBACK;
