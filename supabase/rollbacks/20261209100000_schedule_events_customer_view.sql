-- 20261209100000_schedule_events_customer_view.sql を元に戻す（2026-12-09 直前の状態）。
-- 先に その2（20261209100100）を戻してから実行する。画面がこのビューを読んでいる間は戻さない。
ALTER POLICY reservations_insert_strict ON public.reservations
WITH CHECK (
  (organization_id = (SELECT se.organization_id FROM public.schedule_events se WHERE se.id = reservations.schedule_event_id))
  AND (
    ((public.get_user_organization_id() IS NOT NULL) AND (organization_id = public.get_user_organization_id()))
    OR public.is_org_admin()
    OR EXISTS (SELECT 1 FROM public.customers c WHERE c.id = reservations.customer_id AND c.user_id = auth.uid())
  )
);

ALTER POLICY "Users can update own or org waitlist" ON public.waitlist
WITH CHECK (
  (organization_id = (SELECT se.organization_id FROM public.schedule_events se WHERE se.id = waitlist.schedule_event_id))
  AND (
    ((customer_email)::text = auth.email())
    OR (organization_id IN (SELECT staff.organization_id FROM public.staff WHERE staff.user_id = auth.uid()))
    OR public.is_org_admin()
    OR public.is_admin()
  )
);

DROP VIEW IF EXISTS public.schedule_events_customer_view;
DROP FUNCTION IF EXISTS public.schedule_event_organization_id(uuid);
