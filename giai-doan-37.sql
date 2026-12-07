-- GIAI ĐOẠN 37: Nút "Nhập thêm" trên thẻ phụ tùng (nhập thêm hàng cho 1 món đã có)
-- Cách dùng: Supabase -> SQL Editor -> New query -> dán toàn bộ file này -> Run
-- Chạy lại nhiều lần vẫn an toàn. Cần đã chạy giai-doan-15, 16, 20, 21, 35.
--
-- ===== CAM KẾT KHÔNG LÀM SAI DỮ LIỆU HIỆN TẠI =====
--  * KHÔNG sửa / xóa dòng phiếu, sổ quỹ, sổ kho, lần nhập, giá vốn nào đang có. Không xóa bảng, không xóa cột.
--  * Thêm 1 cột mới (để trống ở dòng cũ): stock_import_items.gia_von_sau = giá vốn của món ngay sau lần nhập đó.
--  * Thêm hàm mới nhap_them(...). Mỗi lần bấm "Nhập thêm" CHỈ THÊM dòng mới, đúng luồng Nhập hàng:
--      1 lần nhập (stock_imports + stock_import_items, ngày nhập = ngày chọn) -> hiện ở trang Nhập hàng,
--        mục "Tiền hàng nhập vào kho" và được hủy bằng nút Hủy lần nhập như mọi lần nhập khác;
--      sổ kho cộng tồn (loai 'nhap_hang') -> tồn mới = tồn cũ + số nhập;
--      trả Tiền mặt / Chuyển khoản -> tự tạo phiếu chi "Nhập hàng trả ngay" (gắn lần nhập, không tính lãi lỗ);
--      Chưa trả -> không ghi quỹ (sau này trả bằng phiếu chi "Trả nhà cung cấp" trong Sổ quỹ);
--      giá vốn mới = BÌNH QUÂN GIA QUYỀN: (tồn cũ × vốn cũ + tiền lần nhập) / (tồn cũ + số nhập).
--    Giá vốn đã chốt của phiếu cũ (repair_item_costs) KHÔNG đổi. Phiếu chưa hoàn thành sẽ dùng giá vốn mới khi hoàn thành (như trước).
--    Lỗi ở bất kỳ bước nào (ví dụ quỹ không đủ tiền) -> không lưu gì cả.
--  * Hàm huy_lan_nhap: chỉ đổi 1 dòng để khi hủy lần "Nhập thêm" thì giá vốn quay về đúng số trước lần nhập.
--    Lần nhập cũ (cột gia_von_sau để trống) chạy y hệt như trước.
--  * Cuối file có KIỂM TRA TỰ ĐỘNG: số dòng + tổng tiền sổ quỹ, số dư quỹ, sổ kho, tồn, giá vốn, lần nhập, giá vốn phiếu
--    phải y hệt trước khi chạy. Lệch -> báo lỗi và Supabase hủy toàn bộ file (không lưu gì).
--  * Chỉ Chủ xưởng gọi được (kiểm tra trong hàm). Nhân viên không thấy giá nhập (bảng nhập hàng, giá vốn vẫn chỉ Chủ xem).

-- 0. Chốt chặn + chụp số liệu TRƯỚC khi chạy ---------------------------------------------------------------
do $$
begin
  if to_regclass('public.stock_imports') is null or to_regclass('public.so_quy') is null
     or to_regprocedure('public.doi_ton(uuid, numeric, text, uuid, uuid, text)') is null
     or to_regprocedure('public.tao_phieu_chi(text, numeric, text, text, text, text, uuid, text, date)') is null
     or to_regprocedure('public.huy_lan_nhap(uuid, text)') is null
     or to_regprocedure('public.ngay_hom_nay()') is null then
    raise exception 'Chưa chạy đủ giai-doan-15, 16, 20, 21, 35. Hãy chạy các file đó trước.';
  end if;
  if not exists (select 1 from public.loai_phieu_chi where ten = 'Nhập hàng trả ngay') then
    raise exception 'Không thấy loại phiếu chi "Nhập hàng trả ngay" (giai-doan-21). Dừng, không sửa gì.';
  end if;
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'stock_import_items' and column_name = 'gia_nhap_goc') then
    raise exception 'Chưa chạy giai-doan-16 (đơn vị quy đổi). Dừng, không sửa gì.';
  end if;
end $$;

drop table if exists pg_temp.gd37_truoc;
create temp table gd37_truoc as
select 'quy:' || c.quy as k, public.quy_so_du_noi_bo(c.quy) as v from public.quy_cai_dat c
union all select 'dong_so_quy', count(*)::numeric from public.so_quy
union all select 'tong_so_quy', coalesce(sum(so_tien), 0) from public.so_quy
union all select 'dem:' || d.loai, d.so::numeric from public.so_quy_dem d
union all select 'dong_so_kho', count(*)::numeric from public.stock_ledger
union all select 'tong_so_kho', coalesce(sum(so_luong), 0) from public.stock_ledger
union all select 'tong_ton', coalesce(sum(stock), 0) from public.parts
union all select 'so_phu_tung', count(*)::numeric from public.parts
union all select 'tong_gia_von_hien_tai', coalesce(sum(cost_price), 0) from public.part_costs
union all select 'lan_nhap', count(*)::numeric from public.stock_imports
union all select 'tien_lan_nhap', coalesce(sum(total), 0) from public.stock_imports
union all select 'lan_nhap_da_huy', count(*)::numeric from public.stock_imports where da_huy
union all select 'dong_nhap', count(*)::numeric from public.stock_import_items
union all select 'tien_dong_nhap', coalesce(sum(qty * cost_price), 0) from public.stock_import_items
union all select 'gia_von_phieu', coalesce(sum(cost_price), 0) from public.repair_item_costs
union all select 'dong_gia_von_phieu', count(*)::numeric from public.repair_item_costs;

-- 1. Cột mới: giá vốn của món ngay sau lần nhập (chỉ lần "Nhập thêm" ghi; dòng cũ để trống) ------------------
alter table public.stock_import_items add column if not exists gia_von_sau numeric(16,4);

-- 2. Hàm Nhập thêm cho 1 phụ tùng --------------------------------------------------------------------------
--  p_don_vi: 'ban' (đơn vị bán) hoặc 'nhap' (đơn vị nhập, quy đổi theo hệ số của món)
--  p_gia_nhap: giá 1 đơn vị đã chọn ở p_don_vi
--  p_hinh_thuc: 'tien_mat' | 'chuyen_khoan' | 'chua_tra'
create or replace function public.nhap_them(p_part uuid, p_so_luong numeric, p_don_vi text, p_gia_nhap numeric,
                                            p_hinh_thuc text, p_ncc text, p_ngay date, p_ghi_chu text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  p record; v_id uuid; v_ncc text := nullif(btrim(coalesce(p_ncc, '')), ''); v_gc text := nullif(btrim(coalesce(p_ghi_chu, '')), '');
  v_ngay date := coalesce(p_ngay, public.ngay_hom_nay());
  v_dv text := case when lower(coalesce(p_don_vi, 'ban')) = 'nhap' then 'nhap' else 'ban' end;
  v_qty_ban numeric; v_cost_ban numeric; v_goc_unit text; v_tien numeric; v_tong numeric;
  v_old numeric; v_has boolean; v_moi numeric; v_ton_moi numeric; v_quy text; v_ma_chi text; v_ten text;
begin
  if not public.la_chu() then raise exception 'Chỉ Chủ xưởng được nhập hàng'; end if;
  if p_so_luong is null or p_so_luong <= 0 then raise exception 'Số lượng nhập thêm phải lớn hơn 0'; end if;
  if p_so_luong <> round(p_so_luong, 3) then raise exception 'Số lượng chỉ được tối đa 3 chữ số thập phân'; end if;
  if p_gia_nhap is null or p_gia_nhap <= 0 then raise exception 'Giá nhập phải lớn hơn 0'; end if;
  if p_gia_nhap <> round(p_gia_nhap, 4) then raise exception 'Giá nhập không hợp lệ'; end if;
  if p_hinh_thuc not in ('tien_mat', 'chuyen_khoan', 'chua_tra') then raise exception 'Hãy chọn hình thức trả'; end if;
  if v_ngay > public.ngay_hom_nay() then raise exception 'Ngày nhập không được ở tương lai'; end if;
  if char_length(coalesce(v_ncc, '')) > 200 then raise exception 'Tên nhà cung cấp quá dài (tối đa 200 ký tự)'; end if;
  if char_length(coalesce(v_gc, '')) > 500 then raise exception 'Ghi chú quá dài (tối đa 500 ký tự)'; end if;

  select * into p from public.parts where id = p_part for update;
  if not found then raise exception 'Không tìm thấy phụ tùng'; end if;

  if v_dv = 'nhap' then
    v_qty_ban := round(p_so_luong * p.he_so, 3);
    v_cost_ban := round(p_gia_nhap / p.he_so, 4);
    v_goc_unit := p.don_vi_nhap;
  else
    v_qty_ban := p_so_luong;
    v_cost_ban := round(p_gia_nhap, 4);
    v_goc_unit := p.don_vi_ban;
  end if;
  if v_qty_ban <= 0 then raise exception 'Số lượng quá nhỏ'; end if;
  v_tien := p_so_luong * p_gia_nhap;           -- tiền lần nhập (chính xác)
  v_tong := round(v_tien);                      -- tiền lần nhập (làm tròn đồng, giống trang Nhập hàng)
  if v_tong <= 0 then raise exception 'Tiền lần nhập phải lớn hơn 0'; end if;

  -- Giá vốn bình quân gia quyền (theo đơn vị bán). Tồn cũ <= 0 hoặc chưa có giá vốn -> lấy giá lần này.
  select cost_price into v_old from public.part_costs where part_id = p.id for update;
  v_has := found;
  if v_has and coalesce(v_old, 0) > 0 and p.stock > 0 then
    v_moi := round((p.stock * v_old + v_tien) / (p.stock + v_qty_ban), 4);
  else
    v_moi := v_cost_ban;
  end if;

  -- 2a. Lần nhập (giống trang Nhập hàng: 1 lần nhập, 1 dòng)
  v_ten := coalesce(public.ten_nguoi_dung(auth.uid()), (select email from auth.users where id = auth.uid()), 'Không rõ');
  insert into public.stock_imports (imported_on, supplier, note, created_by, created_by_name, item_count, total)
  values (v_ngay, v_ncc, coalesce(v_gc, 'Nhập thêm từ thẻ phụ tùng'), auth.uid(), v_ten, 1, v_tong)
  returning id into v_id;

  -- 2b. Cộng tồn qua sổ kho
  v_ton_moi := public.doi_ton(p.id, v_qty_ban, 'nhap_hang', null, v_id,
                              'Nhập thêm' || case when v_ncc is null then '' else ' · NCC: ' || v_ncc end);

  -- 2c. Món đang ẩn thì hiện lại (giống trang Nhập hàng)
  if p.is_hidden then
    perform set_config('app.an_pt', '1', true);
    update public.parts set is_hidden = false where id = p.id;
    perform set_config('app.an_pt', '', true);
  end if;

  -- 2d. Giá vốn hiện tại = bình quân gia quyền
  insert into public.part_costs (part_id, cost_price) values (p.id, v_moi)
  on conflict (part_id) do update set cost_price = excluded.cost_price;

  -- 2e. Dòng nhập (cost_price = giá nhập lần này theo đơn vị bán; gia_von_sau = giá vốn bình quân sau lần nhập)
  insert into public.stock_import_items (import_id, part_id, name, code, qty, cost_price, sale_price, is_new, co_gia_truoc, gia_nhap_truoc,
                                         don_vi, so_luong_goc, don_vi_goc, gia_nhap_goc, he_so, gia_von_sau)
  values (v_id, p.id, p.name, p.code, v_qty_ban, v_cost_ban, null, false, v_has, v_old,
          p.don_vi_ban, p_so_luong, v_goc_unit, p_gia_nhap, p.he_so, v_moi);

  -- 2f. Trả ngay -> phiếu chi "Nhập hàng trả ngay" gắn lần nhập (hàm tự kiểm tra quỹ, ngày, số dư; lỗi -> không lưu gì)
  if p_hinh_thuc <> 'chua_tra' then
    v_quy := case p_hinh_thuc when 'tien_mat' then 'Tiền mặt' else 'Tài khoản ngân hàng' end;
    v_ma_chi := public.tao_phieu_chi(v_quy, v_tong, 'Nhập hàng trả ngay', 'nha_cung_cap', v_ncc, null, v_id,
      'Nhập thêm ' || p.name || ': ' || public.so_gon(p_so_luong) || ' ' || v_goc_unit || ' × ' || public.so_gon(p_gia_nhap) || ' đ', v_ngay);
  end if;

  perform public.ghi_nhat_ky('nhap_them', 'Lần nhập hàng', to_char(v_ngay, 'DD/MM/YYYY'), p.name, null, 'stock_imports', v_id, null,
    jsonb_build_object('so_luong', p_so_luong, 'don_vi', v_goc_unit, 'gia_nhap', p_gia_nhap, 'tien', v_tong, 'ton_truoc', p.stock, 'ton_sau', v_ton_moi,
                       'gia_von_truoc', v_old, 'gia_von_sau', v_moi, 'hinh_thuc', p_hinh_thuc, 'phieu_chi', v_ma_chi, 'ncc', v_ncc),
    case when v_ngay <> public.ngay_hom_nay() then 'Ghi lùi ngày ' || to_char(v_ngay, 'DD/MM/YYYY') end);

  return jsonb_build_object('import_id', v_id, 'ton_truoc', p.stock, 'ton_sau', v_ton_moi, 'tien', v_tong,
                            'gia_von_truoc', v_old, 'gia_von_sau', v_moi, 'phieu_chi', v_ma_chi, 'don_vi_ban', p.don_vi_ban);
end $$;
revoke execute on function public.nhap_them(uuid, numeric, text, numeric, text, text, date, text) from public, anon;
grant execute on function public.nhap_them(uuid, numeric, text, numeric, text, text, date, text) to authenticated;

-- 3. Hủy lần nhập: so giá hiện tại với giá vốn SAU lần nhập (dòng cũ trống -> so với giá nhập như trước) ---------
create or replace function public.huy_lan_nhap(p_id uuid, p_ly_do text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  s record; r record; it record; v_ly text := btrim(coalesce(p_ly_do, '')); v_ten text;
  v_thieu text := ''; v_doi text := ''; v_khoiphuc int := 0; v_giu text := ''; v_cur numeric; v_prev numeric; v_known boolean;
begin
  if not public.la_chu() then raise exception 'Chỉ Chủ xưởng được hủy lần nhập'; end if;
  if v_ly = '' then raise exception 'Bắt buộc nhập lý do hủy'; end if;
  if char_length(v_ly) > 500 then raise exception 'Lý do quá dài (tối đa 500 ký tự)'; end if;
  select * into s from public.stock_imports where id = p_id for update;
  if not found then raise exception 'Không tìm thấy lần nhập'; end if;
  if s.da_huy then raise exception 'Lần nhập này đã hủy rồi'; end if;

  -- Khóa các phụ tùng theo thứ tự cố định rồi kiểm tra đủ tồn để trừ lại
  for r in select i.part_id, sum(i.qty) as qty
           from public.stock_import_items i where i.import_id = p_id and i.part_id is not null
           group by i.part_id order by i.part_id loop
    perform 1 from public.parts where id = r.part_id for update;
  end loop;
  for r in select distinct p.name from public.stock_import_items i join public.parts p on p.id = i.part_id
           where i.import_id = p_id and public.dv_da_doi_sau(i.part_id, null, p_id) order by p.name loop
    v_doi := v_doi || E'
• ' || r.name;
  end loop;
  if v_doi <> '' then
    raise exception 'Không hủy được vì các phụ tùng sau đã đổi đơn vị sau lần nhập này (số lượng khác đơn vị):%
Hãy dùng "Kiểm kê điều chỉnh" để chỉnh tồn thay vì hủy phiếu.', v_doi;
  end if;
  for r in select p.name, p.code, p.stock, x.qty
           from (select i.part_id, sum(i.qty) as qty from public.stock_import_items i
                 where i.import_id = p_id and i.part_id is not null group by i.part_id) x
           join public.parts p on p.id = x.part_id
           where p.stock < x.qty order by p.name loop
    v_thieu := v_thieu || format(E'\n• %s%s: cần trừ lại %s, tồn hiện tại %s → thiếu %s',
      r.name, case when r.code is null then '' else ' (' || r.code || ')' end, r.qty, r.stock, r.qty - r.stock);
  end loop;
  if v_thieu <> '' then
    raise exception 'Không hủy được vì hàng đã được dùng (ví dụ cho phiếu sửa), tồn không đủ để trừ lại:%
Hãy vào Phụ tùng → chi tiết → "Kiểm kê điều chỉnh" để chỉnh tồn cho đúng, rồi hủy lại.', v_thieu;
  end if;

  -- Trừ lại tồn (sổ kho: dòng đảo)
  for r in select i.part_id, sum(i.qty) as qty
           from public.stock_import_items i where i.import_id = p_id and i.part_id is not null
           group by i.part_id order by i.part_id loop
    perform public.doi_ton(r.part_id, -r.qty, 'huy_nhap_hang', null, p_id, 'Hủy lần nhập ngày ' || to_char(s.imported_on, 'DD/MM/YYYY') || ': ' || v_ly);
  end loop;

  -- Khôi phục giá nhập
  for it in select * from public.stock_import_items i
            where i.import_id = p_id and i.part_id is not null order by i.seq desc loop
    select cost_price into v_cur from public.part_costs where part_id = it.part_id;
    if not found or v_cur is distinct from coalesce(it.gia_von_sau, it.cost_price) then continue; end if;   -- giá đã bị đổi bởi nơi khác (gd37: so với giá vốn sau lần nhập)
    if exists (select 1 from public.stock_import_items i2 join public.stock_imports s2 on s2.id = i2.import_id
               where i2.part_id = it.part_id and i2.import_id <> p_id and not s2.da_huy
                 and (s2.created_at, s2.id) > (s.created_at, s.id)) then
      continue;                                                                       -- đã có lần nhập sau
    end if;
    -- giá trước: ưu tiên giá đã ghi lúc nhập; lần nhập cũ thì lấy giá của lần nhập trước đó
    v_known := false; v_prev := null;
    if it.co_gia_truoc is not null then
      v_known := true; v_prev := case when it.co_gia_truoc then it.gia_nhap_truoc else 0 end;
    else
      select i3.cost_price into v_prev from public.stock_import_items i3 join public.stock_imports s3 on s3.id = i3.import_id
        where i3.part_id = it.part_id and i3.import_id <> p_id and not s3.da_huy
          and (s3.created_at, s3.id) < (s.created_at, s.id)
        order by s3.created_at desc, i3.seq desc limit 1;
      if found then v_known := true;
      elsif it.is_new then v_known := true; v_prev := 0; end if;
    end if;
    if v_known then
      update public.part_costs set cost_price = coalesce(v_prev, 0) where part_id = it.part_id;
      v_khoiphuc := v_khoiphuc + 1;
    else
      v_giu := v_giu || case when v_giu = '' then '' else ', ' end || it.name;
    end if;
  end loop;

  v_ten := coalesce(public.ten_nguoi_dung(auth.uid()), (select email from auth.users where id = auth.uid()), 'Không rõ');
  update public.stock_imports set da_huy = true, huy_ly_do = v_ly, huy_boi = v_ten, huy_luc = now() where id = p_id;
  insert into public.stock_import_logs (import_id, action, noi_dung, created_by_name)
    values (p_id, 'huy', 'Hủy lần nhập. Lý do: ' || v_ly, v_ten);
  return jsonb_build_object('khoi_phuc_gia', v_khoiphuc, 'giu_gia', v_giu);
end $$;
revoke execute on function public.huy_lan_nhap(uuid, text) from public, anon;
grant execute on function public.huy_lan_nhap(uuid, text) to authenticated;

notify pgrst, 'reload schema';

-- 4. KIỂM TRA TỰ ĐỘNG (lệch -> báo lỗi, Supabase hủy toàn bộ file) ---------------------------------------------
do $$
declare v_lech text;
begin
  select string_agg(t.k || ' (trước ' || t.v || ', sau ' || coalesce(s.v::text, 'không có') || ')', '; ') into v_lech
  from pg_temp.gd37_truoc t
  left join (
    select 'quy:' || c.quy as k, public.quy_so_du_noi_bo(c.quy) as v from public.quy_cai_dat c
    union all select 'dong_so_quy', count(*)::numeric from public.so_quy
    union all select 'tong_so_quy', coalesce(sum(so_tien), 0) from public.so_quy
    union all select 'dem:' || d.loai, d.so::numeric from public.so_quy_dem d
    union all select 'dong_so_kho', count(*)::numeric from public.stock_ledger
    union all select 'tong_so_kho', coalesce(sum(so_luong), 0) from public.stock_ledger
    union all select 'tong_ton', coalesce(sum(stock), 0) from public.parts
    union all select 'so_phu_tung', count(*)::numeric from public.parts
    union all select 'tong_gia_von_hien_tai', coalesce(sum(cost_price), 0) from public.part_costs
    union all select 'lan_nhap', count(*)::numeric from public.stock_imports
    union all select 'tien_lan_nhap', coalesce(sum(total), 0) from public.stock_imports
    union all select 'lan_nhap_da_huy', count(*)::numeric from public.stock_imports where da_huy
    union all select 'dong_nhap', count(*)::numeric from public.stock_import_items
    union all select 'tien_dong_nhap', coalesce(sum(qty * cost_price), 0) from public.stock_import_items
    union all select 'gia_von_phieu', coalesce(sum(cost_price), 0) from public.repair_item_costs
    union all select 'dong_gia_von_phieu', count(*)::numeric from public.repair_item_costs
  ) s on s.k = t.k
  where s.v is distinct from t.v;
  if v_lech is not null then raise exception 'DỪNG: số liệu cũ bị thay đổi: %', v_lech; end if;

  if exists (select 1 from public.stock_import_items i where i.gia_von_sau is not null
             and not exists (select 1 from public.nhat_ky_hoat_dong n where n.hanh_dong = 'nhap_them' and n.ban_ghi_id = i.import_id)) then
    raise exception 'DỪNG: cột gia_von_sau của lần nhập cũ bị ghi số (không đúng)';
  end if;
  if to_regprocedure('public.nhap_them(uuid, numeric, text, numeric, text, text, date, text)') is null then
    raise exception 'DỪNG: chưa tạo được hàm nhap_them';
  end if;
end $$;

-- Kết quả xem sau khi Run (số liệu phải giống hệt trước khi chạy)
select t.k as muc, t.v as truoc_khi_chay from pg_temp.gd37_truoc t order by 1;
