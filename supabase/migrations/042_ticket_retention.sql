-- تذاكر الدعم (قرار المالك 2026-12-21): التذكرة المقفولة تُحذف تلقائياً بعد 30 يوماً من قفلها.
-- لا تُحذف تذكرة صاحبها عنده طلب P2P لم ينتهِ (مفتوح أو في نزاع أو فشل تحريره/إعادته)، ولا تذكرة صاحبها كان طرفاً
-- في نزاع خلال آخر 180 يوماً: قد تُحتاج دليلاً لو جاءت شكوى متأخرة. التذاكر المفتوحة أو المُجاب عليها لا تُمسّ.
alter table public.support_tickets add column if not exists closed_at timestamptz;
update public.support_tickets set closed_at = coalesce(replied_at, created_at) where status = 'closed' and closed_at is null;
create index if not exists support_tickets_closed_idx on public.support_tickets (closed_at) where status = 'closed';

-- وقت القفل يُسجَّل في قاعدة البيانات نفسها، فلا يعتمد على نسخة دالة support
create or replace function public.support_ticket_closed_at() returns trigger language plpgsql set search_path = public as $$
begin
  if new.status = 'closed' and (tg_op = 'INSERT' or old.status is distinct from 'closed') then new.closed_at := now();
  elsif new.status <> 'closed' then new.closed_at := null; end if;
  return new;
end $$;
drop trigger if exists support_ticket_closed_at on public.support_tickets;
create trigger support_ticket_closed_at before insert or update of status on public.support_tickets
  for each row execute function public.support_ticket_closed_at();

create or replace function public.sarra_purge_tickets(p_days int default 30)
returns int language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from support_tickets t
   where t.status = 'closed'
     and t.closed_at < now() - make_interval(days => greatest(coalesce(p_days, 30), 30)) -- حد أدنى 30 يوماً مهما مُرِّر
     and not exists (
       select 1 from orders o
        where (o.buyer = t.address or o.seller = t.address)
          and (o.status in ('awaiting_deposit', 'funded', 'paid', 'disputed', 'releasing', 'refunding', 'release_failed', 'refund_failed')
               or (o.dispute_by is not null and o.updated_at > now() - interval '180 days')));
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.sarra_purge_tickets(int) from public, anon, authenticated;
grant execute on function public.sarra_purge_tickets(int) to service_role;

-- يومياً الساعة 03:20 بتوقيت UTC
do $$ begin
  if exists (select 1 from cron.job where jobname = 'support-tickets-purge') then perform cron.unschedule('support-tickets-purge'); end if;
end $$;
select cron.schedule('support-tickets-purge', '20 3 * * *', $cron$ select public.sarra_purge_tickets(30); $cron$);
