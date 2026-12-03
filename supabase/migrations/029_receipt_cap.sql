-- حد الأدلة لكل طرف في الطلب (3 للمشتري و3 للبائع) مفروض في القاعدة نفسها:
-- فحص العدد في الخادم ثم الإدراج كان يسمح بتجاوز الحد بطلبات رفع متزامنة.
-- القفل على مستوى الطلب يجعل الإدراجات المتزامنة لنفس الطلب تمر واحدة تلو الأخرى، فالرابع يُرفض دائماً.
create or replace function public.order_receipts_cap() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtext('order_receipts:' || new.order_id::text));
  if (select count(*) from public.order_receipts where order_id = new.order_id and uploader = new.uploader) >= 3 then
    raise exception 'MAX_RECEIPTS' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists order_receipts_cap on public.order_receipts;
create trigger order_receipts_cap before insert on public.order_receipts
  for each row execute function public.order_receipts_cap();
revoke all on function public.order_receipts_cap() from public, anon, authenticated;
