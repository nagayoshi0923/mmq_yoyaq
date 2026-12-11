-- #947: 公演の一覧（schedule_events）が、お客様側から見せなくてよい項目まで読めていた件の直し（2026-12-07）。
-- 本番で確かめた状態（直す前）:
--   1. 未ログイン（anon）でも、オープン・出張公演の行（中止済み・非公開を含む 6,894 件）が全項目読めた。
--      内部メモ（notes）・GM費・ライセンス費・売上・確認文面なども含む。
--      2026-03-30 に列ごとの読み取り禁止をかけたが、表全体の読み取り権限が残っていたため効いていなかった。
--   2. ログインしたお客様は、中止済み・非公開・仮のオープン公演まで読めた（公開条件の確認が無かった）。
--   3. スタッフ用ビュー schedule_events_staff_view は、組織の区別なくスタッフなら全組織の公演を返した。
-- 直し:
--   1. anon の表全体の読み取り権限を外し、お客様向けビュー schedule_events_public と同じ公開してよい列だけ許す。
--      （お客様画面は schedule_events_public ビューを使っており、anon が表を直接読む画面は無い）
--   2. ログインしたお客様（スタッフ以外）が表から読める行を「公開中の公演（公開・受付中・中止でない・貸切でも仮でもない）」と
--      「自分が予約した公演」に絞る（既存の追加制限を置き換え。スタッフの条件は変えない）。
--   3. スタッフ用ビューにも表と同じ組織の条件を付ける（自分の組織、本部の管理者は全組織）。
-- 戻し方: supabase/rollbacks/20261207175329_schedule_events_hide_internal_columns.sql

-- 1. 未ログイン: 公開してよい列だけ
REVOKE SELECT ON public.schedule_events FROM anon;
GRANT SELECT (
  id, date, venue, scenario, start_time, end_time, category, is_cancelled,
  scenario_id, store_id, start_at, end_at, published, capacity, status,
  max_participants, reservation_deadline_hours, is_reservation_enabled,
  current_participants, time_slot, organization_id, participant_count,
  is_private_request, organization_scenario_id, is_recruitment_extended,
  is_private_booking, is_extended, extended_at, cancelled_at,
  scenario_master_id, created_at, updated_at
) ON public.schedule_events TO anon;

-- 2. ログインしたお客様: 公開中の公演と自分の予約の公演だけ
ALTER POLICY schedule_events_select_restrict ON public.schedule_events
USING (
  (public.is_staff_or_admin() AND (organization_id = public.get_user_organization_id() OR public.is_license_admin()))
  OR (
    category = ANY (ARRAY['open'::text, 'offsite'::text])
    AND published IS TRUE
    AND is_cancelled IS NOT TRUE
    AND is_reservation_enabled IS TRUE
    AND is_private_booking IS NOT TRUE
    AND is_tentative IS NOT TRUE
  )
  OR EXISTS (
    SELECT 1 FROM public.reservations r JOIN public.customers c ON c.id = r.customer_id
     WHERE r.schedule_event_id = schedule_events.id AND c.user_id = auth.uid()
  )
);

-- 3. スタッフ用ビュー: 自分の組織だけ（本部の管理者は全組織）。列は変えない
CREATE OR REPLACE VIEW public.schedule_events_staff_view AS
 SELECT id, date, venue, scenario, gms, start_time, end_time, category, reservation_info, notes,
    is_cancelled, scenario_id, store_id, start_at, end_at, published, capacity, status, created_at,
    updated_at, max_participants, reservation_deadline_hours, is_reservation_enabled, reservation_notes,
    current_participants, time_slot, gm_roles, organization_id, venue_rental_fee, total_revenue, gm_cost,
    license_cost, participant_count, reservation_name, is_tentative, reservation_id,
    is_reservation_name_overwritten, is_private_request, organization_scenario_id, is_recruitment_extended,
    is_private_booking, is_extended, extended_at, cancellation_reason, cancelled_at, scenario_master_id,
    reservation_confirmation_template, private_confirm_template
   FROM public.schedule_events
  WHERE public.is_staff_or_admin()
    AND (organization_id = public.get_user_organization_id() OR public.is_license_admin());
