-- Reel Estate: invite codes for partners. A visitor who arrives with ?ref=CODE
-- and opens an account gets the credits for a first reel, and the account is
-- tied to the partner, so the partner's share of what it pays can be read from
-- re_referral_commissions. Paying partners out is done by hand.

create table public.re_referral_codes (
  code text primary key check (code = upper(code) and code ~ '^[A-Z0-9_-]{2,32}$'),
  partner_name text not null,
  partner_email text,
  commission_pct numeric(5,2) not null default 30 check (commission_pct between 0 and 100),
  commission_months integer not null default 12 check (commission_months > 0),
  signup_credits integer not null default 6 check (signup_credits >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

alter table public.re_profiles
  add column referral_code text references public.re_referral_codes(code),
  add column referred_at timestamptz;
create index re_profiles_referral_idx on public.re_profiles (referral_code);

-- Tie a new account to a code and give it the welcome credits (once per account).
create or replace function public.re_apply_referral(p_user uuid, p_code text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  c re_referral_codes%rowtype;
  existing text;
begin
  select * into c from re_referral_codes where code = upper(trim(p_code)) and active;
  if not found then
    return false;
  end if;
  select referral_code into existing from re_profiles where id = p_user for update;
  if not found or existing is not null then
    return false;
  end if;
  update re_profiles
     set referral_code = c.code,
         referred_at = now(),
         extra_credits = extra_credits + c.signup_credits,
         updated_at = now()
   where id = p_user;
  if c.signup_credits > 0 then
    insert into re_credit_ledger (user_id, delta, bucket, reason, ref)
    values (p_user, c.signup_credits, 'extra', 'referral', c.code);
  end if;
  return true;
end;
$$;

-- One row per paid payment of a referred account, inside the partner's window.
create view public.re_referral_commissions
with (security_invoker = true) as
select c.code,
       c.partner_name,
       p.email as customer_email,
       pay.id as payment_id,
       pay.kind,
       pay.product,
       pay.paid_at,
       pay.amount,
       c.commission_pct,
       round(pay.amount * c.commission_pct / 100, 2) as commission
  from re_payments pay
  join re_profiles p on p.id = pay.user_id
  join re_referral_codes c on c.code = p.referral_code
 where pay.status = 'paid'
   and pay.paid_at >= p.referred_at
   and pay.paid_at < p.referred_at + make_interval(months => c.commission_months);

alter table public.re_referral_codes enable row level security;
revoke all on public.re_referral_codes from anon, authenticated;
revoke all on public.re_referral_commissions from anon, authenticated;
revoke all on function public.re_apply_referral(uuid, text) from public, anon, authenticated;
grant execute on function public.re_apply_referral(uuid, text) to service_role;

insert into public.re_referral_codes (code, partner_name) values ('REVITAL', 'Revital');
