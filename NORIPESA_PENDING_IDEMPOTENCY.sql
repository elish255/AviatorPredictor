create unique index if not exists aviator_payments_one_pending_noripesa_idx
on public.aviator_payments (user_id, package_no)
where status = 'PENDING' and left(order_id, 9) = 'noripesa_';
