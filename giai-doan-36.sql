-- =====================================================================================================
-- GIAI ĐOẠN 36: QUỸ CÔNG ĐOÀN của xưởng
-- - Sổ riêng, tiền để riêng 1 chỗ. KHÔNG liên quan Sổ quỹ Tiền mặt/Tài khoản, doanh thu, lợi nhuận, chia tiền.
-- - Chỉ Chủ xưởng ghi thu/chi. Mọi tài khoản đã được cấp vai trò (Chủ + KTV) đều xem được.
-- - Dòng đã ghi không sửa, không xóa. Ghi sai thì "Hủy dòng" = thêm dòng đảo có lý do.
-- - Chỉ TẠO MỚI bảng + hàm. Không sửa bảng/hàm/dữ liệu cũ. Chạy lại an toàn. Tự kiểm tra, lệch thì hủy toàn bộ.
-- =====================================================================================================
begin;

-- 0. Chụp số liệu cũ trước khi chạy ---------------------------------------------------------------------
-- (Supabase SQL Editor có thể tự commit từng câu: không dùng "on commit drop", ghi rõ pg_temp)
drop table if exists pg_temp.gd36_truoc;
create temp table gd36_truoc as
select (select count(*) from public.so_quy) as so_dong_quy,
       (select coalesce(sum(so_tien), 0) from public.so_quy) as tong_quy,
       (select count(*) from public.repair_orders) as so_phieu,
       (select count(*) from public.stock_ledger) as so_kho,
       (select count(*) from public.chia_tien_ky) as so_ky;

-- 1. Bảng sổ quỹ công đoàn -----------------------------------------------------------------------------
--    so_tien có dấu: thu > 0, chi < 0. Dòng đảo mang số ngược dấu của dòng gốc.
create table if not exists public.quy_cong_doan (
  id              uuid primary key default gen_random_uuid(),
  seq             bigint generated always as identity,
  created_at      timestamptz not null default now(),
  ngay            date not null default public.ngay_hom_nay(),
  loai            text not null check (loai in ('thu', 'chi')),
  so_tien         numeric(18,0) not null check (so_tien <> 0),
  noi_dung        text not null check (length(btrim(noi_dung)) > 0),
  dao_cua         uuid references public.quy_cong_doan(id),
  ly_do           text,
  created_by      uuid,
  created_by_name text
);
create unique index if not exists quy_cong_doan_dao_uq on public.quy_cong_doan(dao_cua) where dao_cua is not null;
create index if not exists quy_cong_doan_ngay_idx on public.quy_cong_doan(ngay);

-- Ghi tự động người ghi + giờ ghi (dùng lại hàm có sẵn)
drop trigger if exists ep_nguoi_thuc_hien on public.quy_cong_doan;
create trigger ep_nguoi_thuc_hien before insert on public.quy_cong_doan
  for each row execute function public.ep_nguoi_thuc_hien();

-- Chặn sửa / xóa / xóa sạch
create or replace function public.quy_cong_doan_chan_sua_xoa()
returns trigger language plpgsql as $$
begin
  raise exception 'Quỹ công đoàn: dòng đã ghi không được sửa hoặc xóa. Ghi sai thì bấm Hủy dòng (thêm dòng đảo có lý do)';
end $$;
drop trigger if exists chan_sua_xoa on public.quy_cong_doan;
create trigger chan_sua_xoa before update or delete on public.quy_cong_doan
  for each row execute function public.quy_cong_doan_chan_sua_xoa();
drop trigger if exists chan_truncate on public.quy_cong_doan;
create trigger chan_truncate before truncate on public.quy_cong_doan
  for each statement execute function public.quy_cong_doan_chan_sua_xoa();

-- 2. Quyền: ai có vai trò (Chủ, KTV) thì XEM. Không ai ghi trực tiếp, chỉ ghi qua hàm của Chủ.
alter table public.quy_cong_doan enable row level security;
drop policy if exists qcd_ai_cung_xem on public.quy_cong_doan;
create policy qcd_ai_cung_xem on public.quy_cong_doan for select to authenticated
  using (exists (select 1 from public.user_roles r where r.user_id = auth.uid()));
revoke all on public.quy_cong_doan from public, anon, authenticated;
grant select on public.quy_cong_doan to authenticated;

-- 3. Ghi thu / chi (chỉ Chủ) ---------------------------------------------------------------------------
create or replace function public.quy_cong_doan_ghi(p_loai text, p_so_tien numeric, p_noi_dung text, p_ngay date default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_ngay date := coalesce(p_ngay, public.ngay_hom_nay()); v_du numeric; v_id uuid;
begin
  if not public.la_chu() then raise exception 'Chỉ Chủ xưởng được ghi thu chi quỹ công đoàn'; end if;
  if p_loai not in ('thu', 'chi') then raise exception 'Loại phải là thu hoặc chi'; end if;
  if p_so_tien is null or p_so_tien <= 0 or p_so_tien <> trunc(p_so_tien) then raise exception 'Số tiền phải là số nguyên lớn hơn 0'; end if;
  if nullif(btrim(coalesce(p_noi_dung, '')), '') is null then raise exception 'Phải ghi nội dung'; end if;
  if v_ngay > public.ngay_hom_nay() then raise exception 'Không ghi được ngày sau hôm nay'; end if;
  perform pg_advisory_xact_lock(hashtext('quy_cong_doan'));
  if p_loai = 'chi' then
    select coalesce(sum(so_tien), 0) into v_du from public.quy_cong_doan;
    if v_du < p_so_tien then
      raise exception 'Quỹ công đoàn chỉ còn % đ, không đủ chi % đ', replace(to_char(v_du, 'FM999G999G999G999'), ',', '.'), replace(to_char(p_so_tien, 'FM999G999G999G999'), ',', '.');
    end if;
  end if;
  insert into public.quy_cong_doan (ngay, loai, so_tien, noi_dung)
  values (v_ngay, p_loai, case when p_loai = 'thu' then p_so_tien else -p_so_tien end, btrim(p_noi_dung))
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.quy_cong_doan_ghi(text, numeric, text, date) from public, anon;
grant execute on function public.quy_cong_doan_ghi(text, numeric, text, date) to authenticated;

-- 4. Hủy dòng = thêm dòng đảo (chỉ Chủ) ----------------------------------------------------------------
create or replace function public.quy_cong_doan_huy(p_id uuid, p_ly_do text)
returns uuid language plpgsql security definer set search_path = public as $$
declare g public.quy_cong_doan; v_du numeric; v_id uuid;
begin
  if not public.la_chu() then raise exception 'Chỉ Chủ xưởng được hủy dòng quỹ công đoàn'; end if;
  if nullif(btrim(coalesce(p_ly_do, '')), '') is null then raise exception 'Phải ghi lý do hủy'; end if;
  perform pg_advisory_xact_lock(hashtext('quy_cong_doan'));
  select * into g from public.quy_cong_doan where id = p_id;
  if not found then raise exception 'Không tìm thấy dòng cần hủy'; end if;
  if g.dao_cua is not null then raise exception 'Đây là dòng hủy, không hủy tiếp được'; end if;
  if exists (select 1 from public.quy_cong_doan where dao_cua = p_id) then raise exception 'Dòng này đã hủy rồi'; end if;
  if g.so_tien > 0 then  -- hủy một khoản thu làm quỹ giảm
    select coalesce(sum(so_tien), 0) into v_du from public.quy_cong_doan;
    if v_du < g.so_tien then raise exception 'Hủy khoản thu này làm quỹ âm (quỹ còn % đ)', replace(to_char(v_du, 'FM999G999G999G999'), ',', '.'); end if;
  end if;
  insert into public.quy_cong_doan (ngay, loai, so_tien, noi_dung, dao_cua, ly_do)
  values (public.ngay_hom_nay(), g.loai, -g.so_tien, 'Hủy: ' || g.noi_dung, g.id, btrim(p_ly_do))
  returning id into v_id;
  return v_id;
end $$;
revoke execute on function public.quy_cong_doan_huy(uuid, text) from public, anon;
grant execute on function public.quy_cong_doan_huy(uuid, text) to authenticated;

-- 5. Tự kiểm tra: dữ liệu cũ không đổi -----------------------------------------------------------------
do $$
declare t record; s record;
begin
  select * into t from pg_temp.gd36_truoc;
  select (select count(*) from public.so_quy) as so_dong_quy,
         (select coalesce(sum(so_tien), 0) from public.so_quy) as tong_quy,
         (select count(*) from public.repair_orders) as so_phieu,
         (select count(*) from public.stock_ledger) as so_kho,
         (select count(*) from public.chia_tien_ky) as so_ky into s;
  if to_jsonb(t) <> to_jsonb(s) then
    raise exception 'GIAI ĐOẠN 36: số liệu cũ bị lệch (trước % / sau %), đã hủy toàn bộ', to_jsonb(t), to_jsonb(s);
  end if;
  raise notice 'GIAI ĐOẠN 36 OK: dữ liệu cũ không đổi %', to_jsonb(s);
end $$;

commit;

-- Kết quả hiện ở bảng Results: thấy dòng này là đã chạy xong
select 'GIAI ĐOẠN 36 OK' as ket_qua, (select count(*) from public.quy_cong_doan) as so_dong_quy_cong_doan;
