-- #947 の次の段階（その2／2、2026-12-09）。ログインしたお客様が公演の表（schedule_events）を直接読めないようにする。
-- 前提: その1（20261209100000）を適用し、お客様の画面が schedule_events_customer_view（公開してよい列だけ）を読む版が公開済みであること。
-- 直し: 表の追加制限 schedule_events_select_restrict から「公開中の公演」「自分の予約の公演」の枝を外し、スタッフ（自組織、本部の管理者は全組織）だけにする。
--   これでお客様は表から内部メモ・GM費・ライセンス費・売上などを読めなくなる。お客様向けの行と列は
--   schedule_events_public / schedule_events_customer_view / schedule_events_for_availability（所有者権限のビュー）で読む。
--   未ログイン（anon）は 12/7 の直しのとおり、公開してよい 32 列だけ（この追加制限は authenticated だけに効く）。
-- 戻し方: supabase/rollbacks/20261209100100_schedule_events_staff_only_base.sql
ALTER POLICY schedule_events_select_restrict ON public.schedule_events
USING (
  public.is_staff_or_admin() AND (organization_id = public.get_user_organization_id() OR public.is_license_admin())
);
