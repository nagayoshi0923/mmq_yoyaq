-- 20261207100000_schedule_events_hide_internal_columns.sql を元に戻す（2026-12-07 直前の本番の状態）。
GRANT SELECT ON public.schedule_events TO anon;

ALTER POLICY schedule_events_select_restrict ON public.schedule_events
USING (
  (public.is_staff_or_admin() AND (organization_id = public.get_user_organization_id() OR public.is_license_admin()))
  OR category = ANY (ARRAY['open'::text, 'offsite'::text])
  OR EXISTS (
    SELECT 1 FROM public.reservations r JOIN public.customers c ON c.id = r.customer_id
     WHERE r.schedule_event_id = schedule_events.id AND c.user_id = auth.uid()
  )
);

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
  WHERE public.is_staff_or_admin();
