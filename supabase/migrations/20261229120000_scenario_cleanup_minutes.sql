-- 作品ごとの「片付け時間（分）」（2026-12-29 えいきち「シナリオに片付け時間を設定できるようにして」）。
-- 準備時間（preparation_minutes）は「その公演の前に空ける時間」。片付け時間は「その公演の後に空ける時間」。
-- 前後に並ぶ公演 A → B の間に必要な時間 = A の片付け時間 + B の準備時間。
-- 設定は準備時間と同じ仕組み（operating_setting_overrides、MMQ の既定 0 → 組織 → 店舗 → 作品 → 公演）。
-- 既定は 0 分なので、設定していない作品の動きは今までと同じ。
-- 関数は全文を置き換えず、今の本文（pg_get_functiondef）に片付け時間だけを足す。足し済みなら何もしない。
BEGIN;

-- 1. 既定値と許可リスト
DO $patch$
DECLARE
  v_def text;
BEGIN
  v_def := pg_get_functiondef('public.get_operating_setting_default(text)'::regprocedure);
  IF position('"cleanup_minutes"' IN v_def) = 0 THEN
    IF position('}''::jsonb->p_key' IN v_def) = 0 THEN RAISE EXCEPTION 'get_operating_setting_default の形が想定と違います'; END IF;
    EXECUTE replace(v_def, '}''::jsonb->p_key', ',"cleanup_minutes":0}''::jsonb->p_key');
  END IF;

  v_def := pg_get_functiondef('public.resolve_operating_setting(uuid, text, jsonb, uuid, uuid, uuid)'::regprocedure);
  IF position('''cleanup_minutes''' IN v_def) = 0 THEN
    IF v_def !~ 'v_keys constant text\[\] := ARRAY\[[^]]*\];' THEN
      RAISE EXCEPTION 'resolve_operating_setting の形が想定と違います';
    END IF;
    v_def := regexp_replace(v_def, '(v_keys constant text\[\] := ARRAY\[[^]]*)\];', '\1,''cleanup_minutes''];');
    EXECUTE v_def;
  END IF;
END $patch$;

-- 2. 片付け時間を求める（準備時間の resolve_preparation_minutes と同じ引数・同じ継承）
CREATE OR REPLACE FUNCTION public.resolve_cleanup_minutes(p_organization_id uuid,p_store_id uuid,p_scenario_lookup_id uuid,p_event_id uuid DEFAULT NULL)
RETURNS integer LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE scenario_id uuid;
BEGIN
 IF p_event_id IS NOT NULL THEN
   RETURN coalesce((public.resolve_operating_setting(p_organization_id,'cleanup_minutes','0'::jsonb,NULL,NULL,p_event_id)->>'value')::integer,0);
 END IF;
 SELECT s.id INTO scenario_id FROM organization_scenarios s WHERE s.organization_id=p_organization_id
   AND (s.id=p_scenario_lookup_id OR s.scenario_master_id=p_scenario_lookup_id)
 ORDER BY (s.id=p_scenario_lookup_id) DESC LIMIT 1;
 RETURN coalesce((public.resolve_operating_setting(p_organization_id,'cleanup_minutes','0'::jsonb,p_store_id,scenario_id,NULL)->>'value')::integer,0);
END $$;
REVOKE ALL ON FUNCTION public.resolve_cleanup_minutes(uuid,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_cleanup_minutes(uuid,uuid,uuid,uuid) TO service_role;

-- 3. 空き判定の各関数に片付け時間を足す
DO $patch$
DECLARE
  v_def text;
  v_old text;
  v_new text;
  v_fn regprocedure;
  -- 置き換え 1 か所を確かめて行う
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
    IF position('resolve_cleanup_minutes' IN v_def) > 0 AND position(r.new_text IN v_def) > 0 THEN CONTINUE; END IF;
    IF (length(v_def) - length(replace(v_def, r.old_text, ''))) / length(r.old_text) <> 1 THEN
      RAISE EXCEPTION '% の形が想定と違います: %', r.fn, r.old_text;
    END IF;
    EXECUTE replace(v_def, r.old_text, r.new_text);
  END LOOP;
END $patch$;

-- 4. お客様画面の空き判定用（準備時間に加えて片付け時間も返す。予約・顧客の情報は返さない）
CREATE OR REPLACE FUNCTION public.get_public_preparation_context(p_organization_id uuid,p_scenario_lookup_id uuid,p_start_date date,p_end_date date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE store_values jsonb; event_values jsonb; store_cleanup jsonb; event_cleanup jsonb;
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
 SELECT COALESCE(jsonb_object_agg(s.id,public.resolve_preparation_minutes(p_organization_id,s.id,p_scenario_lookup_id,NULL)),'{}'::jsonb),
        COALESCE(jsonb_object_agg(s.id,public.resolve_cleanup_minutes(p_organization_id,s.id,p_scenario_lookup_id,NULL)),'{}'::jsonb)
 INTO store_values, store_cleanup FROM stores s WHERE s.organization_id=p_organization_id AND s.status='active';
 SELECT COALESCE(jsonb_object_agg(e.id,public.resolve_preparation_minutes(p_organization_id,NULL,NULL,e.id)),'{}'::jsonb),
        COALESCE(jsonb_object_agg(e.id,public.resolve_cleanup_minutes(p_organization_id,NULL,NULL,e.id)),'{}'::jsonb)
 INTO event_values, event_cleanup FROM schedule_events e JOIN stores s ON s.id=e.store_id AND s.organization_id=e.organization_id
 WHERE e.organization_id=p_organization_id AND NOT e.is_cancelled AND s.status='active' AND e.date BETWEEN p_start_date - 2 AND p_end_date + 2;
 RETURN jsonb_build_object('stores',store_values,'events',event_values,'cleanup_stores',store_cleanup,'cleanup_events',event_cleanup);
END $$;
REVOKE ALL ON FUNCTION public.get_public_preparation_context(uuid,uuid,date,date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_preparation_context(uuid,uuid,date,date) TO anon,authenticated,service_role;

COMMIT;
