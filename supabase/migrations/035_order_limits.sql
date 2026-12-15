-- 035 (F6): حدود فتح الطلبات مفروضة في القاعدة نفسها، لا في الخادم فقط.
-- الخادم يعدّ الطلبات المفتوحة ثم يُدرج، فطلبان متزامنان كانا يمرّان معاً ويتجاوزان الحد.
-- القفل على مستوى فاتح الطلب ثم الإعلان يجعل الإدراجات المتزامنة تمر واحدة تلو الأخرى (نفس أسلوب 029).
-- الحدود نفسها التي في p2p/index.ts: 3 طلبات مفتوحة لكل من فتحها، طلب واحد بانتظار الإيداع لكل شخص على الإعلان،
-- وطلبان بانتظار الإيداع على الإعلان الواحد (L.MAX_WAITING_PER_OFFER).
create or replace function public.orders_open_limits() returns trigger
language plpgsql security definer set search_path = public as $$
declare opener text := case when new.side = 'buy' then new.seller else new.buyer end;
begin
  if new.status is distinct from 'awaiting_deposit' then return new; end if;
  perform pg_advisory_xact_lock(hashtext('orders_opener:' || opener));
  perform pg_advisory_xact_lock(hashtext('orders_offer:' || new.offer_id::text));
  if (select count(*) from public.orders
      where status in ('awaiting_deposit', 'funded', 'paid')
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
drop trigger if exists orders_open_limits on public.orders;
create trigger orders_open_limits before insert on public.orders
  for each row execute function public.orders_open_limits();
revoke all on function public.orders_open_limits() from public, anon, authenticated;
