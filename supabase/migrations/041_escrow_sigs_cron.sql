-- عقد الضمان (تدقيق 2026-12-21): تواقيع الطرفين محفوظة مع الطلب لإعادة الإرسال لو فشل المُمرِّر أو الشبكة.
-- كل توقيع يصلح لهذه الصفقة وحدها على هذا العقد، ولا يرسل المال إلا لمن يستحقه حسب العقد. لا يُعرض للمستخدمين (الخادم يحذفه من الرد).
alter table public.orders add column if not exists escrow_paid_sig text;
alter table public.orders add column if not exists escrow_release_sig text;
alter table public.orders add column if not exists escrow_cancel_sig text;
create index if not exists orders_escrow_paid_pending on public.orders (status) where escrow_kind = 'contract' and escrow_paid_sig is not null;

-- كل دقيقة: إعادة «دفعت» المعلّقة، ومراقبة إعدادات العقد (المالك/المشرف/الرسوم/الإيقاف) مع إشعار فوري، ورصيد المُمرِّر
do $$ begin
  if exists (select 1 from cron.job where jobname = 'p2p-escrow') then perform cron.unschedule('p2p-escrow'); end if;
end $$;
select cron.schedule('p2p-escrow', '* * * * *', $cron$
  select net.http_post(
    url := 'https://osdojhpsfbcqguoctbpk.supabase.co/functions/v1/p2p/cron',
    headers := jsonb_build_object('content-type', 'application/json', 'x-cron', (select v from public.push_cfg where k = 'cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000
  );
$cron$);
