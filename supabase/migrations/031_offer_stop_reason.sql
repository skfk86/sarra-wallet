-- سبب إيقاف الإعلان من الإدارة، يراه صاحبه في «إعلاناتي»
alter table public.offers add column if not exists stop_reason text;
