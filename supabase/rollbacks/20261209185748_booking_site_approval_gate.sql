-- 20261209185748_booking_site_approval_gate の巻き戻し: 未承認の店の公開・予約止めを外す。データは変えない。
-- 注意: 戻すと、運営が承認していない店の公演・店舗がお客様画面に出て、予約・貸切申し込みも受けられる状態に戻る。
SET LOCAL search_path = public, pg_temp;

DROP TRIGGER IF EXISTS guard_booking_site_not_public ON public.reservations;
DROP TRIGGER IF EXISTS guard_booking_site_not_public ON public.private_booking_requests;
DROP FUNCTION IF EXISTS public.guard_booking_site_not_public();

-- ビューを前の定義（本番 2026-12-09 時点）に戻す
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
  WHERE published = true AND (is_cancelled = false OR is_cancelled IS NULL);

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
  WHERE ownership_type IS NULL OR ownership_type <> 'office'::text;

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
     JOIN scenario_masters sm ON sm.id = os.scenario_master_id;

-- schedule_events_customer_view（#1402）に足した条件を外す
DO $do$
DECLARE v_def text;
BEGIN
  IF to_regclass('public.schedule_events_customer_view') IS NULL THEN RETURN; END IF;
  v_def := pg_get_viewdef('public.schedule_events_customer_view'::regclass);
  v_def := regexp_replace(v_def,
    ' AND \(organization_id IN \( SELECT o\.id\s+FROM (public\.)?organizations o\s+WHERE (public\.)?can_show_organization_publicly\(o\.id\)\)\)', '');
  IF position('can_show_organization_publicly' in v_def) > 0 THEN
    RAISE EXCEPTION 'schedule_events_customer_view の条件を外せませんでした';
  END IF;
  EXECUTE 'CREATE OR REPLACE VIEW public.schedule_events_customer_view AS ' || rtrim(v_def, '; ');
END
$do$;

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
  ORDER BY s.display_order NULLS LAST, s.name;
$function$;

-- 判定の関数（20261209185817 の巻き戻しを先に流してから消す。can_show は organization_scenarios_with_master が使う）
DROP FUNCTION IF EXISTS public.can_show_organization_publicly(uuid);
DROP FUNCTION IF EXISTS public.is_organization_booking_site_public(uuid);
