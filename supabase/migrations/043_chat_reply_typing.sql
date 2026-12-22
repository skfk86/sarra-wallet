-- الدردشة (1.0.23): الرد على رسالة بعينها (مثل رسالة المشرف)، ومؤشر «بيكتب…».
alter table public.messages add column if not exists reply_to bigint;

-- مؤشر الكتابة: سطر لكل (طلب، كاتب) بآخر وقت كتابة. يُقرأ فقط عبر p2p_order_ver (لا وصول مباشر)
create table if not exists public.chat_typing (
  order_id uuid not null references public.orders(id) on delete cascade,
  who text not null,
  at timestamptz not null default now(),
  primary key (order_id, who)
);
alter table public.chat_typing enable row level security;

-- نسخة الطلب + من يكتب الآن (آخر 6 ثوانٍ) غير السائل نفسه: buyer / seller / admin
create or replace function public.p2p_order_ver(p_token uuid, p_order uuid)
returns json language sql stable security definer set search_path = public as $$
  select json_build_object('v', extract(epoch from o.updated_at)::bigint,
    'm', coalesce((select max(id) from messages where order_id = o.id), 0), 's', o.status,
    't', coalesce((select json_agg(case when t.who = o.buyer then 'buyer' when t.who = o.seller then 'seller' else 'admin' end)
                   from chat_typing t where t.order_id = o.id and t.who <> p.address and t.at > now() - interval '6 seconds'), '[]'::json))
  from orders o join profiles p on p.inbox_token = p_token
  where o.id = p_order and (o.buyer = p.address or o.seller = p.address);
$$;
revoke all on function public.p2p_order_ver(uuid, uuid) from public;
grant execute on function public.p2p_order_ver(uuid, uuid) to anon;
