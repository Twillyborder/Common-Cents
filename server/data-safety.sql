-- Data safety for Sown. Runs inside the database, so it protects every version of the app.
-- Safe to run twice.
BEGIN;

-- 1. Every change or deletion keeps the previous version for 90 days. Only the database owner can read this.
--    Deleting a whole budget deletes its history too.
CREATE TABLE IF NOT EXISTS public.docs_history(
  n bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  household_id text NOT NULL REFERENCES public.households(id) ON DELETE CASCADE,
  kind text NOT NULL, id text NOT NULL, data jsonb NOT NULL, op text NOT NULL,
  was_saved_at timestamptz, replaced_at timestamptz NOT NULL DEFAULT now(), by_user text);
CREATE INDEX IF NOT EXISTS docs_history_doc ON public.docs_history(household_id,kind,id,replaced_at);
CREATE INDEX IF NOT EXISTS docs_history_age ON public.docs_history(replaced_at);
ALTER TABLE public.docs_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.docs_history FROM PUBLIC, authenticated;

-- 2. Budget settings can be changed but never blanked.
CREATE OR REPLACE FUNCTION public.docs_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE alive boolean; olds jsonb; news jsonb;
BEGIN
  SELECT EXISTS(SELECT 1 FROM households WHERE id=OLD.household_id) INTO alive;
  IF current_setting('sown.erasing',true)='on' THEN IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW; END IF;   -- delete_account() only
  IF TG_OP='DELETE' THEN
    IF alive THEN
      IF OLD.kind='cfg' AND OLD.id='main' THEN RAISE EXCEPTION 'budget settings cannot be deleted'; END IF;
      INSERT INTO docs_history(household_id,kind,id,data,op,was_saved_at,by_user) VALUES(OLD.household_id,OLD.kind,OLD.id,OLD.data,'delete',OLD.updated_at,auth.user_id());
    END IF;
    RETURN OLD;
  END IF;
  IF OLD.kind='cfg' AND OLD.id='main' THEN
    olds:=CASE WHEN jsonb_typeof(OLD.data->'people')='array' THEN OLD.data->'people' ELSE '[]'::jsonb END;
    news:=CASE WHEN jsonb_typeof(NEW.data->'people')='array' THEN NEW.data->'people' ELSE '[]'::jsonb END;
    -- a real edit always keeps at least one of the same people; a reset replaces them all
    IF jsonb_array_length(olds)>0 AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(olds) o JOIN jsonb_array_elements(news) p ON o->>'id'=p->>'id') THEN
      RAISE EXCEPTION 'blocked: this would erase the saved budget settings';
    END IF;
    -- the starter people ("Me" and "Partner" with no income) may never replace real ones
    IF news @> '[{"id":"a","name":"Me","income":0},{"id":"b","name":"Partner","income":0}]' AND NOT olds @> '[{"id":"a","name":"Me","income":0},{"id":"b","name":"Partner","income":0}]' THEN
      RAISE EXCEPTION 'blocked: this would erase the saved budget settings';
    END IF;
    -- anything the app left out is kept, for the budget and for each person
    NEW.data:=OLD.data||NEW.data;
    IF jsonb_array_length(news)>0 THEN
      NEW.data:=jsonb_set(NEW.data,'{people}',(SELECT jsonb_agg(coalesce((SELECT o FROM jsonb_array_elements(olds) o WHERE o->>'id'=p->>'id' LIMIT 1),'{}'::jsonb)||p ORDER BY i)
        FROM jsonb_array_elements(news) WITH ORDINALITY x(p,i)));
    END IF;
  END IF;
  IF OLD.data IS DISTINCT FROM NEW.data THEN
    INSERT INTO docs_history(household_id,kind,id,data,op,was_saved_at,by_user) VALUES(OLD.household_id,OLD.kind,OLD.id,OLD.data,'update',OLD.updated_at,auth.user_id());
    DELETE FROM docs_history WHERE replaced_at<now()-interval '90 days';   -- every budget, deleted entries too: nothing is kept past 90 days
  END IF;
  RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION public.docs_guard() FROM PUBLIC;
DROP TRIGGER IF EXISTS docs_guard ON public.docs;
CREATE TRIGGER docs_guard BEFORE UPDATE OR DELETE ON public.docs FOR EACH ROW EXECUTE FUNCTION public.docs_guard();

-- 3. If the database does not know yet who is asking (such as while waking up), fail loudly instead of answering "nothing here".
CREATE OR REPLACE FUNCTION public.is_member(hid text) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF auth.user_id() IS NULL THEN RAISE EXCEPTION 'sign-in not ready, try again'; END IF;
  RETURN EXISTS(SELECT 1 FROM members m WHERE m.household_id=hid AND m.user_id=auth.user_id());
END $f$;
REVOKE ALL ON FUNCTION public.is_member(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_member(text) TO authenticated;

COMMIT;

-- 4. Nobody can erase a budget that other people are still in. They can leave it instead.
CREATE OR REPLACE FUNCTION public.delete_household(code text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  PERFORM 1 FROM households WHERE id=delete_household.code FOR UPDATE;   -- a person joining at this moment waits, so they are never missed
  IF NOT EXISTS(SELECT 1 FROM members WHERE household_id=delete_household.code AND user_id=auth.user_id()) THEN RAISE EXCEPTION 'You are not in this budget'; END IF;
  IF (SELECT count(*) FROM members WHERE household_id=delete_household.code)>1 THEN RAISE EXCEPTION 'Other people are still in this budget. You can leave it instead.'; END IF;
  DELETE FROM households WHERE id=delete_household.code;
END $f$;

-- 5. Everyone in a budget shares its data, except the owner's cash log and credit scores: only the owner can read or change those.
CREATE OR REPLACE FUNCTION public.can_use_doc(hid text,k text,did text) RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF NOT is_member(hid) THEN RETURN false; END IF;
  RETURN NOT(k='cfg' AND (did='credit' OR did LIKE 'cash-%')) OR EXISTS(SELECT 1 FROM households h WHERE h.id=hid AND (h.owner IS NULL OR h.owner=auth.user_id()));
END $f$;
REVOKE ALL ON FUNCTION public.can_use_doc(text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_use_doc(text,text,text) TO authenticated;
DROP POLICY IF EXISTS docs_all ON public.docs;
CREATE POLICY docs_all ON public.docs FOR ALL TO authenticated USING(can_use_doc(household_id,kind,id)) WITH CHECK(can_use_doc(household_id,kind,id));

-- Budget codes are the only way into someone else's budget, so they must be impossible to guess or predict:
-- 10 characters from 32, taken from the database's secure random source.
CREATE OR REPLACE FUNCTION public.new_code() RETURNS text LANGUAGE plpgsql VOLATILE SET search_path TO 'pg_catalog','public' AS $$
DECLARE code text; b bytea; i int; BEGIN
  LOOP
    code:='';b:=decode(replace(gen_random_uuid()::text,'-',''),'hex');
    FOREACH i IN ARRAY ARRAY[0,1,2,3,4,5,10,11,12,13] LOOP code:=code||substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789',1+get_byte(b,i)%32,1); END LOOP;
    EXIT WHEN NOT EXISTS(SELECT 1 FROM households WHERE id=code);
  END LOOP;
  RETURN code;
END $$;
REVOKE ALL ON FUNCTION public.new_code() FROM PUBLIC;
CREATE OR REPLACE FUNCTION public.create_household(hname text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE code text; BEGIN
  IF auth.user_id() IS NULL THEN RAISE EXCEPTION 'not signed in'; END IF;
  code:=new_code();
  INSERT INTO households(id,name,owner) VALUES(code,coalesce(nullif(trim(hname),''),'Our budget'),auth.user_id()::text);
  INSERT INTO members(household_id,user_id) VALUES(code,auth.user_id());
  RETURN code;
END $$;
CREATE OR REPLACE FUNCTION public.ensure_personal_household(hname text) RETURNS TABLE(pid text,is_new boolean) LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE uid text:=auth.user_id(); code text; BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'not signed in'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('personal:'||uid));
  SELECT h.id INTO code FROM households h JOIN members m ON m.household_id=h.id AND m.user_id=uid WHERE h.personal AND h.owner=uid LIMIT 1;
  IF code IS NOT NULL THEN RETURN QUERY SELECT code,false; RETURN; END IF;
  code:=new_code();
  INSERT INTO households(id,name,owner,personal) VALUES(code,coalesce(nullif(trim(hname),''),'My budget'),uid,true);
  INSERT INTO members(household_id,user_id) VALUES(code,uid);
  RETURN QUERY SELECT code,true;
END $$;

-- Budget codes can be changed. The code is separate from the budget's id, so a new code never touches the data.
ALTER TABLE public.households ADD COLUMN IF NOT EXISTS code text;
UPDATE public.households SET code=id WHERE code IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS households_code ON public.households(code);
CREATE OR REPLACE FUNCTION public.household_code() RETURNS trigger LANGUAGE plpgsql SET search_path TO 'public' AS $$ BEGIN IF NEW.code IS NULL THEN NEW.code:=NEW.id; END IF; RETURN NEW; END $$;
DROP TRIGGER IF EXISTS household_code ON public.households;
CREATE TRIGGER household_code BEFORE INSERT ON public.households FOR EACH ROW EXECUTE FUNCTION public.household_code();
GRANT SELECT(code) ON public.households TO authenticated;

CREATE OR REPLACE FUNCTION public.new_code() RETURNS text LANGUAGE plpgsql VOLATILE SET search_path TO 'pg_catalog','public' AS $$
DECLARE c text; b bytea; i int; BEGIN
  LOOP
    c:='';b:=decode(replace(gen_random_uuid()::text,'-',''),'hex');
    FOREACH i IN ARRAY ARRAY[0,1,2,3,4,5,10,11,12,13] LOOP c:=c||substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789',1+get_byte(b,i)%32,1); END LOOP;
    EXIT WHEN NOT EXISTS(SELECT 1 FROM households h WHERE h.id=c OR h.code=c);
  END LOOP;
  RETURN c;
END $$;
REVOKE ALL ON FUNCTION public.new_code() FROM PUBLIC, authenticated;

-- Join with the current code only. Returns the budget's id.
CREATE OR REPLACE FUNCTION public.join_household(code text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE hid text; BEGIN
  IF auth.user_id() IS NULL THEN RAISE EXCEPTION 'not signed in'; END IF;
  SELECT h.id INTO hid FROM households h WHERE h.code=upper(trim(join_household.code)) FOR SHARE;
  IF hid IS NULL THEN RAISE EXCEPTION 'no such budget'; END IF;
  INSERT INTO members(household_id,user_id) VALUES(hid,auth.user_id()) ON CONFLICT DO NOTHING;
  RETURN hid;
END $$;

-- Only the person whose budget it is can change its code or remove someone. Removing someone also changes the code.
CREATE OR REPLACE FUNCTION public.reset_code(hid text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c text; BEGIN
  IF auth.user_id() IS NULL THEN RAISE EXCEPTION 'not signed in'; END IF;
  PERFORM 1 FROM households h WHERE h.id=hid AND h.owner=auth.user_id() FOR UPDATE;
  IF NOT FOUND OR NOT is_member(hid) THEN RAISE EXCEPTION 'Only the owner of this budget can do that'; END IF;
  c:=new_code();UPDATE households h SET code=c WHERE h.id=hid;RETURN c;
END $$;
CREATE OR REPLACE FUNCTION public.remove_member(hid text, uid text) RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c text; BEGIN
  IF uid=auth.user_id() THEN RAISE EXCEPTION 'You cannot remove yourself'; END IF;
  c:=reset_code(hid);
  DELETE FROM members m WHERE m.household_id=hid AND m.user_id=uid;
  RETURN c;
END $$;

-- Delete an account and everything that belongs only to it. Shared budgets stay for the other people in them,
-- without this person's sign-in link or private numbers. Needs a sign-in from the last 10 minutes.
-- without_person: only the name, id and income of the person stay (the budget is worked out from income). Everything else on them goes, so
--   anything a later version of the app keeps there (as net worth and field sharing did) is erased too. "pids" is every person in this budget
--   the account was ever linked to, because older versions may have lost the link. Someone linked to another account is never touched.
CREATE OR REPLACE FUNCTION public.without_person(d jsonb, uid text, pids text[]) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path TO 'pg_catalog','public' AS $$
  SELECT CASE WHEN jsonb_typeof(d)<>'object' THEN d ELSE d
    ||CASE WHEN jsonb_typeof(d->'links')='object' THEN jsonb_build_object('links',(d->'links')-uid) ELSE '{}' END
    ||CASE WHEN jsonb_typeof(d->'tabs')='object' THEN jsonb_build_object('tabs',(d->'tabs')-uid) ELSE '{}' END
    ||CASE WHEN jsonb_typeof(d->'people')='array' THEN jsonb_build_object('people',(SELECT coalesce(jsonb_agg(
        CASE WHEN jsonb_typeof(p)='object' AND p->>'id'=ANY(pids)
          AND NOT EXISTS(SELECT 1 FROM jsonb_each_text(CASE WHEN jsonb_typeof(d->'links')='object' THEN d->'links' ELSE '{}' END) l WHERE l.key<>uid AND l.value=p->>'id')
        THEN (SELECT jsonb_object_agg(e.key,e.value) FROM jsonb_each(CASE WHEN jsonb_typeof(p)='object' THEN p ELSE '{}' END) e WHERE e.key IN('id','name','income')) ELSE p END ORDER BY i),'[]')
        FROM jsonb_array_elements(CASE WHEN jsonb_typeof(d->'people')='array' THEN d->'people' ELSE '[]' END) WITH ORDINALITY x(p,i))) ELSE '{}' END END $$;
REVOKE ALL ON FUNCTION public.without_person(jsonb,text,text[]) FROM PUBLIC;
CREATE OR REPLACE FUNCTION public.delete_account() RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE me text:=auth.user_id(); r record; heir text; busy boolean; pids text[]; mail text; BEGIN
  IF me IS NULL THEN RAISE EXCEPTION 'not signed in'; END IF;
  IF NOT EXISTS(SELECT 1 FROM neon_auth.session s WHERE s."userId"::text=me AND s."createdAt">now()-interval '10 minutes') THEN RAISE EXCEPTION 'Enter your password again first'; END IF;
  IF to_regclass('public.subscriptions') IS NOT NULL THEN
    EXECUTE 'SELECT EXISTS(SELECT 1 FROM public.subscriptions WHERE user_id=$1 AND status IN(''active'',''trialing'',''past_due'') AND NOT coalesce(cancel_at_period_end,false))' INTO busy USING me;
    IF busy THEN RAISE EXCEPTION 'Cancel Premium first, so you are not charged again'; END IF;
  END IF;
  PERFORM set_config('sown.erasing','on',true);
  -- every budget they are in, and every one they left or were taken off that still knows them
  FOR r IN SELECT h.id,h.owner,EXISTS(SELECT 1 FROM members m WHERE m.household_id=h.id AND m.user_id=me) inside FROM households h WHERE h.owner=me OR h.id IN(
      SELECT m.household_id FROM members m WHERE m.user_id=me
      UNION SELECT d.household_id FROM docs d WHERE d.kind='cfg' AND d.id='main' AND (d.data->'links' ? me OR d.data->'tabs' ? me)
      UNION SELECT x.household_id FROM docs_history x WHERE x.kind='cfg' AND x.id='main' AND (x.data->'links' ? me OR x.data->'tabs' ? me)) ORDER BY h.id FOR UPDATE OF h LOOP
    SELECT m.user_id INTO heir FROM members m WHERE m.household_id=r.id AND m.user_id<>me ORDER BY m.joined_at LIMIT 1;
    -- nobody else is in it: erase it, unless it is a budget they left that was somebody else's too
    IF heir IS NULL AND (r.inside OR r.owner=me OR NOT EXISTS(SELECT 1 FROM docs d,jsonb_object_keys(CASE WHEN jsonb_typeof(d.data->'links')='object' THEN d.data->'links' ELSE '{}' END) k WHERE d.household_id=r.id AND d.kind='cfg' AND d.id='main' AND k<>me)) THEN
      DELETE FROM households WHERE id=r.id; CONTINUE; END IF;
    IF r.owner=me THEN
      DELETE FROM docs WHERE household_id=r.id AND kind='cfg' AND (id='credit' OR id LIKE 'cash-%');
      DELETE FROM docs_history WHERE household_id=r.id AND kind='cfg' AND (id='credit' OR id LIKE 'cash-%');
      UPDATE households SET owner=heir,personal=false WHERE id=r.id;
    END IF;
    SELECT coalesce(array_agg(DISTINCT q.p) FILTER(WHERE q.p IS NOT NULL),'{}') INTO pids FROM (
      SELECT d.data->'links'->>me p FROM docs d WHERE d.household_id=r.id AND d.kind='cfg' AND d.id='main'
      UNION ALL SELECT x.data->'links'->>me FROM docs_history x WHERE x.household_id=r.id AND x.kind='cfg' AND x.id='main') q;
    UPDATE docs SET data=without_person(data,me,pids),updated_at=now() WHERE household_id=r.id AND kind='cfg' AND id='main';
    UPDATE docs_history SET data=without_person(data,me,pids) WHERE household_id=r.id AND kind='cfg' AND id='main';
  END LOOP;
  UPDATE docs_history SET by_user=NULL WHERE by_user=me;
  FOR r IN SELECT c.table_name t FROM information_schema.columns c JOIN information_schema.tables b ON b.table_schema=c.table_schema AND b.table_name=c.table_name AND b.table_type='BASE TABLE' WHERE c.table_schema='public' AND c.column_name='user_id' LOOP
    EXECUTE format('DELETE FROM public.%I WHERE user_id::text=$1',r.t) USING me;
  END LOOP;
  -- codes and links waiting to be used: password resets are kept by account, emailed codes by address
  SELECT lower(u.email) INTO mail FROM neon_auth."user" u WHERE u.id::text=me;
  DELETE FROM neon_auth.verification v WHERE v.value=me OR right(lower(v.identifier),length(mail)+5)='-otp-'||mail;
  DELETE FROM neon_auth."user" u WHERE u.id::text=me;
  PERFORM set_config('sown.erasing','',true);
  RETURN true;
END $$;
DROP FUNCTION IF EXISTS public.without_person(jsonb,text);   -- the older version, no longer used
-- accounts deleted before this: take their id off the earlier versions they saved in budgets they had left
UPDATE public.docs_history x SET by_user=NULL WHERE by_user IS NOT NULL AND NOT EXISTS(SELECT 1 FROM neon_auth."user" u WHERE u.id::text=x.by_user);
REVOKE ALL ON FUNCTION public.join_household(text), public.reset_code(text), public.remove_member(text,text), public.delete_account() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.join_household(text), public.reset_code(text), public.remove_member(text,text), public.delete_account() TO authenticated;
