-- When the owner takes someone off a budget, that person keeps their own copy of what is theirs.
-- Only adds one new function. Nothing existing changes, and older versions of the app keep working. Safe to run twice.
--   The copy: their income and settings, everything they logged, and everything shared. A shared purchase keeps its full price and
--   records their part of it as "mine", which is what counts in their totals. Shared repeating expenses arrive switched off.
--   Left out: anything only the others logged, and the others' names, income and net worth.
-- It happens in one step with the removal: either both are done or neither.
CREATE OR REPLACE FUNCTION public.remove_member_copy(hid text, uid text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'pg_catalog','public' AS $$
DECLARE c text; cfg jsonb; pid text; me jsonb; cid text; r record; d jsonb; ids text[]; k int; n int; cents bigint; part bigint; t numeric; upto numeric; before numeric;
BEGIN
  IF uid IS NULL OR uid=auth.user_id() THEN RAISE EXCEPTION 'You cannot remove yourself'; END IF;
  c:=public.reset_code(hid);   -- also checks that the caller owns this budget
  PERFORM 1 FROM members m WHERE m.household_id=hid AND m.user_id=uid FOR UPDATE;
  IF NOT FOUND THEN RETURN c; END IF;   -- already removed: never copy twice
  SELECT x.data INTO cfg FROM docs x WHERE x.household_id=hid AND x.kind='cfg' AND x.id='main';
  pid:=cfg->'links'->>uid;
  IF pid IS NOT NULL AND jsonb_typeof(cfg->'people')='array' THEN
    SELECT p INTO me FROM jsonb_array_elements(cfg->'people') p WHERE p->>'id'=pid LIMIT 1;
  END IF;
  IF me IS NOT NULL THEN
    cid:=public.new_code();
    INSERT INTO households(id,name,owner) SELECT cid,'Copy of '||left(h.name,22),uid FROM households h WHERE h.id=hid;
    INSERT INTO members(household_id,user_id) VALUES(cid,uid);
    FOR r IN SELECT x.kind,x.id,x.data,x.updated_at FROM docs x WHERE x.household_id=hid AND x.kind IN('expense','goal','payoff') AND coalesce(nullif(x.data->>'who',''),'a') IN(pid,'shared') LOOP
      CONTINUE WHEN jsonb_typeof(r.data)<>'object';
      d:=r.data;
      BEGIN   -- a garbled record is left out, so it can never stop someone from being removed
      IF r.kind='expense' AND d->>'who'='shared' THEN
        -- the same sum the app does: the split it was logged with, among people still in the budget
        SELECT array_agg(s.v ORDER BY s.i) INTO ids FROM jsonb_array_elements_text(CASE WHEN jsonb_typeof(d->'split')='array' THEN d->'split' ELSE '[]' END) WITH ORDINALITY s(v,i)
          WHERE EXISTS(SELECT 1 FROM jsonb_array_elements(cfg->'people') p WHERE p->>'id'=s.v);
        IF ids IS NULL THEN SELECT array_agg(p->>'id' ORDER BY i) INTO ids FROM jsonb_array_elements(cfg->'people') WITH ORDINALITY x(p,i); END IF;
        k:=array_position(ids,pid);
        IF k IS NULL THEN CONTINUE; END IF;   -- shared between other people only
        cents:=(d->>'cents')::numeric::bigint;n:=cardinality(ids);part:=NULL;
        IF jsonb_typeof(d->'pcts')='object' THEN
          SELECT sum(greatest(0,w)),sum(greatest(0,w)) FILTER(WHERE i<=k),coalesce(sum(greatest(0,w)) FILTER(WHERE i<k),0) INTO t,upto,before
            FROM (SELECT o.i,CASE WHEN jsonb_typeof(d->'pcts'->o.v)='number' THEN (d->'pcts'->>o.v)::numeric ELSE 0 END w FROM unnest(ids) WITH ORDINALITY o(v,i)) z;
          IF t>0 THEN part:=floor(cents*upto/t+0.5)-floor(cents*before/t+0.5); END IF;
        END IF;
        IF part IS NULL THEN part:=cents/n+CASE WHEN k<=cents%n THEN 1 ELSE 0 END; END IF;
        d:=d||jsonb_build_object('mine',part);
      END IF;
      INSERT INTO docs(household_id,kind,id,data,updated_at) VALUES(cid,r.kind,r.id,(d-'split'-'pcts')||jsonb_build_object('who',pid),r.updated_at);
      EXCEPTION WHEN data_exception THEN NULL; END;
    END LOOP;
    -- payments and savings that point at something of the others'
    UPDATE docs x SET data=jsonb_set(x.data,'{pay}','""') WHERE x.household_id=cid AND x.kind='expense' AND coalesce(x.data->>'pay','')<>'' AND NOT EXISTS(SELECT 1 FROM docs y WHERE y.household_id=cid AND y.kind='payoff' AND y.id=x.data->>'pay');
    UPDATE docs x SET data=x.data-'goal' WHERE x.household_id=cid AND x.kind='expense' AND x.data ? 'goal' AND NOT EXISTS(SELECT 1 FROM docs y WHERE y.household_id=cid AND y.kind='goal' AND y.id=x.data->>'goal');
    DELETE FROM docs_history z WHERE z.household_id=cid;
    BEGIN
    INSERT INTO docs(household_id,kind,id,data) VALUES(cid,'cfg','main',
      (SELECT coalesce(jsonb_object_agg(e.key,e.value),'{}') FROM jsonb_each(cfg) e WHERE e.key IN('pFixed','pSpend','pSave','pInvest'))
      ||jsonb_build_object('people',jsonb_build_array(me),'links',jsonb_build_object(uid,pid),'onboarded',true,
        'handed',jsonb_build_object('name',(SELECT h.name FROM households h WHERE h.id=hid),'at',now()),
        'bills',(SELECT coalesce(jsonb_agg(CASE WHEN b->>'who'='shared' THEN (b-'pcts'-'split')||jsonb_build_object('who',pid,'off',true) ELSE b END ORDER BY i),'[]')
          FROM jsonb_array_elements(CASE WHEN jsonb_typeof(cfg->'bills')='array' THEN cfg->'bills' ELSE '[]' END) WITH ORDINALITY x(b,i) WHERE coalesce(b->>'who','a') IN(pid,'shared')),
        -- a repeat that was skipped, or handed to someone else for a month, must not be added again
        'billSkip',(SELECT coalesce(jsonb_agg(DISTINCT s),'[]') FROM (
            SELECT jsonb_array_elements_text(CASE WHEN jsonb_typeof(cfg->'billSkip')='array' THEN cfg->'billSkip' ELSE '[]' END) s
            UNION SELECT x.id FROM docs x WHERE x.household_id=hid AND x.kind='expense' AND x.id LIKE 'r-%' AND NOT EXISTS(SELECT 1 FROM docs y WHERE y.household_id=cid AND y.kind='expense' AND y.id=x.id)) q),
        'reports',(SELECT coalesce(jsonb_object_agg(e.key,(e.value-'inc')||jsonb_build_object('inc',jsonb_build_object('all',e.value->'inc'->pid,pid,e.value->'inc'->pid))),'{}')
          FROM jsonb_each(CASE WHEN jsonb_typeof(cfg->'reports')='object' THEN cfg->'reports' ELSE '{}' END) e WHERE jsonb_typeof(e.value->'inc'->pid)='number')));
    EXCEPTION WHEN data_exception THEN   -- garbled settings: keep the person and start the rest fresh
      INSERT INTO docs(household_id,kind,id,data) VALUES(cid,'cfg','main',jsonb_build_object('people',jsonb_build_array(me),'links',jsonb_build_object(uid,pid),'onboarded',true,'handed',jsonb_build_object('name',(SELECT h.name FROM households h WHERE h.id=hid),'at',now())));
    END;
  END IF;
  DELETE FROM members m WHERE m.household_id=hid AND m.user_id=uid;
  RETURN c;
END $$;
REVOKE ALL ON FUNCTION public.remove_member_copy(text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.remove_member_copy(text,text) TO authenticated;
NOTIFY pgrst, 'reload schema';
