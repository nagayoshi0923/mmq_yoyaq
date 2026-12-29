-- 20261209100100_schedule_events_staff_only_base.sql を元に戻す（12/7 の直しのあとの状態）。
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
