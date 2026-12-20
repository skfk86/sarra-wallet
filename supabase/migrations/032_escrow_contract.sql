-- طلبات P2P التي يحجز مبلغها عقد الضمان على BNB Chain بدل OxaPay
alter table public.orders add column if not exists escrow_kind text;
alter table public.orders add column if not exists escrow_tx text;
alter table public.orders add column if not exists escrow_pay_window integer;
