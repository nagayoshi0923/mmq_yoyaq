-- 予約サイトの公開承認（booking_site_status = 'approved'）を、お客様側から見える入口すべてで守る。
--
-- これまで: 承認前（none / pending）の組織でも、公演を公開にすると
--   schedule_events_public / stores_public / organization_scenarios_public / get_all_public_stores
--   を通して MMQ トップ・カタログ・参加店舗一覧に出て、予約・貸切申込も受け付けられた。
--   承認を見ていたのは一部の公開 RPC だけ。
-- これから: 承認済みの組織だけがお客様側に出る。自組織のスタッフ（と license_admin）は
--   承認前でも自分の予約サイトを確認できる（プレビュー）。
--   予約・貸切申込の作成は、承認前の組織ではその組織のスタッフ以外を止める（トリガー）。
--   service_role・定期処理（JWT なし）は止めない。
--
-- 既存の組織: クインズワルツ・札幌は approved のため影響なし（停止中のテスト組織は is_active=false）。

-- 1) 判定関数 ---------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_organization_booking_site_public(p_organization_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.organizations o
    WHERE o.id = p_organization_id
      AND o.is_active IS TRUE
      AND o.booking_site_status = 'approved'
  );
$function$;

-- 承認済み、または見ている人がその組織のスタッフ / license_admin なら true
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

REVOKE ALL ON FUNCTION public.is_organization_booking_site_public(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.can_show_organization_publicly(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_organization_booking_site_public(uuid) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.can_show_organization_publicly(uuid) TO anon, authenticated, service_role;

-- 2) お客様側のビュー（列は変えず、行の条件だけ足す。既存の権限はそのまま残る）-----
--    判定は「見てよい組織の id の一覧」を1回だけ作って突き合わせる形にする（行ごとに関数を呼ぶと公演一覧が 7 倍遅くなったため）。
CREATE OR REPLACE VIEW public.schedule_events_public AS
SELECT id,
    date,
    venue,
    scenario,
    start_time,
    end_time,
    category,
    is_cancelled,
    scenario_id,
    store_id,
    start_at,
    end_at,
    published,
    capacity,
    status,
    max_participants,
    reservation_deadline_hours,
    is_reservation_enabled,
    current_participants,
    time_slot,
    organization_id,
    participant_count,
    is_private_request,
    organization_scenario_id,
    is_recruitment_extended,
    is_private_booking,
    is_extended,
    extended_at,
    cancelled_at,
    scenario_master_id,
    created_at,
    updated_at
   FROM schedule_events
  WHERE published = true AND (is_cancelled = false OR is_cancelled IS NULL)
    AND organization_id IN (SELECT o.id FROM public.organizations o WHERE public.can_show_organization_publicly(o.id));

CREATE OR REPLACE VIEW public.stores_public AS
SELECT id,
    name,
    short_name,
    address,
    opening_date,
    status,
    capacity,
    rooms,
    color,
    is_temporary,
    temporary_date,
    temporary_dates,
    organization_id,
    display_order,
    region,
    temporary_venue_names,
    kit_group_id,
    access_info,
    created_at,
    updated_at,
    ownership_type,
    public_name
   FROM stores
  WHERE (ownership_type IS NULL OR ownership_type <> 'office'::text)
    AND organization_id IN (SELECT o.id FROM public.organizations o WHERE public.can_show_organization_publicly(o.id));

CREATE OR REPLACE VIEW public.organization_scenarios_public AS
SELECT os.scenario_master_id AS id,
    os.id AS org_scenario_id,
    os.organization_id,
    os.scenario_master_id,
    os.slug,
    os.org_status AS status,
    COALESCE(os.override_title, sm.title) AS title,
    COALESCE(os.override_author, sm.author) AS author,
    sm.author_id,
    COALESCE(os.custom_key_visual_url, sm.key_visual_url) AS key_visual_url,
    COALESCE(os.custom_description, sm.description) AS description,
    COALESCE(os.custom_synopsis, sm.synopsis) AS synopsis,
    COALESCE(os.custom_caution, sm.caution) AS caution,
    COALESCE(os.override_player_count_min, sm.player_count_min) AS player_count_min,
    COALESCE(os.override_player_count_max, sm.player_count_max) AS player_count_max,
    os.male_count,
    os.female_count,
    os.other_count,
    COALESCE(os.duration, sm.official_duration) AS duration,
    os.weekend_duration,
    COALESCE(os.override_genre, sm.genre) AS genre,
    COALESCE(os.override_difficulty, sm.difficulty) AS difficulty,
    COALESCE(os.override_has_pre_reading, sm.has_pre_reading) AS has_pre_reading,
    sm.release_date,
    sm.official_site_url,
    sm.required_items AS required_props,
    os.participation_fee,
    os.gm_test_participation_fee,
    os.participation_costs,
    os.flexible_pricing,
    os.use_flexible_pricing,
    os.pricing_patterns,
    os.available_stores,
    os.extra_preparation_time,
    sm.master_status,
    true AS is_shared,
    COALESCE(os.scenario_type, 'normal'::text) AS scenario_type,
    0::numeric AS rating,
    COALESCE(os.kit_count, 1) AS kit_count,
    COALESCE(os.is_recommended, false) AS is_recommended,
    os.survey_url,
    COALESCE(os.survey_enabled, false) AS survey_enabled,
    COALESCE(os.survey_deadline_days, 1) AS survey_deadline_days,
    COALESCE(os.characters, '[]'::jsonb) AS characters,
    os.pre_reading_notice_message,
    os.booking_start_date,
    os.booking_end_date,
    os.individual_notice_template,
    COALESCE(os.character_assignment_method, 'survey'::text) AS character_assignment_method,
    COALESCE(os.private_booking_time_slots, ARRAY[]::text[]) AS private_booking_time_slots,
    COALESCE(os.private_booking_blocked_slots, ARRAY[]::text[]) AS private_booking_blocked_slots,
    os.created_at,
    os.updated_at,
    COALESCE(os.private_booking_time_slots_weekend, ARRAY[]::text[]) AS private_booking_time_slots_weekend
   FROM organization_scenarios os
     JOIN scenario_masters sm ON sm.id = os.scenario_master_id
  WHERE os.organization_id IN (SELECT o.id FROM public.organizations o WHERE public.can_show_organization_publicly(o.id));

-- schedule_events_customer_view（#1402 で追加。適用済みの環境だけ）にも同じ条件を足す
DO $do$
DECLARE v_def text;
BEGIN
  IF to_regclass('public.schedule_events_customer_view') IS NULL THEN RETURN; END IF;
  v_def := pg_get_viewdef('public.schedule_events_customer_view'::regclass);
  IF position('can_show_organization_publicly' in v_def) > 0 THEN RETURN; END IF;
  -- 公開中の行の枝にだけ条件を足す（自分の予約・自組織スタッフの枝はそのまま）
  IF position('((published IS TRUE) AND (is_cancelled IS NOT TRUE))' in v_def) = 0 THEN
    RAISE EXCEPTION 'schedule_events_customer_view の定義が想定と違うため止めました';
  END IF;
  v_def := replace(v_def,
    '((published IS TRUE) AND (is_cancelled IS NOT TRUE))',
    '((published IS TRUE) AND (is_cancelled IS NOT TRUE) AND (organization_id IN (SELECT o.id FROM public.organizations o WHERE public.can_show_organization_publicly(o.id))))');
  EXECUTE 'CREATE OR REPLACE VIEW public.schedule_events_customer_view AS ' || rtrim(v_def, '; ');
END
$do$;

-- 3) 参加店舗一覧の RPC ---------------------------------------------------------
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

-- 4) 予約・貸切申込の作成を、承認前の組織では止める ----------------------------------
CREATE OR REPLACE FUNCTION public.guard_booking_site_not_public()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- service_role・定期処理（JWT なし）・DB 直接の作業は止めない
  IF coalesce(auth.role(), '') NOT IN ('anon', 'authenticated') THEN
    RETURN NEW;
  END IF;
  IF NEW.organization_id IS NULL OR public.can_show_organization_publicly(NEW.organization_id) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'booking_site_not_public: この店舗の予約サイトはまだ公開されていません'
    USING ERRCODE = '42501';
END;
$function$;

REVOKE ALL ON FUNCTION public.guard_booking_site_not_public() FROM PUBLIC, anon, authenticated, service_role;


CREATE OR REPLACE TRIGGER guard_booking_site_not_public
  BEFORE INSERT ON public.reservations
  FOR EACH ROW EXECUTE FUNCTION public.guard_booking_site_not_public();


CREATE OR REPLACE TRIGGER guard_booking_site_not_public
  BEFORE INSERT ON public.private_booking_requests
  FOR EACH ROW EXECUTE FUNCTION public.guard_booking_site_not_public();

-- 戻し方（rollback）:
--   DROP TRIGGER guard_booking_site_not_public ON public.reservations;
--   DROP TRIGGER guard_booking_site_not_public ON public.private_booking_requests;
--   ビュー 3 つと get_all_public_stores を、この migration の前の定義（supabase/structure/prod.json）に戻す。
--   schedule_events_customer_view は足した "AND (organization_id IN (...))" を外す。
--   関数 3 つは DROP してよい（ほかから使っていなければ）。
