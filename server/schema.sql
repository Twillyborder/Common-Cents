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
  connection_id text NOT NULL REFERENCES public.bank_connections(id) ON DELETE CASCADE,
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
