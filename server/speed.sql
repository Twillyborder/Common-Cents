-- Lets many more people use Sown at once. Only changes how fast questions are answered, never who can see what. Safe to run twice.
-- Works with older versions of the app, and the app works without it (it just downloads more).
BEGIN;

-- The budgets the person asking is in, looked up once per question.
-- Before, the database checked every budget in Sown, one by one, each time anyone asked for their own.
CREATE OR REPLACE FUNCTION public.my_households() RETURNS text[] LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN
  IF auth.user_id() IS NULL THEN RAISE EXCEPTION 'sign-in not ready, try again'; END IF;   -- the same rule as is_member()
  RETURN (SELECT coalesce(array_agg(m.household_id),'{}') FROM members m WHERE m.user_id=auth.user_id());
END $f$;
REVOKE ALL ON FUNCTION public.my_households() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.my_households() TO authenticated;
DROP POLICY IF EXISTS hh_read ON public.households;
CREATE POLICY hh_read ON public.households FOR SELECT TO authenticated USING(id=ANY((SELECT public.my_households())::text[]));
DROP POLICY IF EXISTS mem_read ON public.members;
CREATE POLICY mem_read ON public.members FOR SELECT TO authenticated USING(household_id=ANY((SELECT public.my_households())::text[]));

-- A short mark that is different after any change to a budget, so the app only downloads the budget when something changed.
-- It is made from the database's own record of each save (xmin), not from the time on someone's phone, which can be wrong.
-- It covers exactly the records this person can see (see can_use_doc), and is empty for anyone not in the budget.
CREATE OR REPLACE FUNCTION public.budget_stamp(hid text) RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $f$
DECLARE own boolean;
BEGIN
  IF NOT is_member(hid) THEN RETURN NULL; END IF;
  SELECT h.owner IS NULL OR h.owner=auth.user_id() INTO own FROM households h WHERE h.id=hid;
  RETURN (SELECT count(*)||'.'||coalesce(sum(hashtextextended(d.kind||'/'||d.id||'/'||d.xmin::text,0)),0) FROM docs d
    WHERE d.household_id=hid AND (own OR NOT(d.kind='cfg' AND (d.id='credit' OR d.id LIKE 'cash-%'))));
END $f$;
REVOKE ALL ON FUNCTION public.budget_stamp(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.budget_stamp(text) TO authenticated;

COMMIT;
NOTIFY pgrst, 'reload schema';
