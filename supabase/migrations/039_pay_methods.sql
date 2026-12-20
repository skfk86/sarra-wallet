-- 039 (طرق الدفع زي بايننس): بنكك + برافو مفعّلين، والباقي (فوري، أوكاش، ماي كاشي، تحويل بنكي) موجود ومقفول
-- لحدي ما الأدمن يفعّله. كل إعلان يختار طرقه، والطلب يحفظ الطريقة المختارة.
-- الاسم دائماً الاسم الموثّق (حماية تطابق الاسم)، وحساب بنكك من التوثيق، والباقي يحفظه المستخدم مرة واحدة.
-- التطبيقات القديمة: الإعلان بدون طرق = بنكك، والطلب بدون طريقة = بنكك.
alter table public.profiles add column if not exists pay_methods jsonb not null default '[]'::jsonb;
alter table public.offers add column if not exists pay_methods text[] not null default '{bankak}';
alter table public.orders add column if not exists pay_method text not null default 'bankak';
insert into public.settings (key, value) values ('pay_methods', '{"on":["bankak","bravo"]}'::jsonb) on conflict (key) do nothing;

create or replace function public.p2p_offers(p_side text)
returns json language sql stable security definer set search_path = public as $$
  with pm as (select coalesce((select array_agg(x) from settings s, jsonb_array_elements_text(s.value->'on') x
                 where s.key = 'pay_methods' and x in ('bankak','bravo','fawry','ocash','mycashi','bank')), '{}'::text[]) a0),
  pon as (select case when cardinality(a0) > 0 then a0 else array['bankak','bravo'] end a from pm),
  r as (select (value->>'sdg_per_usdt')::numeric rate, coalesce((value->>'band_pct')::numeric, 3) band from settings where key = 'rate'),
  rg as (select case when rate > 0 then round(rate * (1 - least(greatest(band,0),50)/100), 2) end mn,
                case when rate > 0 then round(rate * (1 + least(greatest(band,0),50)/100), 2) end mx, rate, band from r)
  select json_build_object(
    'pay_on', (select to_json(a) from pon),
    'rate', (select json_build_object('sdg_per_usdt', rate, 'band_pct', band) from rg),
    'range', (select case when mn is null then null else json_build_object('min', mn, 'max', mx) end from rg),
    'offers', coalesce((select json_agg(x order by
        case when p_side = 'buy' then -x.price_sdg else x.price_sdg end) from (
      select f.id, f.seller, f.side, f.network, f.price_sdg, f.min_usdt, f.max_usdt, f.available_usdt, f.pay_window_min, f.created_at, f.pay_methods,
        json_build_object('nickname', p.nickname, 'trades_completed', p.trades_completed, 'disputes_lost', p.disputes_lost,
          'verified', p.verify_status = 'approved',
          'last_seen', p.last_seen_at,
          -- زمن التحرير المعتاد: الوسيط بالدقائق من الدفع (أو الإيداع) إلى التحرير، في آخر 20 تحريراً للبائع.
          -- نفس قاعدة releaseMinutes في الخادم: عيّنتان على الأقل، تُهمل القيم السالبة وما فوق 7 أيام، وأقله دقيقة
          'release_min', (select case when count(*) >= 2 then greatest(1, round((percentile_cont(0.5) within group (order by s.m))::numeric)) end
            from (select extract(epoch from (a.created_at - coalesce(o.paid_at, o.funded_at))) / 60 m
                  from audit_log a join orders o on o.id = a.order_id
                  where a.event = 'action_release' and a.actor = f.seller
                  order by a.created_at desc limit 20) s
            where s.m >= 0 and s.m < 7 * 24 * 60),
          'completion', case when p.trades_completed + p.cancels = 0 then null
                        else round(p.trades_completed::numeric / (p.trades_completed + p.cancels) * 100, 1) end) seller_profile
      from offers f join profiles p on p.address = f.seller, rg, pon
      where f.active and f.network = 'BEP20' and not p.banned and f.side = case when p_side = 'buy' then 'buy' else 'sell' end
        and f.available_usdt >= f.min_usdt
        and f.pay_methods && pon.a
        and (rg.mn is null or (f.price_sdg between rg.mn and rg.mx))
      order by case when p_side = 'buy' then -f.price_sdg else f.price_sdg end
      limit 30) x), '[]'::json)
  );
$$;
