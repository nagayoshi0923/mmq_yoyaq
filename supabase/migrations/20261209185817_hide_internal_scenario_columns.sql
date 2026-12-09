-- organization_scenarios_with_master の社内向けの列を、その組織のスタッフ（と license_admin）以外には空にする。
--
-- これまで: このビューは定義者権限（owner postgres）で RLS を通らず、authenticated に SELECT がある。
--   そのため、ログインしている人なら誰でも（お客様・ほかの組織のスタッフも）全組織の
--   ライセンス料・GM 報酬・担当 GM の名前・制作費・作者メール・メモを読めた。
-- これから: 次の列は、その組織のスタッフ / license_admin が見たときだけ値を返し、それ以外は NULL（GM 名は空配列）。
--   author_email, license_amount ほか 10 列, gm_costs, gm_count, gm_assignments, available_gms,
--   experienced_staff, production_cost, production_costs, depreciation_per_performance, notes
--   お客様の画面（カタログ・作品詳細・マイページ・予約確認）はこれらの列を使っていない（src を確認済み）。
-- 行も、予約サイト承認前の組織はその組織のスタッフ / license_admin 以外に出さない（20261209185748 と同じ条件）。
-- 列の名前・型・並びは変えない（CREATE OR REPLACE VIEW、既存の列単位の権限はそのまま）。

CREATE OR REPLACE FUNCTION public.can_view_organization_internal(p_organization_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  SELECT coalesce(auth.role(), '') NOT IN ('anon', 'authenticated')  -- service_role（api/_lib/db.ts）・定期処理・DB 直接
    OR auth.uid() IS NOT NULL
    AND (
      (public.is_staff_or_admin() AND p_organization_id = public.get_user_organization_id())
      OR public.is_license_admin()
    );
$function$;

REVOKE ALL ON FUNCTION public.can_view_organization_internal(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_view_organization_internal(uuid) TO anon, authenticated, service_role;

CREATE OR REPLACE VIEW public.organization_scenarios_with_master AS
SELECT os.scenario_master_id AS id,
    os.id AS org_scenario_id,
    os.organization_id,
    os.scenario_master_id,
    os.slug,
    os.org_status AS status,
    os.org_status,
    COALESCE(os.override_title, sm.title) AS title,
    COALESCE(os.override_author, sm.author) AS author,
    COALESCE(os.report_display_name, sm.report_display_name, COALESCE(os.override_author, sm.author)) AS report_display_name,
    CASE WHEN acc.internal THEN sm.author_email END AS author_email,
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
    CASE WHEN acc.internal THEN os.license_amount END AS license_amount,
    CASE WHEN acc.internal THEN os.gm_test_license_amount END AS gm_test_license_amount,
    CASE WHEN acc.internal THEN os.franchise_license_amount END AS franchise_license_amount,
    CASE WHEN acc.internal THEN os.franchise_gm_test_license_amount END AS franchise_gm_test_license_amount,
    CASE WHEN acc.internal THEN os.external_license_amount END AS external_license_amount,
    CASE WHEN acc.internal THEN os.external_gm_test_license_amount END AS external_gm_test_license_amount,
    CASE WHEN acc.internal THEN os.fc_receive_license_amount END AS fc_receive_license_amount,
    CASE WHEN acc.internal THEN os.fc_receive_gm_test_license_amount END AS fc_receive_gm_test_license_amount,
    CASE WHEN acc.internal THEN os.fc_author_license_amount END AS fc_author_license_amount,
    CASE WHEN acc.internal THEN os.fc_author_gm_test_license_amount END AS fc_author_gm_test_license_amount,
    CASE WHEN acc.internal THEN os.gm_costs END AS gm_costs,
    CASE WHEN acc.internal THEN os.gm_count END AS gm_count,
    CASE WHEN acc.internal THEN os.gm_assignments END AS gm_assignments,
    CASE WHEN acc.internal THEN COALESCE(( SELECT array_agg(st.name ORDER BY st.name) AS array_agg
           FROM staff_scenario_assignments ssa
             JOIN staff st ON st.id = ssa.staff_id
          WHERE ssa.scenario_master_id = os.scenario_master_id AND ssa.organization_id = os.organization_id AND (ssa.can_main_gm = true OR ssa.can_sub_gm = true)), ARRAY[]::text[]) ELSE ARRAY[]::text[] END AS available_gms,
    CASE WHEN acc.internal THEN COALESCE(( SELECT array_agg(st.name ORDER BY st.name) AS array_agg
           FROM staff_scenario_assignments ssa
             JOIN staff st ON st.id = ssa.staff_id
          WHERE ssa.scenario_master_id = os.scenario_master_id AND ssa.organization_id = os.organization_id AND ssa.is_experienced = true AND COALESCE(ssa.can_main_gm, false) = false AND COALESCE(ssa.can_sub_gm, false) = false), ARRAY[]::text[]) ELSE ARRAY[]::text[] END AS experienced_staff,
    os.available_stores,
    CASE WHEN acc.internal THEN os.production_cost END AS production_cost,
    CASE WHEN acc.internal THEN os.production_costs END AS production_costs,
    CASE WHEN acc.internal THEN os.depreciation_per_performance END AS depreciation_per_performance,
    os.extra_preparation_time,
    ( SELECT count(*)::integer AS count
           FROM schedule_events se
          WHERE se.scenario_master_id = os.scenario_master_id AND se.organization_id = os.organization_id AND se.date <= CURRENT_DATE AND se.is_cancelled IS NOT TRUE AND se.category <> 'offsite'::text) AS play_count,
    CASE WHEN acc.internal THEN os.notes END AS notes,
    os.created_at,
    os.updated_at,
    sm.master_status,
    os.pricing_patterns,
    sm.is_shared,
    COALESCE(os.scenario_type, 'normal'::text) AS scenario_type,
    0::numeric AS rating,
    COALESCE(os.kit_count, 1) AS kit_count,
    '[]'::jsonb AS license_rewards,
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
    COALESCE(os.scenario_kind, 'regular'::text) AS scenario_kind,
    COALESCE(os.accepts_private_booking, true) AS accepts_private_booking,
    os.available_from,
    os.available_until,
    COALESCE(os.custom_sensitive_tags, sm.sensitive_tags, ARRAY[]::text[]) AS sensitive_tags,
    COALESCE(os.is_license_buyout, false) AS is_license_buyout,
    os.private_booking_slot_start_times,
    os.private_booking_time_slots_weekend
   FROM organization_scenarios os
     JOIN scenario_masters sm ON sm.id = os.scenario_master_id
     CROSS JOIN LATERAL ( SELECT os.organization_id IN (SELECT o.id FROM public.organizations o WHERE public.can_view_organization_internal(o.id)) AS internal) acc
  WHERE os.organization_id IN (SELECT o.id FROM public.organizations o WHERE public.can_show_organization_publicly(o.id));

-- 戻し方（rollback）: このビューを supabase/structure/prod.json の定義（CASE と WHERE の無い形）に戻す。
