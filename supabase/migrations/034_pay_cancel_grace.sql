-- إلغاء فاتورة حقيقية يبقيها مراقَبة 20 دقيقة (دفع وصل قبل الإلغاء أو بعده بقليل يسددها وتُخصم الرسوم).
-- رقم الطلب يعود متاحاً فور طلب الإلغاء، فيُستثنى من قيد التفرّد ما طُلب إلغاؤه
drop index if exists public.pay_inv_order;
create unique index pay_inv_order on public.pay_invoices (merchant_id, test, order_id)
  where order_id is not null and status not in ('expired', 'cancelled') and cancelled_at is null;
