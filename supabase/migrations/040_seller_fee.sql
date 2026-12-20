-- عمولة صاحب الإعلان (قرار المالك 2026-12-20): في إعلان البيع يدفعها البائع فوق الكمية، فتُحفظ منفصلة عن fee_usdt
-- (fee_usdt = ما يُخصم من المشتري: عمولة إعلان الشراء + رسوم الشبكة). الطلبات القديمة = 0، فلا يتغير حسابها.
alter table public.orders add column if not exists seller_fee_usdt numeric not null default 0;
