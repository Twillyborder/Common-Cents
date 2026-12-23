-- Common Cents Premium: run once in the Neon SQL editor. Safe to run twice.
-- Nothing here changes existing tables.
BEGIN;

-- Who is Premium. Written only by the server, from Stripe.
CREATE TABLE IF NOT EXISTS public.subscriptions(
  user_id text PRIMARY KEY,
  stripe_customer_id text,
  stripe_subscription_id text,
  status text NOT NULL,
  period_end timestamptz,
  cancel_at_period_end boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now());

-- Linked banks. The access token is encrypted and never readable from the app.
CREATE TABLE IF NOT EXISTS public.bank_connections(
  id text PRIMARY KEY,
  user_id text NOT NULL,
  institution text NOT NULL,
  token_enc text NOT NULL,
  status text NOT NULL DEFAULT 'ok',
  import_from date NOT NULL,
  last_synced_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS bank_connections_user ON public.bank_connections(user_id);

CREATE TABLE IF NOT EXISTS public.bank_nonces(
  nonce text PRIMARY KEY, user_id text NOT NULL, expires_at timestamptz NOT NULL);

-- Imported transactions, private to the person who linked the bank, even in a shared budget.
CREATE TABLE IF NOT EXISTS public.bank_inbox(
  id text PRIMARY KEY,
  user_id text NOT NULL,
  connection_id text REFERENCES public.bank_connections(id) ON DELETE CASCADE,
  source text NOT NULL DEFAULT 'bank' CHECK (source IN ('bank','wallet','app')),
  matched_id text,
  account_name text NOT NULL DEFAULT '',
  tx_date date NOT NULL,
  name text NOT NULL,
  cents bigint NOT NULL CHECK (cents > 0),
  grp text NOT NULL,
  tag text,
  skip_reason text,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','added','dismissed')),
  created_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS bank_inbox_user ON public.bank_inbox(user_id, status);

-- Each person's import choices.
CREATE TABLE IF NOT EXISTS public.bank_settings(
  user_id text PRIMARY KEY DEFAULT auth.user_id(),
  household_id text,
  auto_log boolean NOT NULL DEFAULT false,
  rules jsonb NOT NULL DEFAULT '{}'::jsonb);

-- Instant alerts: one private key per person (only its fingerprint is stored) and the phones to notify.
CREATE TABLE IF NOT EXISTS public.spend_keys(
  user_id text PRIMARY KEY DEFAULT auth.user_id(), key_hash text NOT NULL UNIQUE CHECK (length(key_hash)=64),
  tz text NOT NULL DEFAULT 'UTC' CHECK (length(tz)<65), created_at timestamptz NOT NULL DEFAULT now(), last_used_at timestamptz);
CREATE TABLE IF NOT EXISTS public.push_subs(
  user_id text NOT NULL DEFAULT auth.user_id(), endpoint text NOT NULL CHECK (length(endpoint)<1000),
  p256dh text NOT NULL CHECK (length(p256dh)<200), auth text NOT NULL CHECK (length(auth)<100),
  created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(user_id,endpoint));
CREATE TABLE IF NOT EXISTS public.app_secrets(name text PRIMARY KEY, value text NOT NULL);
ALTER TABLE public.spend_keys ADD COLUMN IF NOT EXISTS last_note text, ADD COLUMN IF NOT EXISTS last_note_at timestamptz;
ALTER TABLE public.spend_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.push_subs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_secrets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.spend_keys, public.push_subs, public.app_secrets FROM PUBLIC, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.spend_keys TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.push_subs TO authenticated;
DROP POLICY IF EXISTS key_own ON public.spend_keys;
CREATE POLICY key_own ON public.spend_keys FOR ALL TO authenticated USING (user_id = auth.user_id()) WITH CHECK (user_id = auth.user_id());
DROP POLICY IF EXISTS push_own ON public.push_subs;
CREATE POLICY push_own ON public.push_subs FOR ALL TO authenticated USING (user_id = auth.user_id()) WITH CHECK (user_id = auth.user_id());
-- A phone belongs to whoever signed in on it last.
CREATE OR REPLACE FUNCTION public.push_sub_moved() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $f$
BEGIN DELETE FROM push_subs WHERE endpoint=NEW.endpoint AND user_id<>NEW.user_id; RETURN NEW; END $f$;
REVOKE ALL ON FUNCTION public.push_sub_moved() FROM PUBLIC;
DROP TRIGGER IF EXISTS push_moved ON public.push_subs;
CREATE TRIGGER push_moved AFTER INSERT ON public.push_subs FOR EACH ROW EXECUTE FUNCTION public.push_sub_moved();

-- Shared price cache and home estimates. Server only.
CREATE TABLE IF NOT EXISTS public.market_prices(
  symbol text PRIMARY KEY, price numeric, prev_close numeric, as_of date, fetched_at timestamptz NOT NULL);
CREATE TABLE IF NOT EXISTS public.home_values(
  user_id text NOT NULL, address_hash text NOT NULL, value numeric NOT NULL, low numeric, high numeric,
  fetched_at timestamptz NOT NULL, PRIMARY KEY(user_id,address_hash));
ALTER TABLE public.market_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.home_values ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.market_prices, public.home_values FROM PUBLIC, authenticated;

ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bank_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bank_nonces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bank_inbox ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bank_settings ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.subscriptions, public.bank_connections, public.bank_nonces, public.bank_inbox, public.bank_settings FROM PUBLIC, authenticated;
GRANT SELECT (user_id, status, period_end, cancel_at_period_end) ON public.subscriptions TO authenticated;
GRANT SELECT (id, user_id, institution, status, last_synced_at) ON public.bank_connections TO authenticated;
GRANT SELECT, UPDATE (status) ON public.bank_inbox TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.bank_settings TO authenticated;

DROP POLICY IF EXISTS sub_read ON public.subscriptions;
CREATE POLICY sub_read ON public.subscriptions FOR SELECT TO authenticated USING (user_id = auth.user_id());
DROP POLICY IF EXISTS conn_read ON public.bank_connections;
CREATE POLICY conn_read ON public.bank_connections FOR SELECT TO authenticated USING (user_id = auth.user_id());
DROP POLICY IF EXISTS inbox_read ON public.bank_inbox;
CREATE POLICY inbox_read ON public.bank_inbox FOR SELECT TO authenticated USING (user_id = auth.user_id());
DROP POLICY IF EXISTS inbox_mark ON public.bank_inbox;
CREATE POLICY inbox_mark ON public.bank_inbox FOR UPDATE TO authenticated USING (user_id = auth.user_id()) WITH CHECK (user_id = auth.user_id());
DROP POLICY IF EXISTS set_all ON public.bank_settings;
CREATE POLICY set_all ON public.bank_settings FOR ALL TO authenticated USING (user_id = auth.user_id()) WITH CHECK (user_id = auth.user_id());

COMMIT;
NOTIFY pgrst, 'reload schema';
