-- Data safety for Common Cents. Runs inside the database, so it protects every version of the app.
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
ALTER TABLE public.docs_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.docs_history FROM PUBLIC, authenticated;

-- 2. Budget settings can be changed but never blanked.
CREATE OR REPLACE FUNCTION public.docs_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE alive boolean; olds jsonb; news jsonb;
BEGIN
  SELECT EXISTS(SELECT 1 FROM households WHERE id=OLD.household_id) INTO alive;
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
    DELETE FROM docs_history WHERE household_id=OLD.household_id AND kind=OLD.kind AND id=OLD.id AND replaced_at<now()-interval '90 days';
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

COMMIT;

-- 4. Nobody can erase a budget that other people are still in. They can leave it instead.
CREATE OR REPLACE FUNCTION public.delete_household(code text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  PERFORM 1 FROM households WHERE id=code FOR UPDATE;   -- a person joining at this moment waits, so they are never missed
  IF NOT EXISTS(SELECT 1 FROM members WHERE household_id=code AND user_id=auth.user_id()) THEN RAISE EXCEPTION 'You are not in this budget'; END IF;
  IF (SELECT count(*) FROM members WHERE household_id=code)>1 THEN RAISE EXCEPTION 'Other people are still in this budget. You can leave it instead.'; END IF;
  DELETE FROM households WHERE id=code;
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
