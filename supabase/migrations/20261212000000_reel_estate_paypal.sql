-- Reel Estate: PayPal next to Grow. Not applied yet; apply before setting the
-- PAYPAL_* env vars on Vercel (PayPal stays hidden on the site until then).
--
-- re_payments.process_id holds the PayPal order id (credit packs) or the
-- subscription id (plans), the way it holds Grow's processId.
-- PayPal transaction ids are stored with a "pp-" prefix, so they never clash
-- with Grow's in the unique transaction_id column.

alter table public.re_payments
  add column if not exists provider text not null default 'grow'
  check (provider in ('grow', 'paypal'));

alter table public.re_profiles
  add column if not exists paypal_subscription_id text;

create index if not exists re_profiles_paypal_sub_idx on public.re_profiles (paypal_subscription_id);
