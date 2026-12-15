-- 036: الطلبات التي عليها نزاع تُحسب في حد الـ 3 طلبات المفتوحة (قرار علوش، 15 ديسمبر).
-- يعيد تعريف دالة trigger ترحيل 035 فقط؛ الـ trigger نفسه باقٍ كما هو. يطابق L.LIMIT_OPEN_STATUSES في logic.ts.
create or replace function public.orders_open_limits() returns trigger
language plpgsql security definer set search_path = public as $$
declare opener text := case when new.side = 'buy' then new.seller else new.buyer end;
begin
  if new.status is distinct from 'awaiting_deposit' then return new; end if;
  perform pg_advisory_xact_lock(hashtext('orders_opener:' || opener));
  perform pg_advisory_xact_lock(hashtext('orders_offer:' || new.offer_id::text));
  if (select count(*) from public.orders
      where status in ('awaiting_deposit', 'funded', 'paid', 'disputed')
        and ((side = 'sell' and buyer = opener) or (side = 'buy' and seller = opener))) >= 3 then
    raise exception 'TOO_MANY_OPEN' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.orders where offer_id = new.offer_id and status = 'awaiting_deposit'
             and (buyer = opener or seller = opener)) then
    raise exception 'ALREADY_WAITING' using errcode = 'P0001';
  end if;
  if (select count(*) from public.orders where offer_id = new.offer_id and status = 'awaiting_deposit') >= 2 then
    raise exception 'OFFER_BUSY' using errcode = 'P0001';
  end if;
  return new;
end $$;
revoke all on function public.orders_open_limits() from public, anon, authenticated;
