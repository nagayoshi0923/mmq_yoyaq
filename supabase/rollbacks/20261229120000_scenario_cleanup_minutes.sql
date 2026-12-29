-- 20261229120000_scenario_cleanup_minutes の巻き戻し。
-- 空き判定の各関数から片付け時間を外し、設定キー cleanup_minutes を許可リスト・既定値から外し、resolve_cleanup_minutes を消す。
-- 画面を先に旧版へ戻すこと（新しい画面は cleanup_minutes の保存を試みる。戻した後は設定の保存で「不明な項目」になる）。
-- operating_setting_overrides に入った cleanup_minutes の値は残す（読まれなくなるだけ。もう一度適用すれば元に戻る）。
BEGIN;
DO $patch$
DECLARE
  v_def text;
  v_fn regprocedure;
  r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    -- 貸切の承認: 既存の公演の後にその公演の片付け、承認する公演の後にこの作品の片付け
    ('public.approve_private_booking(uuid, date, time without time zone, time without time zone, uuid, uuid, jsonb, text, text, uuid)',
     'make_interval(mins => public.resolve_preparation_minutes(v_org_id,NULL,NULL,id))',
     'make_interval(mins => public.resolve_preparation_minutes(v_org_id,NULL,NULL,id) + public.resolve_cleanup_minutes(v_org_id,p_selected_store_id,v_reservation.scenario_master_id,NULL))'),
    ('public.approve_private_booking(uuid, date, time without time zone, time without time zone, uuid, uuid, jsonb, text, text, uuid)',
     'make_interval(mins => public.resolve_preparation_minutes(v_org_id,p_selected_store_id,v_reservation.scenario_master_id,NULL))',
     'make_interval(mins => public.resolve_preparation_minutes(v_org_id,p_selected_store_id,v_reservation.scenario_master_id,NULL) + public.resolve_cleanup_minutes(v_org_id,NULL,NULL,id))'),
    -- 貸切の申し込み
    ('public.create_private_booking_request(uuid, uuid, text, text, text, integer, jsonb, text, text, uuid)',
     'make_interval(mins => public.resolve_preparation_minutes(v_org_id,NULL,NULL,event.id))',
     'make_interval(mins => public.resolve_preparation_minutes(v_org_id,NULL,NULL,event.id) + public.resolve_cleanup_minutes(v_org_id,v_store_uuid,COALESCE(v_scenario_master_id,p_scenario_id),NULL))'),
    ('public.create_private_booking_request(uuid, uuid, text, text, text, integer, jsonb, text, text, uuid)',
     'make_interval(mins => public.resolve_preparation_minutes(v_org_id,v_store_uuid,COALESCE(v_scenario_master_id,p_scenario_id),NULL))',
     'make_interval(mins => public.resolve_preparation_minutes(v_org_id,v_store_uuid,COALESCE(v_scenario_master_id,p_scenario_id),NULL) + public.resolve_cleanup_minutes(v_org_id,NULL,NULL,event.id))'),
    -- 貸切グループの希望店舗の変更
    ('public.private_group_set_preferred_stores(uuid, uuid[], uuid[])',
     'make_interval(mins=>public.resolve_preparation_minutes(g.organization_id,NULL,NULL,e.id))',
     'make_interval(mins=>public.resolve_preparation_minutes(g.organization_id,NULL,NULL,e.id)+public.resolve_cleanup_minutes(g.organization_id,choice.store_id,g.scenario_master_id,NULL))'),
    ('public.private_group_set_preferred_stores(uuid, uuid[], uuid[])',
     'make_interval(mins=>public.resolve_preparation_minutes(g.organization_id,choice.store_id,g.scenario_master_id,NULL))',
     'make_interval(mins=>public.resolve_preparation_minutes(g.organization_id,choice.store_id,g.scenario_master_id,NULL)+public.resolve_cleanup_minutes(g.organization_id,NULL,NULL,e.id))'),
    -- 貸切の空き枠（お客様の画面・候補の追加・保存時の確認が使う）
    ('public.private_booking_slot_store_fit(uuid, uuid, jsonb, uuid[], date, boolean, text, integer)',
     ' prep integer; special boolean;',
     ' prep integer; cleanup integer; special boolean;'),
    ('public.private_booking_slot_store_fit(uuid, uuid, jsonb, uuid[], date, boolean, text, integer)',
     'prep:=public.resolve_preparation_minutes(p_org,st.id,p_scenario_id,NULL);',
     'prep:=public.resolve_preparation_minutes(p_org,st.id,p_scenario_id,NULL);'||E'\n  cleanup:=public.resolve_cleanup_minutes(p_org,st.id,p_scenario_id,NULL);'),
    ('public.private_booking_slot_store_fit(uuid, uuid, jsonb, uuid[], date, boolean, text, integer)',
     'int4range(r.s-public.resolve_preparation_minutes(p_org,NULL,NULL,r.id),r.e+prep)',
     'int4range(r.s-public.resolve_preparation_minutes(p_org,NULL,NULL,r.id)-cleanup,r.e+public.resolve_cleanup_minutes(p_org,NULL,NULL,r.id)+prep)')
  ) AS t(fn, old_text, new_text)
  LOOP
    v_fn := r.fn::regprocedure;
    v_def := pg_get_functiondef(v_fn);
    IF position(r.new_text IN v_def) = 0 THEN CONTINUE; END IF;
    EXECUTE replace(v_def, r.new_text, r.old_text);
  END LOOP;

  v_def := pg_get_functiondef('public.get_operating_setting_default(text)'::regprocedure);
  IF position(',"cleanup_minutes":0' IN v_def) > 0 THEN
    EXECUTE replace(v_def, ',"cleanup_minutes":0', '');
  END IF;
  v_def := pg_get_functiondef('public.resolve_operating_setting(uuid, text, jsonb, uuid, uuid, uuid)'::regprocedure);
  IF position(',''cleanup_minutes''' IN v_def) > 0 THEN
    EXECUTE replace(v_def, ',''cleanup_minutes''', '');
  END IF;
END $patch$;

CREATE OR REPLACE FUNCTION public.get_public_preparation_context(p_organization_id uuid,p_scenario_lookup_id uuid,p_start_date date,p_end_date date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE store_values jsonb; event_values jsonb;
BEGIN
 IF p_start_date IS NULL OR p_end_date IS NULL OR p_end_date<p_start_date OR p_end_date-p_start_date>180 THEN
   RAISE EXCEPTION 'INVALID_AVAILABILITY_RANGE' USING ERRCODE='P0041';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM organizations WHERE id=p_organization_id AND is_active AND booking_site_status='approved') THEN
   RAISE EXCEPTION 'organization not found' USING ERRCODE='42501';
 END IF;
 IF NOT EXISTS(SELECT 1 FROM organization_scenarios WHERE organization_id=p_organization_id
    AND (id=p_scenario_lookup_id OR scenario_master_id=p_scenario_lookup_id)) THEN
   RAISE EXCEPTION 'scenario not found' USING ERRCODE='42501';
 END IF;
 SELECT COALESCE(jsonb_object_agg(s.id,public.resolve_preparation_minutes(p_organization_id,s.id,p_scenario_lookup_id,NULL)),'{}'::jsonb)
 INTO store_values FROM stores s WHERE s.organization_id=p_organization_id AND s.status='active';
 SELECT COALESCE(jsonb_object_agg(e.id,public.resolve_preparation_minutes(p_organization_id,NULL,NULL,e.id)),'{}'::jsonb)
 INTO event_values FROM schedule_events e JOIN stores s ON s.id=e.store_id AND s.organization_id=e.organization_id
 WHERE e.organization_id=p_organization_id AND NOT e.is_cancelled AND s.status='active' AND e.date BETWEEN p_start_date - 2 AND p_end_date + 2;
 RETURN jsonb_build_object('stores',store_values,'events',event_values);
END $$;
REVOKE ALL ON FUNCTION public.get_public_preparation_context(uuid,uuid,date,date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_preparation_context(uuid,uuid,date,date) TO anon,authenticated,service_role;

DROP FUNCTION IF EXISTS public.resolve_cleanup_minutes(uuid,uuid,uuid,uuid);
COMMIT;
