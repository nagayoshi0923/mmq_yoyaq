-- #947 の次の段階（その1／2、2026-12-09）。お客様が公演の表（schedule_events）を直接読まなくて済むようにする下準備。
-- 背景: 12/7 の直しのあとも、ログインしたお客様は「公開中の公演」と「自分が予約した公演」に限り、
--       表から内部メモ（notes）・GM費・ライセンス費・売上などの列を読めた。スタッフも同じログインの種類
--       （authenticated）なので、列ごとの禁止はスタッフ画面と Realtime を止めてしまう（2026-04-14 の事故）。
-- このファイルでは何も狭めない（足すだけ）:
--   1. お客様用ビュー schedule_events_customer_view: お客様向けビュー schedule_events_public と同じ公開してよい 32 列だけ。
--      行は「公開中（published かつ中止でない）」「自分が予約した公演」「スタッフは自組織（本部の管理者は全組織）」。
--      所有者権限のビューなので、表の行の制限が狭まってもお客様の画面はこれで読める。
--   2. 予約の追加・キャンセル待ちの更新の確認で公演の組織を調べるところを、表の行の制限に左右されない関数に置き換える
--      （中身は同じ。その2で表をスタッフだけにしても、確認がお客様で失敗しないように）。
-- 画面側はこのビューを読むように変え、そのあと その2（20261209100100）で表をスタッフだけにする。
-- 戻し方: supabase/rollbacks/20261209100000_schedule_events_customer_view.sql

CREATE OR REPLACE FUNCTION public.schedule_event_organization_id(p_event_id uuid)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT organization_id FROM public.schedule_events WHERE id = p_event_id
$$;
REVOKE ALL ON FUNCTION public.schedule_event_organization_id(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.schedule_event_organization_id(uuid) TO anon, authenticated, service_role;

ALTER POLICY reservations_insert_strict ON public.reservations
WITH CHECK (
  (organization_id = public.schedule_event_organization_id(reservations.schedule_event_id))
  AND (
    ((public.get_user_organization_id() IS NOT NULL) AND (organization_id = public.get_user_organization_id()))
    OR public.is_org_admin()
    OR EXISTS (SELECT 1 FROM public.customers c WHERE c.id = reservations.customer_id AND c.user_id = auth.uid())
  )
);

ALTER POLICY "Users can update own or org waitlist" ON public.waitlist
WITH CHECK (
  (organization_id = public.schedule_event_organization_id(waitlist.schedule_event_id))
  AND (
    ((customer_email)::text = auth.email())
    OR (organization_id IN (SELECT staff.organization_id FROM public.staff WHERE staff.user_id = auth.uid()))
    OR public.is_org_admin()
    OR public.is_admin()
  )
);

CREATE VIEW public.schedule_events_customer_view AS
 SELECT id, date, venue, scenario, start_time, end_time, category, is_cancelled,
    scenario_id, store_id, start_at, end_at, published, capacity, status,
    max_participants, reservation_deadline_hours, is_reservation_enabled,
    current_participants, time_slot, organization_id, participant_count,
    is_private_request, organization_scenario_id, is_recruitment_extended,
    is_private_booking, is_extended, extended_at, cancelled_at,
    scenario_master_id, created_at, updated_at
   FROM public.schedule_events se
  WHERE (se.published IS TRUE AND se.is_cancelled IS NOT TRUE)
     OR EXISTS (
       SELECT 1 FROM public.reservations r JOIN public.customers c ON c.id = r.customer_id
        WHERE r.schedule_event_id = se.id AND c.user_id = auth.uid()
     )
     OR (public.is_staff_or_admin() AND (se.organization_id = public.get_user_organization_id() OR public.is_license_admin()));

REVOKE ALL ON public.schedule_events_customer_view FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.schedule_events_customer_view TO anon, authenticated, service_role;
