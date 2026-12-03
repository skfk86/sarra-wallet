-- مؤشر «متصل / آخر ظهور» في سوق P2P: وقت آخر نشاط للمستخدم، يراه الآخرون في إعلاناته
-- (قرار المالك: الوقت الفعلي، كي لا يدخل أحد صفقة مع طرف غير متصل).
-- يُحدَّث مرة في الدقيقة على الأكثر: من دالة p2p عند أي طلب، ومن فحص الوارد p2p_inbox
-- الذي يستدعيه التطبيق وهو مفتوح (كل 30 ثانية لمن عنده إعلان أو طلب نشط).
alter table public.profiles add column if not exists last_seen_at timestamptz;

create or replace function public.p2p_offers(p_side text)
returns json language sql stable security definer set search_path = public as $$
  with r as (select (value->>'sdg_per_usdt')::numeric rate, coalesce((value->>'band_pct')::numeric, 3) band from settings where key = 'rate'),
  rg as (select case when rate > 0 then round(rate * (1 - least(greatest(band,0),50)/100), 2) end mn,
                case when rate > 0 then round(rate * (1 + least(greatest(band,0),50)/100), 2) end mx, rate, band from r)
  select json_build_object(
    'rate', (select json_build_object('sdg_per_usdt', rate, 'band_pct', band) from rg),
    'range', (select case when mn is null then null else json_build_object('min', mn, 'max', mx) end from rg),
    'offers', coalesce((select json_agg(x order by
        case when p_side = 'buy' then -x.price_sdg else x.price_sdg end) from (
      select f.id, f.seller, f.side, f.network, f.price_sdg, f.min_usdt, f.max_usdt, f.available_usdt, f.pay_window_min, f.created_at,
        json_build_object('nickname', p.nickname, 'trades_completed', p.trades_completed, 'disputes_lost', p.disputes_lost,
          'verified', p.verify_status = 'approved',
          'last_seen', p.last_seen_at,
          'completion', case when p.trades_completed + p.cancels = 0 then null
                        else round(p.trades_completed::numeric / (p.trades_completed + p.cancels) * 100, 1) end) seller_profile
      from offers f join profiles p on p.address = f.seller, rg
      where f.active and f.network = 'BEP20' and not p.banned and f.side = case when p_side = 'buy' then 'buy' else 'sell' end
        and f.available_usdt >= f.min_usdt
        and (rg.mn is null or (f.price_sdg between rg.mn and rg.mx))
      order by case when p_side = 'buy' then -f.price_sdg else f.price_sdg end
      limit 30) x), '[]'::json)
  );
$$;

-- فحص الوارد يسجّل آخر ظهور أيضاً (صار volatile لأنه يكتب). نفس الناتج والصلاحيات
create or replace function public.p2p_inbox(p_token uuid)
returns json language plpgsql volatile security definer set search_path = public as $$
declare r json;
begin
  update profiles set last_seen_at = now()
    where inbox_token = p_token and not banned and (last_seen_at is null or last_seen_at < now() - interval '60 seconds');
  with me as (select address from profiles where inbox_token = p_token and not banned)
  select json_build_object(
    'action', (select count(*) from orders o, me where
        ((o.seller = me.address and (o.status = 'paid' or (o.status = 'awaiting_deposit' and (o.deposit_expires_at is null or o.deposit_expires_at > now())))))
        or (o.buyer = me.address and o.status = 'funded')),
    'open', (select count(*) from orders o, me where (o.seller = me.address or o.buyer = me.address)
        and o.status in ('awaiting_deposit','funded','paid','releasing','refunding')),
    'offers', (select count(*) from offers f, me where f.seller = me.address and f.active),
    'v', (select coalesce(extract(epoch from max(o.updated_at))::bigint, 0) from orders o, me where o.seller = me.address or o.buyer = me.address)
  ) into r where exists (select 1 from me);
  return r;
end $$;
revoke all on function public.p2p_inbox(uuid) from public;
grant execute on function public.p2p_inbox(uuid) to anon;
