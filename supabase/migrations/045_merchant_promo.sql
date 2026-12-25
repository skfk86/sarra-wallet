-- عرض التجار الجدد (قرار المالك 2026-12-25): أول 10 تجار جدد بلا عمولة صُرّة لمدة 6 شهور، وتشمل عمولة P2P (0.5% على صاحب الإعلان).
-- «تاجر جديد» = حساب موثّق لم يُنشئ أي إعلان قبل بدء العرض. المكان يُحجز تلقائياً عند أول إعلان بعد البدء، بالأسبقية،
-- ومكان واحد لكل رقم هاتف موثّق (لا يأخذ نفس الشخص مكانين بحسابين). الإلغاء من المشرف لا يُعيد المكان تلقائياً.
-- رسوم الشبكة (الغاز) ليست جزءاً من العرض. العقد الذكي لا يتغير: العمولة تُمرَّر له لكل صفقة، فتُمرَّر صفراً.
create table if not exists public.merchant_promo (
  slot int primary key check (slot between 1 and 1000),
  address text not null unique,
  phone text not null unique,
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  granted_by text,             -- null = حُجز تلقائياً بأول إعلان، وإلا عنوان المشرف الذي منحه
  revoked_at timestamptz,
  revoked_by text,
  revoke_note text,
  created_at timestamptz not null default now()
);
alter table public.merchant_promo enable row level security; -- بلا سياسات: الخادم وحده (service role) يقرأ ويكتب

-- حجز ذرّي: قفل الجدول حتى لا يأخذ اثنان المكان العاشر في نفس اللحظة. يُرجع رقم المكان أو null إن لا مكان/غير مؤهل.
create or replace function public.claim_merchant_promo(p_address text, p_phone text, p_slots int, p_days int, p_admin text default null)
returns int language plpgsql security definer set search_path = public as $$
declare n int; s int;
begin
  if coalesce(p_address, '') = '' or coalesce(p_phone, '') = '' then return null; end if;
  lock table merchant_promo in exclusive mode;
  if exists (select 1 from merchant_promo where address = p_address or phone = p_phone) then return null; end if;
  select count(*) into n from merchant_promo;
  if p_admin is null and n >= greatest(coalesce(p_slots, 10), 0) then return null; end if;
  select coalesce(max(slot), 0) + 1 into s from merchant_promo;
  insert into merchant_promo (slot, address, phone, ends_at, granted_by)
    values (s, p_address, p_phone, now() + make_interval(days => least(greatest(coalesce(p_days, 183), 1), 366)), p_admin);
  return s;
end $$;
revoke all on function public.claim_merchant_promo(text, text, int, int, text) from public, anon, authenticated;
-- يبدأ العرض لحظة تطبيق الترحيل: من أنشأ إعلاناً قبلها ليس «تاجراً جديداً»
insert into public.settings (key, value, updated_at) values ('merchant_promo', jsonb_build_object('on', true, 'slots', 10, 'days', 183, 'from', now()), now()) on conflict (key) do nothing;

-- قائمة السوق العامة (نفس 039) + maker_free لكل إعلان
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
        -- عرض التجار الجدد: صاحب الإعلان بلا عمولة (المنفّذ يرى الخصم الفعلي)
        exists (select 1 from merchant_promo mp where mp.address = f.seller and mp.revoked_at is null and mp.ends_at > now()) maker_free,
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
