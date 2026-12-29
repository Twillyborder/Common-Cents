-- Checks that deleting an account leaves nothing private behind. Uses made-up people in an empty throwaway database, never the real one:
--   createdb sowntest && psql -d sowntest -v ON_ERROR_STOP=1 -f server/delete-account.test.sql     (run from the repository's top folder)
\set QUIET on
SELECT count(*)>0 AS used FROM pg_tables WHERE schemaname IN('public','neon_auth') \gset
\if :used
  \echo 'This database already has tables. Use an empty one.'
  \quit 1
\endif
SET client_min_messages=warning;
DO $$ BEGIN CREATE ROLE authenticated; EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE SCHEMA auth; CREATE SCHEMA neon_auth;
CREATE FUNCTION auth.user_id() RETURNS text LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.me',true),'') $$;
CREATE TABLE neon_auth."user"(id uuid PRIMARY KEY, email text NOT NULL UNIQUE);
CREATE TABLE neon_auth.session(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), "userId" uuid NOT NULL REFERENCES neon_auth."user"(id) ON DELETE CASCADE, "createdAt" timestamptz NOT NULL DEFAULT now(), "ipAddress" text);
CREATE TABLE neon_auth.verification(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), identifier text NOT NULL, value text NOT NULL);
CREATE TABLE households(id text PRIMARY KEY, name text NOT NULL DEFAULT 'Our budget', created_at timestamptz NOT NULL DEFAULT now(), owner text, personal boolean NOT NULL DEFAULT false);
CREATE TABLE members(household_id text NOT NULL REFERENCES households(id) ON DELETE CASCADE, user_id text NOT NULL, joined_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(household_id,user_id));
CREATE TABLE docs(household_id text NOT NULL REFERENCES households(id) ON DELETE CASCADE, kind text NOT NULL, id text NOT NULL, data jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(household_id,kind,id));
\ir schema.sql
\ir data-safety.sql

-- Ana deletes her account. Ben stays.
\set ana '11111111-1111-1111-1111-111111111111'
\set ben '22222222-2222-2222-2222-222222222222'
INSERT INTO neon_auth."user" VALUES(:'ana','ana@example.com'),(:'ben','ben@example.com');
INSERT INTO neon_auth.session("userId","ipAddress") VALUES(:'ana','192.0.2.1'),(:'ben','192.0.2.2');
INSERT INTO neon_auth.verification(identifier,value) VALUES('email-verification-otp-ana@example.com','123456:0'),('reset-password:x',:'ana'),('email-verification-otp-ben@example.com','654321:0');
INSERT INTO spend_keys(user_id,key_hash) VALUES(:'ana',repeat('a',64)),(:'ben',repeat('b',64));
INSERT INTO households(id,owner,personal) VALUES('HOME',:'ana',true),('SHARED',:'ana',false),('BENS',:'ben',false),('LEFT',:'ben',false),('UNLINKED',:'ben',false),('EMPTY',NULL,false),('OLDPAIR',NULL,false),('GONEOWNER',:'ana',false),('OTHER',:'ben',false);
INSERT INTO members(household_id,user_id,joined_at) VALUES('HOME',:'ana',now()),('SHARED',:'ana',now()),('SHARED',:'ben',now()),('BENS',:'ben',now()),('BENS',:'ana',now()),('LEFT',:'ben',now()),('UNLINKED',:'ben',now()),('GONEOWNER',:'ben',now()),('OTHER',:'ben',now());
SELECT set_config('test.me',:'ana',false) \g /dev/null
SELECT jsonb_build_object('people',jsonb_build_array(
    jsonb_build_object('id','a','name','Ana','income',5000,'age','PRIV','assets','PRIV','assetList','PRIV','nwHist','PRIV','credit','PRIV','field','PRIV','fs','PRIV','nws','PRIV','addedLater','PRIV'),
    jsonb_build_object('id','b','name','Ben','income',4000,'fs','BENS-STEPS','nws','BENS-WORTH')),
  'links',jsonb_build_object(:'ana','a',:'ben','b'),'tabs',jsonb_build_object(:'ana','["a"]'::jsonb,:'ben','["b"]'::jsonb),'share',1) AS cfg \gset
INSERT INTO docs(household_id,kind,id,data) SELECT h,'cfg','main',:'cfg'::jsonb FROM unnest(ARRAY['HOME','SHARED','BENS','LEFT','UNLINKED','OLDPAIR','GONEOWNER']) h;
INSERT INTO docs(household_id,kind,id,data) VALUES
  ('HOME','cfg','cash-nw','{"field":"PRIV"}'),('SHARED','cfg','cash-nw','{"field":"PRIV"}'),('SHARED','cfg','credit','{"list":"PRIV"}'),('GONEOWNER','cfg','cash-1','{"n":"PRIV"}'),
  ('SHARED','expense','e1','{"who":"a","name":"Groceries","cents":100}'),
  ('EMPTY','cfg','main',jsonb_build_object('people','[{"id":"a","name":"Ana","income":1}]'::jsonb,'links',jsonb_build_object(:'ana','a'))),
  ('OTHER','cfg','main',jsonb_build_object('people','[{"id":"a","name":"Cy","income":1,"fs":"CYS-STEPS"}]'::jsonb,'links','{}'::jsonb));
-- the app clears what was shared just before deleting, which saves the full version in the history
UPDATE docs SET data=jsonb_set(data,'{people,0,fs}','null') WHERE id='main' AND household_id IN('SHARED','BENS','LEFT');
UPDATE docs SET data=data||'{"cents":200}' WHERE id='e1';
UPDATE docs SET data=data||'{"list":"PRIV2"}' WHERE id='credit';
-- the owner took Ana off without removing her name: her link is only in the history
UPDATE docs SET data=jsonb_set(data,'{links}',(data->'links')-:'ana') WHERE id='main' AND household_id='UNLINKED';
SELECT data AS other FROM docs WHERE household_id='OTHER' \gset

SELECT delete_account() \g /dev/null

CREATE TEMP TABLE found(what text, ok boolean);
CREATE TEMP VIEW saved AS SELECT household_id,kind,id,data FROM docs UNION ALL SELECT household_id,kind,id,data FROM docs_history;
INSERT INTO found SELECT 'nothing private of Ana''s, now or in earlier versions: '||household_id,NOT bool_or(data::text LIKE '%PRIV%') FROM saved GROUP BY household_id;
INSERT INTO found SELECT 'no trace of Ana''s account id: '||household_id,NOT bool_or(data::text LIKE '%'||:'ana'||'%') FROM saved GROUP BY household_id;
INSERT INTO found VALUES
  ('earlier versions do not say Ana saved them',NOT EXISTS(SELECT 1 FROM docs_history WHERE by_user=:'ana')),
  ('there are earlier versions to check',(SELECT count(*) FROM docs_history)>=5),
  ('Ana''s own budgets are gone, and the one everybody left that was only hers',NOT EXISTS(SELECT 1 FROM households WHERE id IN('HOME','EMPTY'))),
  ('the other budgets stay',(SELECT count(*) FROM households)=7),
  ('Ben owns what Ana owned',(SELECT bool_and(owner=:'ben') FROM households WHERE id IN('SHARED','GONEOWNER'))),
  ('Ana''s name and income stay in shared budgets',(SELECT bool_and(data->'people'->0='{"id":"a","name":"Ana","income":5000}') FROM docs WHERE id='main' AND household_id<>'OTHER')),
  ('Ben''s things are untouched',(SELECT bool_and(data->'people'->1->>'fs'='BENS-STEPS' AND data->'people'->1->>'nws'='BENS-WORTH' AND data->'links'->>:'ben'='b' AND data->'tabs' ? :'ben') FROM saved WHERE id='main' AND household_id<>'OTHER')),
  ('budgets Ana was never in are untouched',(SELECT data=:'other'::jsonb FROM docs WHERE household_id='OTHER')),
  ('the expense Ana added stays',EXISTS(SELECT 1 FROM docs WHERE household_id='SHARED' AND id='e1')),
  ('sign-in, sessions and alert key are gone, Ben''s stay',(SELECT array_agg(id::text)=ARRAY[:'ben'] FROM neon_auth."user") AND (SELECT count(*) FROM neon_auth.session)=1 AND (SELECT count(*) FROM spend_keys)=1),
  ('Ana''s waiting codes are gone, Ben''s stays',(SELECT array_agg(identifier)=ARRAY['email-verification-otp-ben@example.com'] FROM neon_auth.verification));
SELECT CASE WHEN ok THEN 'ok    ' ELSE 'FAILED' END AS "result",what FROM found ORDER BY ok,what;
DO $$ BEGIN IF EXISTS(SELECT 1 FROM found WHERE ok IS NOT TRUE) THEN RAISE EXCEPTION 'something was left behind'; END IF; END $$;

-- running the file again changes nothing, and settings with odd shapes cannot stop a deletion
\ir data-safety.sql
SELECT set_config('test.me',:'ben',false) \g /dev/null
INSERT INTO households(id,owner) VALUES('ODD','someone');INSERT INTO members VALUES('ODD',:'ben',now()),('ODD','someone',now());
INSERT INTO docs VALUES('ODD','cfg','main','{"people":["x",null,{"id":"b"}],"links":[1],"tabs":"y"}');
SELECT delete_account() \g /dev/null
DO $$ BEGIN IF EXISTS(SELECT 1 FROM neon_auth."user") THEN RAISE EXCEPTION 'odd settings stopped a deletion'; END IF; END $$;
\echo All checks passed
