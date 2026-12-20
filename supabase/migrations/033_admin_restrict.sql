-- تقييد مؤقت من المشرف: يمنع فتح الصفقات والإعلانات حتى تاريخ محدد (أخف من الحظر الكامل)
alter table public.profiles add column if not exists restricted_until timestamptz;
alter table public.profiles add column if not exists restrict_reason text;
