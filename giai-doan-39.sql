-- GIAI ĐOẠN 39: Chặn THU TIỀN VỚI NGÀY TRONG TƯƠNG LAI (khoản thu của phiếu, thu nợ khách, thu khi hoàn thành phiếu)
-- Cách dùng: Supabase -> SQL Editor -> New query -> dán toàn bộ file này -> Run
-- Chạy lại nhiều lần vẫn an toàn. Cần đã chạy giai-doan-20, 22.
--
-- ===== CAM KẾT KHÔNG LÀM SAI DỮ LIỆU HIỆN TẠI =====
--  * KHÔNG sửa / xóa khoản thu, dòng sổ quỹ nào. Không thêm bảng, không thêm cột.
--  * Chỉ thêm 1 trigger chạy TRƯỚC KHI THÊM khoản thu mới (order_payments, loại 'thu'):
--    ngày thu sau hôm nay (giờ Việt Nam) -> báo lỗi, không lưu gì. Thu hôm nay hoặc ghi lùi ngày cũ vẫn được như trước.
--  * Dòng đảo / điều chỉnh (hủy phiếu, sửa phiếu) luôn ghi ngày hôm nay nên không bị ảnh hưởng.
--  * Khoản thu cũ đã lỡ ghi ngày tương lai KHÔNG bị đụng tới (cuối file chỉ liệt kê để anh xem).
--  * Cuối file có KIỂM TRA TỰ ĐỘNG: số dòng + tổng tiền khoản thu và sổ quỹ y hệt trước khi chạy.

-- 0. Chốt chặn + chụp số liệu TRƯỚC khi chạy ---------------------------------------------------------------
do $$
begin
  if to_regclass('public.order_payments') is null or to_regclass('public.so_quy') is null
     or to_regprocedure('public.ngay_hom_nay()') is null then
    raise exception 'Chưa chạy đủ giai-doan-20, 21, 22. Hãy chạy các file đó trước.';
  end if;
end $$;

drop table if exists pg_temp.gd39_truoc;
create temp table gd39_truoc as
select 'dong_khoan_thu' as k, count(*)::numeric as v from public.order_payments
union all select 'tong_khoan_thu', coalesce(sum(so_tien), 0) from public.order_payments
union all select 'dong_so_quy', count(*)::numeric from public.so_quy
union all select 'tong_so_quy', coalesce(sum(so_tien), 0) from public.so_quy;

-- 1. Trigger chặn ngày thu tương lai -----------------------------------------------------------------------
create or replace function public.chan_thu_ngay_tuong_lai() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.loai = 'thu' and new.ngay_thu > public.ngay_hom_nay() then
    raise exception 'Ngày thu tiền (%) không được sau hôm nay (%). Hãy chọn lại ngày thu.',
      to_char(new.ngay_thu, 'DD/MM/YYYY'), to_char(public.ngay_hom_nay(), 'DD/MM/YYYY');
  end if;
  return new;
end $$;
revoke execute on function public.chan_thu_ngay_tuong_lai() from public, anon, authenticated;
drop trigger if exists chan_thu_ngay_tuong_lai on public.order_payments;
create trigger chan_thu_ngay_tuong_lai before insert on public.order_payments
  for each row execute function public.chan_thu_ngay_tuong_lai();

-- 2. KIỂM TRA TỰ ĐỘNG (lệch -> báo lỗi, Supabase hủy toàn bộ file) ---------------------------------------------
do $$
declare v_lech text;
begin
  select string_agg(t.k || ' (trước ' || t.v || ', sau ' || coalesce(s.v::text, 'không có') || ')', '; ') into v_lech
  from pg_temp.gd39_truoc t
  left join (
    select 'dong_khoan_thu' as k, count(*)::numeric as v from public.order_payments
    union all select 'tong_khoan_thu', coalesce(sum(so_tien), 0) from public.order_payments
    union all select 'dong_so_quy', count(*)::numeric from public.so_quy
    union all select 'tong_so_quy', coalesce(sum(so_tien), 0) from public.so_quy
  ) s on s.k = t.k
  where s.v is distinct from t.v;
  if v_lech is not null then raise exception 'DỪNG: số liệu cũ bị thay đổi: %', v_lech; end if;
  if not exists (select 1 from pg_trigger where tgname = 'chan_thu_ngay_tuong_lai' and tgrelid = 'public.order_payments'::regclass) then
    raise exception 'DỪNG: chưa tạo được chốt chặn ngày thu';
  end if;
end $$;

-- Kết quả xem sau khi Run: các khoản thu CŨ đã lỡ ghi ngày tương lai (chỉ để xem, không sửa)
select o.code as so_phieu, p.ngay_thu, p.so_tien, p.hinh_thuc, p.da_huy, p.ghi_chu
from public.order_payments p join public.repair_orders o on o.id = p.order_id
where p.loai = 'thu' and p.ngay_thu > public.ngay_hom_nay()
order by p.ngay_thu;
