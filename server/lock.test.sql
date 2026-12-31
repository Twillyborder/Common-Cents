-- Checks the lock with made-up people in an empty throwaway database, never the real one:
--   createdb sownlock && psql -d sownlock -v ON_ERROR_STOP=1 -f server/lock.test.sql     (run from the repository's top folder)
\ir speed.test.sql
\ir split-copy.sql
\ir lock.sql
\ir lock.sql
\set QUIET on
SET client_min_messages=warning;
CREATE FUNCTION enc(t text) RETURNS jsonb LANGUAGE sql AS $$ SELECT jsonb_build_object('enc',1,'iv','aXY=','ct',t) $$;
CREATE FUNCTION as_(u text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN PERFORM set_config('test.me',u,false); END $$;
GRANT EXECUTE ON FUNCTION enc(text),as_(text) TO authenticated;
CREATE FUNCTION fails(what text,like_ text,q text) RETURNS void LANGUAGE plpgsql AS $$ BEGIN
  BEGIN EXECUTE q; EXCEPTION WHEN OTHERS THEN IF SQLERRM LIKE like_ THEN RETURN; END IF; RAISE EXCEPTION '%: wrong answer: %',what,SQLERRM; END;
  RAISE EXCEPTION 'allowed: %',what; END $$;
GRANT EXECUTE ON FUNCTION fails(text,text,text) TO authenticated;
CREATE FUNCTION sealed(h text) RETURNS jsonb LANGUAGE sql SECURITY DEFINER AS $$ SELECT jsonb_agg(jsonb_build_object('kind',kind,'id',id,'data',enc(id))) FROM docs WHERE household_id=h $$;
CREATE FUNCTION plain(h text) RETURNS jsonb LANGUAGE sql SECURITY DEFINER AS $$ SELECT jsonb_agg(jsonb_build_object('kind',kind,'id',id,'data',CASE WHEN id='main' THEN '{"people":[{"id":"a"}]}'::jsonb ELSE '{"n":9}' END)) FROM docs WHERE household_id=h $$;
UPDATE docs SET data='{"people":[{"id":"a","name":"Ben","income":5}]}' WHERE household_id='BENS' AND id='main';
CREATE TABLE others AS SELECT * FROM docs WHERE household_id<>'BENS';
SET ROLE authenticated; SELECT as_('ben') \g /dev/null
UPDATE docs SET data='{"n":5}' WHERE household_id='BENS' AND id='e1';
SELECT fails('scrambled record in an open budget','%not locked%',$q$INSERT INTO docs(household_id,kind,id,data) VALUES('BENS','expense','x',enc('x'))$q$) \g /dev/null
SELECT fails('an old mark','%same moment%',$q$SELECT set_lock('BENS',true,'1.1',sealed('BENS'))$q$) \g /dev/null
SELECT fails('a record left out','%missing%',$q$SELECT set_lock('BENS',true,budget_stamp('BENS'),sealed('BENS')-0)$q$) \g /dev/null
SELECT fails('a readable record','%missing%',$q$SELECT set_lock('BENS',true,budget_stamp('BENS'),plain('BENS'))$q$) \g /dev/null
SELECT fails('not in it','%not in this budget%',$q$SELECT set_lock('ANAS',true,'x',sealed('ANAS'))$q$) \g /dev/null
SELECT as_('ana') \g /dev/null
SELECT fails('a shared budget','%one person%',$q$SELECT set_lock('SHARED',true,budget_stamp('SHARED'),sealed('SHARED'))$q$) \g /dev/null
SELECT as_('ben') \g /dev/null
SELECT set_lock('BENS',true,budget_stamp('BENS'),sealed('BENS')) \g /dev/null
SELECT fails('a readable record in a locked budget','blocked: this budget is locked',$q$INSERT INTO docs(household_id,kind,id,data) VALUES('BENS','expense','x','{"n":1}')$q$) \g /dev/null
SELECT fails('a readable change','blocked: this budget is locked',$q$UPDATE docs SET data='{"people":[]}' WHERE household_id='BENS' AND id='main'$q$) \g /dev/null
SELECT fails('scrambled plus something readable','blocked: this budget is locked',$q$UPDATE docs SET data=enc('x')||'{"name":"Ben"}' WHERE household_id='BENS' AND id='main'$q$) \g /dev/null
UPDATE docs SET data=enc('new') WHERE household_id='BENS' AND id='main';
INSERT INTO docs(household_id,kind,id,data) VALUES('BENS','expense','e7',enc('7')) ON CONFLICT(household_id,kind,id) DO UPDATE SET data=excluded.data;
DELETE FROM docs WHERE household_id='BENS' AND id='e1';
SELECT as_('eve') \g /dev/null
SELECT fails('joining a locked budget','%nobody can join%',$q$SELECT join_household('BENS')$q$) \g /dev/null
RESET ROLE;
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM docs WHERE household_id='BENS' AND NOT is_scrambled(data)) THEN RAISE EXCEPTION 'a readable record is left'; END IF;
  IF EXISTS(SELECT 1 FROM docs_history WHERE household_id='BENS' AND NOT is_scrambled(data)) THEN RAISE EXCEPTION 'a readable earlier version is left'; END IF;
  IF (SELECT data FROM docs WHERE household_id='BENS' AND id='main')<>enc('new') THEN RAISE EXCEPTION 'a locked budget could not be changed properly'; END IF;
  IF EXISTS(SELECT * FROM others EXCEPT SELECT * FROM docs) THEN RAISE EXCEPTION 'another budget changed'; END IF; END $$;
SET ROLE authenticated; SELECT as_('ben') \g /dev/null
SELECT join_household('BENS') \g /dev/null
SELECT set_lock('BENS',false,budget_stamp('BENS'),plain('BENS')) \g /dev/null
INSERT INTO docs(household_id,kind,id,data) VALUES('BENS','expense','e8','{"n":1}');
SELECT set_lock('BENS',true,budget_stamp('BENS'),sealed('BENS')) \g /dev/null
RESET ROLE;
-- an account with a locked budget can still be deleted
CREATE TABLE IF NOT EXISTS subscriptions(user_id text,status text,cancel_at_period_end boolean);
INSERT INTO households(id,owner) VALUES('ZED','00000000-0000-0000-0000-000000000001'); INSERT INTO members(household_id,user_id) VALUES('ZED','00000000-0000-0000-0000-000000000001');
INSERT INTO docs(household_id,kind,id,data) VALUES('ZED','cfg','main','{"people":[{"id":"a"}]}');
INSERT INTO neon_auth."user" VALUES('00000000-0000-0000-0000-000000000001','z@example.com'); INSERT INTO neon_auth.session VALUES(gen_random_uuid(),'00000000-0000-0000-0000-000000000001');
SELECT as_('00000000-0000-0000-0000-000000000001') \g /dev/null
SET ROLE authenticated;
SELECT set_lock('ZED',true,budget_stamp('ZED'),sealed('ZED')) \g /dev/null
SELECT delete_account() \g /dev/null
RESET ROLE;
DO $$ BEGIN IF EXISTS(SELECT 1 FROM households WHERE id='ZED') THEN RAISE EXCEPTION 'the locked budget outlived the account'; END IF; END $$;
\echo The lock works
