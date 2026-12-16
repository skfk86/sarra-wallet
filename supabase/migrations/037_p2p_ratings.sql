-- 037 (تحسين 6: سمعة أوضح): تقييم بعد الصفقة، 👍 أو 👎 من كل طرف للآخر، مرة واحدة لكل صفقة مكتملة.
-- يكتب فيه خادم p2p وحده (service role)، فالجدول مقفول تماماً على anon وauthenticated.
create table if not exists public.p2p_ratings (
  order_id uuid not null references public.orders(id) on delete cascade,
  rater text not null,
  ratee text not null,
  positive boolean not null,
  created_at timestamptz not null default now(),
  primary key (order_id, rater),
  check (rater <> ratee)
);
create index if not exists p2p_ratings_ratee on public.p2p_ratings (ratee);
alter table public.p2p_ratings enable row level security;
revoke all on table public.p2p_ratings from public, anon, authenticated;
-- زمن التحرير يُحسب من audit_log (event = 'action_release')، فنضيف فهرساً يسرّع البحث بالبائع
create index if not exists audit_log_event_actor on public.audit_log (event, actor, created_at desc);
