-- GIAI ĐOẠN 38: Sửa ô tổng tháng của Sổ quỹ: CHUYỂN QUỸ và KIỂM QUỸ không bị tính nhầm vào "Tổng đã thu" / "Tổng đã chi"
-- Cách dùng: Supabase -> SQL Editor -> New query -> dán toàn bộ file này -> Run
-- Chạy lại nhiều lần vẫn an toàn. Cần đã chạy giai-doan-21, 30, 32.
--
-- ===== LỖI =====
--  View so_quy_phan_loai (giai-doan-30, 32) xếp loại dòng quỹ chỉ theo dấu tiền (+ là thu, − là chi), bỏ qua cột loai.
--  Vì vậy 1 lần "Rút tiền từ tài khoản về tiền mặt" 350.000 đ bị tính thành +350.000 đ "đã thu" ở Tiền mặt
--  và 350.000 đ "đã chi" ở Tài khoản, còn dòng "± Chuyển quỹ" luôn bằng 0. Kiểm quỹ cũng bị như vậy.
--
-- ===== CAM KẾT KHÔNG LÀM SAI DỮ LIỆU =====
--  * KHÔNG thêm / sửa / xóa dòng sổ quỹ nào. Không thêm bảng, không thêm cột. Số dư quỹ không đổi.
--  * Chỉ thay view so_quy_phan_loai (chỉ dùng cho ô tổng tháng và bảng 12 tháng ở Sổ quỹ):
--      dòng thường lấy đúng loại đã ghi (thu / chi / chuyen_quy / kiem_quy); dòng hủy (đảo) lấy loại của dòng gốc như cũ.
--    Thu / chi thật, phân loại thu chi, dòng tiền hoạt động / đầu tư giữ nguyên cách tính.
--    Không ảnh hưởng doanh thu, lợi nhuận, chia tiền, Vốn, công nợ (các phần đó không dùng view này).
--  * Cuối file có KIỂM TRA TỰ ĐỘNG: số dòng, tổng tiền sổ quỹ, số dư từng quỹ y hệt trước khi chạy; và với mọi tháng,
--    đầu kỳ + thu − chi ± chuyển quỹ ± kiểm quỹ phải bằng cuối kỳ. Lệch -> báo lỗi, Supabase hủy toàn bộ file.

-- 0. Chốt chặn + chụp số liệu TRƯỚC khi chạy ---------------------------------------------------------------
do $$
begin
  if to_regclass('public.so_quy') is null or to_regclass('public.so_quy_phan_loai') is null
     or to_regprocedure('public.so_quy_tong_thang(int, int)') is null then
    raise exception 'Chưa chạy đủ giai-doan-21, 30, 32. Hãy chạy các file đó trước.';
  end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'so_quy_phan_loai' and column_name = 'dong_tien') is false then
    raise exception 'Chưa chạy giai-doan-32. Dừng, không sửa gì.';
  end if;
end $$;

drop table if exists pg_temp.gd38_truoc;
create temp table gd38_truoc as
select 'quy:' || c.quy as k, public.quy_so_du_noi_bo(c.quy) as v from public.quy_cai_dat c
union all select 'dong_so_quy', count(*)::numeric from public.so_quy
union all select 'tong_so_quy', coalesce(sum(so_tien), 0) from public.so_quy
union all select 'dong_view', count(*)::numeric from public.so_quy_phan_loai
union all select 'tong_view', coalesce(sum(so_tien), 0) from public.so_quy_phan_loai;

-- 1. View phân loại: cột và thứ tự cột giữ nguyên, chỉ sửa cách lấy loai_goc --------------------------------
create or replace view public.so_quy_phan_loai with (security_invoker = true) as
select s.id, s.ngay, s.quy, s.so_tien,
       x.loai_goc,
       case x.loai_goc
         when 'thu' then
           case when coalesce(o.payment_id, s.payment_id) is null then coalesce(lt.ten, 'thu_khac')
                when position(' - Thu nợ' in coalesce(o.ghi_chu, s.ghi_chu, '')) > 0 then 'thu_no'
                else 'thu_phieu' end
         when 'chi' then coalesce(lc.ten, 'Chi khác')
         else x.loai_goc
       end as nhom,
       case x.loai_goc when 'thu' then coalesce(lt.dong_tien, 'hoat_dong') when 'chi' then coalesce(lc.dong_tien, 'hoat_dong') else 'hoat_dong' end as dong_tien
from public.so_quy s
left join public.so_quy o on o.id = s.dao_cua
cross join lateral (select case when s.loai = 'dao' then coalesce(o.loai, case when s.so_tien < 0 then 'chi' else 'thu' end)
                                else s.loai end as loai_goc,
                           coalesce(o.danh_muc, s.danh_muc) as dm,
                           coalesce(o.payment_id, s.payment_id) as pid) x
left join public.loai_phieu_thu lt on x.loai_goc = 'thu' and x.pid is null and lt.ten = x.dm
left join public.loai_phieu_chi lc on x.loai_goc = 'chi' and lc.ten = x.dm;
revoke all on public.so_quy_phan_loai from public, anon, authenticated;

notify pgrst, 'reload schema';

-- 2. KIỂM TRA TỰ ĐỘNG (lệch -> báo lỗi, Supabase hủy toàn bộ file) ---------------------------------------------
do $$
declare v_lech text; q record; m date; v_dau numeric; v_thu numeric; v_chi numeric; v_ck numeric; v_kq numeric; v_cuoi numeric; v_sai text := '';
begin
  select string_agg(t.k || ' (trước ' || t.v || ', sau ' || coalesce(s.v::text, 'không có') || ')', '; ') into v_lech
  from pg_temp.gd38_truoc t
  left join (
    select 'quy:' || c.quy as k, public.quy_so_du_noi_bo(c.quy) as v from public.quy_cai_dat c
    union all select 'dong_so_quy', count(*)::numeric from public.so_quy
    union all select 'tong_so_quy', coalesce(sum(so_tien), 0) from public.so_quy
    union all select 'dong_view', count(*)::numeric from public.so_quy_phan_loai
    union all select 'tong_view', coalesce(sum(so_tien), 0) from public.so_quy_phan_loai
  ) s on s.k = t.k
  where s.v is distinct from t.v;
  if v_lech is not null then raise exception 'DỪNG: số liệu cũ bị thay đổi: %', v_lech; end if;

  -- Mỗi dòng quỹ phải thuộc đúng 1 nhóm thu / chi / chuyen_quy / kiem_quy
  if exists (select 1 from public.so_quy_phan_loai where loai_goc not in ('thu', 'chi', 'chuyen_quy', 'kiem_quy') or loai_goc is null) then
    raise exception 'DỪNG: có dòng sổ quỹ không xếp được loại';
  end if;

  -- Mọi tháng: đầu kỳ + thu − chi + chuyển quỹ + kiểm quỹ = cuối kỳ
  for q in select * from public.quy_cai_dat loop
    m := date_trunc('month', q.ngay_bat_dau)::date;
    while m <= public.ngay_hom_nay() + 400 loop
      v_dau := q.so_du_dau + coalesce((select sum(s.so_tien) from public.so_quy s where s.quy = q.quy and s.ngay >= q.ngay_bat_dau and s.ngay < m), 0);
      select coalesce(sum(so_tien) filter (where loai_goc = 'thu'), 0), coalesce(-sum(so_tien) filter (where loai_goc = 'chi'), 0),
             coalesce(sum(so_tien) filter (where loai_goc = 'chuyen_quy'), 0), coalesce(sum(so_tien) filter (where loai_goc = 'kiem_quy'), 0)
        into v_thu, v_chi, v_ck, v_kq
        from public.so_quy_phan_loai p where p.quy = q.quy and p.ngay >= greatest(m, q.ngay_bat_dau) and p.ngay < (m + interval '1 month')::date;
      v_cuoi := q.so_du_dau + coalesce((select sum(s.so_tien) from public.so_quy s where s.quy = q.quy and s.ngay >= q.ngay_bat_dau and s.ngay < (m + interval '1 month')::date), 0);
      if v_dau + v_thu - v_chi + v_ck + v_kq <> v_cuoi then v_sai := v_sai || ' ' || q.quy || ' ' || to_char(m, 'MM/YYYY'); end if;
      m := (m + interval '1 month')::date;
    end loop;
  end loop;
  if v_sai <> '' then raise exception 'DỪNG: tổng tháng không khớp số dư ở:%', v_sai; end if;
end $$;

-- Kết quả xem sau khi Run: số tiền chuyển quỹ / kiểm quỹ từng tháng (trước đây bị tính nhầm vào thu / chi)
select to_char(date_trunc('month', p.ngay), 'MM/YYYY') as thang, p.quy, p.loai_goc, sum(p.so_tien) as so_tien
from public.so_quy_phan_loai p
where p.loai_goc in ('chuyen_quy', 'kiem_quy')
group by 1, 2, 3, date_trunc('month', p.ngay)
order by date_trunc('month', p.ngay), 2, 3;
