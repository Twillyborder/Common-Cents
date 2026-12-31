-- Checks that speed.sql shows everyone exactly what they saw before, and that the change mark never misses a change.
-- Uses made-up people in an empty throwaway database, never the real one:
--   createdb sowntest && psql -d sowntest -v ON_ERROR_STOP=1 -f server/speed.test.sql     (run from the repository's top folder)
\set QUIET on
SELECT count(*)>0 AS used FROM pg_tables WHERE schemaname IN('public','neon_auth') \gset
\if :used
  \echo 'This database already has tables. Use an empty one.'
  \quit 1
\endif
SET client_min_messages=warning;
DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE SCHEMA auth; CREATE SCHEMA neon_auth; GRANT USAGE ON SCHEMA auth TO authenticated;
CREATE FUNCTION auth.user_id() RETURNS text LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.me',true),'') $$;
CREATE TABLE neon_auth."user"(id uuid PRIMARY KEY, email text NOT NULL UNIQUE);
CREATE TABLE neon_auth.session(id uuid PRIMARY KEY, "userId" uuid NOT NULL, "createdAt" timestamptz NOT NULL DEFAULT now());
CREATE TABLE neon_auth.verification(id uuid PRIMARY KEY, identifier text NOT NULL, value text NOT NULL);
CREATE TABLE households(id text PRIMARY KEY, name text NOT NULL DEFAULT 'Our budget', created_at timestamptz NOT NULL DEFAULT now(), owner text, personal boolean NOT NULL DEFAULT false);
CREATE TABLE members(household_id text NOT NULL REFERENCES households(id) ON DELETE CASCADE, user_id text NOT NULL, joined_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(household_id,user_id));
CREATE TABLE docs(household_id text NOT NULL REFERENCES households(id) ON DELETE CASCADE, kind text NOT NULL, id text NOT NULL, data jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(household_id,kind,id));
ALTER TABLE households ENABLE ROW LEVEL SECURITY; ALTER TABLE members ENABLE ROW LEVEL SECURITY; ALTER TABLE docs ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON households,members TO authenticated; GRANT SELECT,INSERT,UPDATE,DELETE ON docs TO authenticated;
\ir data-safety.sql
-- the live rules before speed.sql
CREATE POLICY hh_read ON households FOR SELECT TO authenticated USING(is_member(id));
CREATE POLICY mem_read ON members FOR SELECT TO authenticated USING(user_id=auth.user_id() OR is_member(household_id));

INSERT INTO households(id,owner) VALUES('ANAS','ana'),('SHARED','ana'),('BENS','ben'),('OLD',NULL),('NOBODY','cat');
INSERT INTO members(household_id,user_id) VALUES('ANAS','ana'),('SHARED','ana'),('SHARED','ben'),('BENS','ben'),('OLD','ben'),('OLD','dee');
INSERT INTO docs(household_id,kind,id,data) SELECT h.id,k,i,'{"n":1}' FROM households h,(VALUES('cfg','main'),('cfg','credit'),('cfg','cash-1'),('expense','e1')) v(k,i);
CREATE TABLE seen(run int,me text,what text); GRANT ALL ON seen TO authenticated;
CREATE TABLE marks(n int GENERATED ALWAYS AS IDENTITY,me text,m text); GRANT ALL ON marks TO authenticated;
CREATE PROCEDURE look(r int) LANGUAGE plpgsql AS $$ DECLARE u text; BEGIN
  FOREACH u IN ARRAY ARRAY['ana','ben','cat','dee','eve'] LOOP
    PERFORM set_config('test.me',u,false); SET LOCAL ROLE authenticated;
    INSERT INTO seen SELECT r,u,'budget '||id FROM households UNION ALL SELECT r,u,'member '||household_id||' '||user_id FROM members UNION ALL SELECT r,u,'doc '||household_id||' '||kind||' '||id FROM docs;
    RESET ROLE; END LOOP; END $$;
CALL look(1);
\ir speed.sql
\ir speed.sql
CALL look(2);
DO $$ BEGIN
  IF (SELECT count(*) FROM seen WHERE run=1)<20 THEN RAISE EXCEPTION 'nothing to compare'; END IF;
  IF EXISTS((SELECT me,what FROM seen WHERE run=1 EXCEPT SELECT me,what FROM seen WHERE run=2) UNION ALL (SELECT me,what FROM seen WHERE run=2 EXCEPT SELECT me,what FROM seen WHERE run=1)) THEN RAISE EXCEPTION 'someone sees something different than before'; END IF; END $$;

-- not signed in yet: an error, never "you have no budgets"
SELECT set_config('test.me','',false) \g /dev/null
SET ROLE authenticated;
DO $$ BEGIN PERFORM count(*) FROM households; RAISE EXCEPTION 'answered someone who is not signed in'; EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE 'sign-in not ready%' THEN RAISE; END IF; END $$;
RESET ROLE;

-- the change mark, for the owner and for the other person in the budget
CREATE FUNCTION mark(u text) RETURNS text LANGUAGE plpgsql AS $$ BEGIN PERFORM set_config('test.me',u,false); RETURN budget_stamp('SHARED'); END $$;
CREATE FUNCTION expect_change(what text,ana boolean,ben boolean) RETURNS void LANGUAGE plpgsql AS $$ DECLARE a text:=mark('ana'); b text:=mark('ben'); BEGIN
  IF (a IS DISTINCT FROM (SELECT m FROM marks WHERE me='ana' ORDER BY n DESC LIMIT 1))<>ana THEN RAISE EXCEPTION 'wrong mark for the owner: %',what; END IF;
  IF (b IS DISTINCT FROM (SELECT m FROM marks WHERE me='ben' ORDER BY n DESC LIMIT 1))<>ben THEN RAISE EXCEPTION 'wrong mark for the other person: %',what; END IF;
  INSERT INTO marks(me,m) VALUES('ana',a),('ben',b); END $$;
INSERT INTO marks(me,m) VALUES('ana',mark('ana')),('ben',mark('ben'));
SELECT expect_change('nothing happened',false,false) \g /dev/null
INSERT INTO docs(household_id,kind,id,data,updated_at) VALUES('SHARED','expense','e2','{"n":1}','2001-01-01');
SELECT expect_change('added by a phone with a wrong clock',true,true) \g /dev/null
UPDATE docs SET data='{"n":2}' WHERE household_id='SHARED' AND id='e2';
SELECT expect_change('changed without a new time',true,true) \g /dev/null
DELETE FROM docs WHERE household_id='SHARED' AND id='e2';
SELECT expect_change('deleted',true,true) \g /dev/null
UPDATE docs SET data='{"n":3}' WHERE household_id='SHARED' AND id='cash-1';
SELECT expect_change('the owner''s private cash log',true,false) \g /dev/null
UPDATE docs SET data='{"n":3}' WHERE household_id='BENS';
SELECT expect_change('another budget',false,false) \g /dev/null
DO $$ BEGIN IF mark('eve') IS NOT NULL THEN RAISE EXCEPTION 'someone outside the budget got a mark'; END IF; END $$;
\echo All checks passed
