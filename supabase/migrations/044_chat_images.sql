-- صور المحادثة (1.0.24): مسار الصورة في المخزن الخاص receipts تحت مجلد الطلب. لا يصل للتطبيق إلا رابط مؤقت من الخادم.
alter table public.messages add column if not exists image_path text;
alter table public.messages drop constraint if exists messages_image_path_chk;
alter table public.messages add constraint messages_image_path_chk
  check (image_path is null or (length(image_path) < 200 and image_path ~ '^[0-9a-f-]{36}/chat-[0-9]+-[0-9a-f]{8}\.(jpg|webp)$'));
create index if not exists messages_image_idx on public.messages(order_id) where image_path is not null;
