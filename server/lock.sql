-- The lock: budgets that only their owner can read. The app scrambles each record before sending it (see backend-neon.js).
-- The database never gets the code, so it can't check what is inside. It only makes sure that a locked budget never holds a readable record.
-- Safe to run twice. Adds one column, one function and two triggers. Budgets that are not locked work as before, in every version of the app.
-- Run this BEFORE the app version that has the lock goes out. Needs speed.sql.
BEGIN;
ALTER TABLE public.households ADD COLUMN IF NOT EXISTS locked boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION public.is_scrambled(d jsonb) RETURNS boolean LANGUAGE sql IMMUTABLE SET search_path TO 'pg_catalog' AS $$
  SELECT coalesce(jsonb_typeof(d)='object' AND d->'enc'='1'::jsonb AND jsonb_typeof(d->'iv')='string' AND jsonb_typeof(d->'ct')='string' AND (d-'enc'-'iv'-'ct')='{}'::jsonb,false) $$;
REVOKE ALL ON FUNCTION public.is_scrambled(jsonb) FROM PUBLIC;

-- An older version of the app, or a phone without the code, can never put a readable record into a locked budget or a scrambled one into any other.
CREATE OR REPLACE FUNCTION public.docs_lock() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE l boolean;
BEGIN
  IF current_setting('sown.erasing',true)='on' THEN RETURN NEW; END IF;   -- set_lock() and delete_account() only
  SELECT h.locked INTO l FROM households h WHERE h.id=NEW.household_id FOR SHARE;   -- waits for a lock being turned on or off right now
  IF l AND NOT is_scrambled(NEW.data) THEN RAISE EXCEPTION 'blocked: this budget is locked'; END IF;
  IF NOT l AND is_scrambled(NEW.data) THEN RAISE EXCEPTION 'blocked: this budget is not locked'; END IF;
  RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION public.docs_lock() FROM PUBLIC;
DROP TRIGGER IF EXISTS docs_lock ON public.docs;
CREATE TRIGGER docs_lock BEFORE INSERT OR UPDATE ON public.docs FOR EACH ROW EXECUTE FUNCTION public.docs_lock();

-- Nobody else can join a locked budget: they could not read it.
CREATE OR REPLACE FUNCTION public.members_lock() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF (SELECT h.locked FROM households h WHERE h.id=NEW.household_id FOR SHARE)
    AND NOT EXISTS(SELECT 1 FROM members m WHERE m.household_id=NEW.household_id AND m.user_id=NEW.user_id) THEN RAISE EXCEPTION 'This budget is locked by its owner, so nobody can join it.'; END IF;
  RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION public.members_lock() FROM PUBLIC;
DROP TRIGGER IF EXISTS members_lock ON public.members;
CREATE TRIGGER members_lock BEFORE INSERT ON public.members FOR EACH ROW EXECUTE FUNCTION public.members_lock();

-- Turns the lock on or off. The app sends the whole budget back in its new form, and either all of it is replaced or nothing is.
-- "stamp" is the change mark from just before the app read the budget: if anything was saved since, nothing happens and the app tries again.
CREATE OR REPLACE FUNCTION public.set_lock(hid text, turn_on boolean, stamp text, rows jsonb) RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE have int; sent int; hit int;
BEGIN
  IF auth.user_id() IS NULL THEN RAISE EXCEPTION 'not signed in'; END IF;
  IF turn_on IS NULL OR stamp IS NULL OR coalesce(jsonb_typeof(rows),'')<>'array' THEN RAISE EXCEPTION 'Nothing was changed: the request was not complete'; END IF;
  IF NOT is_member(hid) THEN RAISE EXCEPTION 'You are not in this budget'; END IF;
  PERFORM 1 FROM docs d WHERE d.household_id=hid ORDER BY d.kind,d.id FOR UPDATE;
  PERFORM 1 FROM households h WHERE h.id=hid AND h.owner=auth.user_id() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Only the owner of this budget can do that'; END IF;
  IF (SELECT count(*) FROM members m WHERE m.household_id=hid)<>1 THEN RAISE EXCEPTION 'Only a budget with one person in it can be locked'; END IF;
  IF (SELECT h.locked FROM households h WHERE h.id=hid)=turn_on THEN RAISE EXCEPTION 'Nothing was changed: this was already done'; END IF;
  IF budget_stamp(hid) IS DISTINCT FROM stamp THEN RAISE EXCEPTION 'Something was saved at the same moment. Nothing was changed. Try again.'; END IF;
  SELECT count(*) INTO have FROM docs d WHERE d.household_id=hid;
  SELECT count(DISTINCT(r->>'kind',r->>'id')) INTO sent FROM jsonb_array_elements(rows) r;
  IF sent<>have OR jsonb_array_length(rows)<>have OR EXISTS(SELECT 1 FROM jsonb_array_elements(rows) r WHERE coalesce(jsonb_typeof(r->'data'),'null')='null' OR is_scrambled(r->'data')<>turn_on)
    OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(rows) r WHERE r->>'kind'='cfg' AND r->>'id'='main' AND (turn_on OR jsonb_typeof(r->'data'->'people')='array')) THEN
    RAISE EXCEPTION 'Nothing was changed: part of the budget was missing'; END IF;
  PERFORM set_config('sown.erasing','on',true);
  UPDATE docs d SET data=r->'data',updated_at=clock_timestamp() FROM jsonb_array_elements(rows) r WHERE d.household_id=hid AND d.kind=r->>'kind' AND d.id=r->>'id';
  GET DIAGNOSTICS hit=ROW_COUNT;
  PERFORM set_config('sown.erasing','',true);
  IF hit<>have THEN RAISE EXCEPTION 'Nothing was changed: part of the budget was missing'; END IF;
  DELETE FROM docs_history x WHERE x.household_id=hid;   -- earlier versions are readable (or can't be opened any more, when turning it off)
  UPDATE households h SET locked=turn_on WHERE h.id=hid;
  RETURN true;
END $f$;
REVOKE ALL ON FUNCTION public.set_lock(text,boolean,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_lock(text,boolean,text,jsonb) TO authenticated;
COMMIT;
NOTIFY pgrst, 'reload schema';
