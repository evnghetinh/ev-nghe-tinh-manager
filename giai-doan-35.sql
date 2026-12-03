-- GIAI ĐOẠN 35: Phiếu thu / phiếu chi trong Sổ quỹ được CHỌN NGÀY THU / NGÀY CHI (ghi bù khoản quên ghi)
-- Cách dùng: Supabase -> SQL Editor -> New query -> dán toàn bộ file này -> Run
-- Chạy lại nhiều lần vẫn an toàn. Cần đã chạy giai-doan-21, 32, 33.
--
-- ===== CAM KẾT KHÔNG LÀM SAI DỮ LIỆU HIỆN TẠI =====
--  * KHÔNG sửa / xóa dòng sổ quỹ, phiếu, kho, khoản thu, chi phí nào. Không thêm bảng, không thêm cột.
--  * Chỉ THÊM hàm mới: tao_phieu_thu / tao_phieu_chi bản có thêm ô ngày, so_quy_kiem_tra_ngay, so_quy_ngay_kiem.
--    Hàm cũ (không có ô ngày) KHÔNG đụng tới - phiếu ghi hôm nay chạy y như trước.
--  * Cuối file có KIỂM TRA TỰ ĐỘNG: số dòng + tổng tiền sổ quỹ, số dư 2 quỹ, bộ đếm số phiếu phải y hệt trước khi chạy.
--    Lệch -> báo lỗi và Supabase hủy toàn bộ file (không lưu gì).
--
-- ===== QUY TẮC NGÀY (chỉ áp dụng khi GHI LÙI NGÀY; ngày = hôm nay thì không kiểm tra gì thêm, giữ như cũ) =====
--  * Ngày thu / chi: không được ở tương lai; không được trước ngày bắt đầu của quỹ đó.
--  * Không ghi lùi vào khoảng ngày của KỲ CHIA TIỀN ĐÃ CHỐT (chưa hủy) - muốn ghi bù thì hủy kỳ đó trước (ghi lý do) rồi chốt lại.
--  * Cảnh báo (không chặn) nếu quỹ đó đã kiểm quỹ vào ngày sau ngày chọn: app bắt tích "Tôi đã hiểu, vẫn ghi".
--  * Nhật ký ghi lý do "Ghi lùi ngày DD/MM/YYYY".
--  * Số dư quỹ vẫn kiểm tra theo số dư hiện tại (giống trước). Nhật ký ghi rõ ngày thu / chi và người ghi, giờ máy chủ.

-- 0. Chốt chặn + chụp số liệu TRƯỚC khi chạy ---------------------------------------------------------------
do $$
begin
  if to_regclass('public.so_quy') is null or to_regclass('public.chia_tien_ky') is null
     or to_regprocedure('public.tao_phieu_chi(text, numeric, text, text, text, text, uuid, text)') is null then
    raise exception 'Chưa chạy đủ giai-doan-21, 32, 33. Hãy chạy các file đó trước.';
  end if;
end $$;

drop table if exists pg_temp.gd35_truoc;
create temp table gd35_truoc as
select 'quy:' || c.quy as k, public.quy_so_du_noi_bo(c.quy) as v from public.quy_cai_dat c
union all select 'dong_so_quy', count(*)::numeric from public.so_quy
union all select 'tong_so_quy', coalesce(sum(so_tien), 0) from public.so_quy
union all select 'dem:' || d.loai, d.so::numeric from public.so_quy_dem d;

-- 1. Kiểm tra ngày ghi phiếu -----------------------------------------------------------------------------------
-- 1a. Lý do không cho ghi (null = được ghi). Ngày = hôm nay: luôn null (giữ hành vi cũ). Nội bộ.
create or replace function public.so_quy_loi_ngay(p_quy text, p_ngay date) returns text
language plpgsql stable security definer set search_path = public as $$
declare v_bd date; k record;
begin
  if p_ngay is null then return 'Hãy chọn ngày'; end if;
  if p_ngay = public.ngay_hom_nay() then return null; end if;
  if p_ngay > public.ngay_hom_nay() then return 'Ngày không được ở tương lai'; end if;
  select ngay_bat_dau into v_bd from public.quy_cai_dat where quy = p_quy;
  if v_bd is not null and p_ngay < v_bd then
    return format('Ngày %s trước ngày bắt đầu sổ quỹ "%s" (%s). Chọn ngày từ %s trở đi',
                  to_char(p_ngay, 'DD/MM/YYYY'), p_quy, to_char(v_bd, 'DD/MM/YYYY'), to_char(v_bd, 'DD/MM/YYYY'));
  end if;
  select * into k from public.chia_tien_ky where not da_huy and p_ngay between tu and den order by tu limit 1;
  if found then
    return format('Ngày %s nằm trong kỳ chia tiền đã chốt (%s - %s). Muốn ghi bù: vào trang Chia tiền hủy kỳ đó (ghi lý do), ghi phiếu, rồi chốt lại',
                  to_char(p_ngay, 'DD/MM/YYYY'), to_char(k.tu, 'DD/MM/YYYY'), to_char(k.den, 'DD/MM/YYYY'));
  end if;
  return null;
end $$;
revoke execute on function public.so_quy_loi_ngay(text, date) from public, anon, authenticated;

-- 1b. Chặn khi ghi (dùng trong hàm tạo phiếu). Nội bộ.
create or replace function public.so_quy_kiem_tra_ngay(p_quy text, p_ngay date) returns void
language plpgsql stable security definer set search_path = public as $$
declare v_loi text;
begin
  if p_ngay = public.ngay_hom_nay() then return; end if;
  v_loi := public.so_quy_loi_ngay(p_quy, p_ngay);
  if v_loi is not null then raise exception '%', v_loi; end if;
end $$;
revoke execute on function public.so_quy_kiem_tra_ngay(text, date) from public, anon, authenticated;

-- 1c. Cho app hỏi trước khi ghi lùi ngày (chỉ Chủ): {"loi": ..., "canh_bao": ...}
create or replace function public.so_quy_ngay_kiem(p_quy text, p_ngay date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare v_kq date;
begin
  if not public.la_chu() then raise exception 'Chỉ Chủ xưởng được dùng sổ quỹ'; end if;
  if p_ngay = public.ngay_hom_nay() then return jsonb_build_object('loi', null, 'canh_bao', null); end if;
  select max(s.ngay) into v_kq from public.so_quy s
  where s.quy = p_quy and s.loai = 'kiem_quy' and s.ngay > p_ngay
    and not exists (select 1 from public.so_quy d where d.dao_cua = s.id);
  return jsonb_build_object(
    'loi', public.so_quy_loi_ngay(p_quy, p_ngay),
    'canh_bao', case when v_kq is null then null
                     else format('Quỹ "%s" đã kiểm quỹ ngày %s, sau ngày bạn chọn. Ghi lùi ngày có thể làm số kiểm quỹ lúc đó lệch', p_quy, to_char(v_kq, 'DD/MM/YYYY')) end);
end $$;
revoke execute on function public.so_quy_ngay_kiem(text, date) from public, anon;
grant execute on function public.so_quy_ngay_kiem(text, date) to authenticated;

-- 2. Phiếu thu có ngày thu ---------------------------------------------------------------------------------
create or replace function public.tao_phieu_thu(p_quy text, p_so_tien numeric, p_doi_tuong text, p_ten text, p_ma_phieu text, p_danh_muc text, p_ghi_chu text, p_ngay date)
returns text language plpgsql security definer set search_path = public as $$
declare v_so bigint; v_ma text; v_oid uuid; v_ten text := nullif(btrim(coalesce(p_ten, '')), ''); f record; v_dm text := coalesce(nullif(btrim(coalesce(p_danh_muc, '')), ''), 'Thu khác'); lt record; v_co_loai boolean;
begin
  perform public.so_quy_kiem_tra_chung(p_quy);
  perform public.so_quy_kiem_tra_ngay(p_quy, p_ngay);
  if p_so_tien is null or p_so_tien <= 0 or p_so_tien <> round(p_so_tien) then raise exception 'Số tiền phải là số nguyên lớn hơn 0'; end if;
  if p_doi_tuong not in ('khach', 'nha_cung_cap', 'tho', 'khac') then raise exception 'Đối tượng không hợp lệ'; end if;
  if char_length(coalesce(p_ghi_chu, '')) > 500 or char_length(v_dm) > 100 or char_length(coalesce(v_ten, '')) > 200 then raise exception 'Nội dung quá dài'; end if;
  select * into lt from public.loai_phieu_thu t where lower(t.ten) = lower(v_dm);
  v_co_loai := found;
  if v_co_loai then
    if lt.lien_ket is not null then raise exception 'Loại thu "%" phải ghi để gắn với mục Vốn. Hãy tải lại trang (Ctrl+F5) rồi chọn loại này trong form phiếu thu', lt.ten; end if;
    v_dm := lt.ten;
  end if;
  if nullif(btrim(coalesce(p_ma_phieu, '')), '') is not null then
    select * into f from public.so_quy_tim_phieu(p_ma_phieu); v_oid := f.oid;
    v_ten := coalesce(v_ten, f.khach);
  end if;
  update public.so_quy_dem set so = so + 1 where loai = 'THU' returning so into v_so;
  v_ma := 'THU' || lpad(v_so::text, 4, '0');
  perform public.so_quy_ghi('thu', p_quy, p_so_tien, p_ngay, v_ma, null, p_doi_tuong, v_ten, v_oid, null, null, v_dm, case when v_co_loai then lt.tinh_vao_lai_lo else null end, p_ghi_chu, null, null);
  perform public.ghi_nhat_ky('phieu_thu', 'Sổ quỹ', v_ma, v_ten, null, 'so_quy', null, null,
    jsonb_build_object('quy', p_quy, 'so_tien', p_so_tien, 'ngay_thu', p_ngay, 'doi_tuong', p_doi_tuong, 'danh_muc', v_dm, 'ghi_chu', p_ghi_chu),
    case when p_ngay <> public.ngay_hom_nay() then 'Ghi lùi ngày ' || to_char(p_ngay, 'DD/MM/YYYY') end);
  return v_ma;
end $$;
revoke execute on function public.tao_phieu_thu(text, numeric, text, text, text, text, text, date) from public, anon;
grant execute on function public.tao_phieu_thu(text, numeric, text, text, text, text, text, date) to authenticated;

-- 3. Phiếu chi có ngày chi ---------------------------------------------------------------------------------
create or replace function public.tao_phieu_chi(p_quy text, p_so_tien numeric, p_loai_chi text, p_doi_tuong text, p_ten text, p_ma_phieu text, p_import uuid, p_ghi_chu text, p_ngay date)
returns text language plpgsql security definer set search_path = public as $$
declare v_so bigint; v_ma text; v_oid uuid; v_ten text := nullif(btrim(coalesce(p_ten, '')), ''); f record; l record; v_du numeric;
begin
  perform public.so_quy_kiem_tra_chung(p_quy);
  perform public.so_quy_kiem_tra_ngay(p_quy, p_ngay);
  if p_so_tien is null or p_so_tien <= 0 or p_so_tien <> round(p_so_tien) then raise exception 'Số tiền phải là số nguyên lớn hơn 0'; end if;
  if p_doi_tuong not in ('khach', 'nha_cung_cap', 'tho', 'khac') then raise exception 'Đối tượng không hợp lệ'; end if;
  select * into l from public.loai_phieu_chi where ten = p_loai_chi;
  if not found then raise exception 'Loại phiếu chi không hợp lệ'; end if;
  if l.lien_ket is not null then raise exception 'Loại chi "%" phải ghi để gắn với Chi phí mở xưởng. Hãy tải lại trang (Ctrl+F5) rồi chọn loại này trong form phiếu chi', l.ten; end if;
  if char_length(coalesce(p_ghi_chu, '')) > 500 or char_length(coalesce(v_ten, '')) > 200 then raise exception 'Nội dung quá dài'; end if;
  if nullif(btrim(coalesce(p_ma_phieu, '')), '') is not null then
    select * into f from public.so_quy_tim_phieu(p_ma_phieu); v_oid := f.oid;
    v_ten := coalesce(v_ten, f.khach);
  end if;
  if p_import is not null and not exists (select 1 from public.stock_imports where id = p_import) then raise exception 'Không tìm thấy lần nhập hàng'; end if;
  v_du := public.quy_so_du_noi_bo(p_quy);
  if p_so_tien > v_du then
    raise exception 'Quỹ "%" chỉ còn % đ, không đủ chi % đ. Kiểm tra lại số dư đầu kỳ / chuyển quỹ / kiểm quỹ', p_quy, round(v_du), round(p_so_tien);
  end if;
  update public.so_quy_dem set so = so + 1 where loai = 'CHI' returning so into v_so;
  v_ma := 'CHI' || lpad(v_so::text, 4, '0');
  perform public.so_quy_ghi('chi', p_quy, -p_so_tien, p_ngay, v_ma, null, p_doi_tuong, v_ten, v_oid, null, p_import, l.ten, l.tinh_vao_lai_lo, p_ghi_chu, null, null);
  perform public.ghi_nhat_ky('phieu_chi', 'Sổ quỹ', v_ma, v_ten, null, 'so_quy', null, null,
    jsonb_build_object('quy', p_quy, 'so_tien', p_so_tien, 'ngay_chi', p_ngay, 'loai_chi', l.ten, 'tinh_vao_lai_lo', l.tinh_vao_lai_lo, 'doi_tuong', p_doi_tuong, 'ghi_chu', p_ghi_chu),
    case when p_ngay <> public.ngay_hom_nay() then 'Ghi lùi ngày ' || to_char(p_ngay, 'DD/MM/YYYY') end);
  return v_ma;
end $$;
revoke execute on function public.tao_phieu_chi(text, numeric, text, text, text, text, uuid, text, date) from public, anon;
grant execute on function public.tao_phieu_chi(text, numeric, text, text, text, text, uuid, text, date) to authenticated;

notify pgrst, 'reload schema';

-- 4. KIỂM TRA TỰ ĐỘNG (lệch -> báo lỗi, Supabase hủy toàn bộ file) ---------------------------------------------
do $$
declare v_lech text;
begin
  select string_agg(t.k || ' (trước ' || t.v || ', sau ' || coalesce(s.v::text, 'không có') || ')', '; ') into v_lech
  from pg_temp.gd35_truoc t
  left join (
    select 'quy:' || c.quy as k, public.quy_so_du_noi_bo(c.quy) as v from public.quy_cai_dat c
    union all select 'dong_so_quy', count(*)::numeric from public.so_quy
    union all select 'tong_so_quy', coalesce(sum(so_tien), 0) from public.so_quy
    union all select 'dem:' || d.loai, d.so::numeric from public.so_quy_dem d
  ) s on s.k = t.k
  where s.v is distinct from t.v;
  if v_lech is not null then raise exception 'DỪNG: số liệu cũ bị thay đổi: %', v_lech; end if;

  if to_regprocedure('public.tao_phieu_thu(text, numeric, text, text, text, text, text, date)') is null
     or to_regprocedure('public.tao_phieu_chi(text, numeric, text, text, text, text, uuid, text, date)') is null
     or to_regprocedure('public.so_quy_ngay_kiem(text, date)') is null then
    raise exception 'DỪNG: chưa tạo được hàm phiếu thu / chi có ngày';
  end if;
end $$;

-- Kết quả xem sau khi Run (số liệu phải giống hệt trước khi chạy)
select t.k as muc, t.v as truoc_khi_chay from pg_temp.gd35_truoc t order by 1;
