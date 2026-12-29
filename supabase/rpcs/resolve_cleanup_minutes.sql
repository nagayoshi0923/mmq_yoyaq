-- 片付け時間（公演の後に空ける分）。準備時間の resolve_preparation_minutes と同じ継承（MMQ の既定 0）。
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
