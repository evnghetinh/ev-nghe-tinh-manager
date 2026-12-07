"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { EmptyState, Icon, LoadingBlock, PageTitle, Toast } from "@/components/ui";
import { supabase } from "@/lib/supabase";
import { money, money2, digits, decimalInput, toNum, qtyText, tonText, type DonVi } from "@/lib/format";
import { useRole } from "@/lib/role";
import { squash } from "@/lib/tim";

type Lech = { part_id: string; ten: string; ma: string | null; ton_hien_tai: number; tong_so: number; lech: number };

function Reconcile() {
  const [rows, setRows] = useState<Lech[] | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true); setErr("");
    const r = await supabase.rpc("doi_chieu_ton");
    setBusy(false);
    if (r.error) return setErr(r.error.message);
    setRows(r.data as Lech[]);
  }
  return (
    <div className="card space-y-2">
      <div className="flex items-center justify-between gap-2">
        <b className="text-navy-900">Đối chiếu tồn kho</b>
        <button onClick={run} disabled={busy} className="btn-secondary text-sm disabled:opacity-50">{busy ? "Đang đối chiếu..." : "Đối chiếu ngay"}</button>
      </div>
      <Toast text={err} onClose={() => setErr("")} />
      {rows && (rows.length === 0 ? <p className="text-sm text-green-700">Khớp: tồn của mọi phụ tùng bằng tổng sổ kho (tính theo đơn vị bán).</p> : (
        <ul className="space-y-1">
          <li className="text-sm text-red-700">Có {rows.length} món lệch:</li>
          {rows.map((x) => (
            <li key={x.part_id} className="text-sm border border-slate-200 rounded-xl p-2">
              <Link href={`/phu-tung/${x.part_id}`} className="text-blue-700 font-medium">{x.ten}{x.ma ? ` · ${x.ma}` : ""}</Link>
              <div className="text-slate-600">Tồn hiện tại {qtyText(x.ton_hien_tai)} · Tổng sổ kho {qtyText(x.tong_so)} · Lệch {x.lech > 0 ? "+" : ""}{qtyText(x.lech)}</div>
            </li>
          ))}
        </ul>
      ))}
    </div>
  );
}

type Part = { id: string; name: string; code: string | null; cost_price?: number; sale_price: number; stock: number; is_hidden?: boolean; gia_tri_von?: number; gia_tri_ban?: number; co_gia_nhap?: boolean } & DonVi;
type GiaTri = { part_id: string; gia_von: number; co_gia_nhap: boolean; gia_tri_von: number; gia_tri_ban: number };
type Tong = { tong_von: number; tong_ban: number; so_con_hang: number; so_het_hang: number; so_thieu_gia: number };
type LechTien = { part_id: string; ten: string; ma: string | null; loai: string; ton: number; tong_so: number; tien_lech: number };

function TongTon({ rows, loc }: { rows: Part[]; loc: boolean }) {
  const [db, setDb] = useState<Tong | null>(null);
  const [lech, setLech] = useState<LechTien[] | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    (async () => {
      const r = await supabase.rpc("tong_gia_tri_ton");
      if (r.error) return setErr(r.error.message + " (đã chạy giai-doan-24.sql chưa?)");
      const x = (r.data as Tong[])[0];
      setDb({ tong_von: Number(x.tong_von), tong_ban: Number(x.tong_ban), so_con_hang: Number(x.so_con_hang), so_het_hang: Number(x.so_het_hang), so_thieu_gia: Number(x.so_thieu_gia) });
    })();
  }, []);
  const von = rows.reduce((t, p) => t + (p.gia_tri_von ?? 0), 0);
  const ban = rows.reduce((t, p) => t + (p.gia_tri_ban ?? 0), 0);
  const con = rows.filter((p) => p.stock > 0).length;
  const het = rows.filter((p) => p.stock <= 0).length;
  const thieu = rows.filter((p) => p.stock !== 0 && !p.co_gia_nhap).length;
  const an = rows.filter((p) => p.is_hidden && p.stock !== 0).length;
  const khop = !loc && db ? Math.round(db.tong_von) === Math.round(von) && Math.round(db.tong_ban) === Math.round(ban) : null;
  async function run() {
    setBusy(true); setErr("");
    const r = await supabase.rpc("doi_chieu_gia_tri_ton");
    setBusy(false);
    if (r.error) return setErr(r.error.message);
    setLech((r.data as LechTien[]).map((x) => ({ ...x, ton: Number(x.ton), tong_so: Number(x.tong_so), tien_lech: Number(x.tien_lech) })));
  }
  return (
    <div className="card space-y-2">
      <b className="text-navy-900">Giá trị tồn kho{loc ? " (theo bộ lọc)" : ""}</b>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div><div className="text-sm text-slate-500">Theo giá nhập</div><div className="text-2xl font-bold text-navy-900">{money(von)}</div></div>
        <div><div className="text-sm text-slate-500">Theo giá bán dự kiến</div><div className="text-2xl font-bold text-navy-900">{money(ban)}</div></div>
      </div>
      <div className="text-sm text-slate-600">{con} loại còn hàng · {het} loại hết hàng{an > 0 ? ` · gồm ${an} món đã ẩn còn tồn` : ""}</div>
      {thieu > 0 && <p className="text-sm text-amber-700">Có {thieu} món còn tồn nhưng chưa có giá nhập (tính 0) nên tổng chưa đầy đủ.</p>}
      {khop === true && <p className="text-sm text-green-700">Khớp với thẻ “Tiền hàng trong kho” ở Tổng quan.</p>}
      {khop === false && db && <p className="text-sm text-red-700">Lệch với Tổng quan: Tổng quan {money(db.tong_von)}, trang này {money(von)}. Bấm “Liệt kê chỗ lệch”.</p>}
      <button onClick={run} disabled={busy} className="btn-secondary text-sm disabled:opacity-50">{busy ? "Đang kiểm tra..." : "Liệt kê chỗ lệch"}</button>
      <Toast text={err} onClose={() => setErr("")} />
      {lech && (lech.length === 0 ? <p className="text-sm text-green-700">Không có chỗ lệch: không món nào tồn âm, lệch sổ kho hay thiếu giá nhập.</p> : (
        <ul className="space-y-1">
          <li className="text-sm text-red-700">Có {lech.length} món cần xem:</li>
          {lech.map((x) => (
            <li key={x.part_id + x.loai} className="text-sm border border-slate-200 rounded-xl p-2">
              <Link href={`/phu-tung/${x.part_id}`} className="text-blue-700 font-medium">{x.ten}{x.ma ? ` · ${x.ma}` : ""}</Link>
              <div className="text-slate-600">{x.loai}</div>
              <div className={x.ton < 0 ? "text-red-700" : "text-slate-600"}>Tồn {qtyText(x.ton)} · Tổng sổ kho {qtyText(x.tong_so)}{x.tien_lech !== 0 ? ` · Tiền lệch ${money(x.tien_lech)}` : ""}</div>
            </li>
          ))}
        </ul>
      ))}
    </div>
  );
}
const empty = { name: "", code: "", cost_price: "", sale_price: "", stock: "", don_vi_nhap: "cái", don_vi_ban: "cái", he_so: "1" };

// ---- Tự nhận dòng xe và nhóm hàng từ tên phụ tùng (không cần nhập thêm) ----
const boDau = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase();
function dongXe(p: { name: string; code: string | null }): string[] {
  const t = boDau(`${p.name} ${p.code ?? ""}`);
  const out = new Set<string>();
  for (const m of t.matchAll(/vf\s*(e)?\s*(\d{1,2})(?!\d)/g)) out.add(`VF${m[1] ? "e" : ""}${m[2]}`);
  if (/limo/.test(t)) out.add("Limo Green");
  if (/minio/.test(t)) out.add("Minio");
  if (/herio/.test(t)) out.add("Herio");
  if (/nerio/.test(t)) out.add("Nerio");
  return [...out];
}
const NHOM: { ten: string; tu: string[] }[] = [
  { ten: "Má phanh", tu: ["ma phanh", "bo phanh", "dia phanh", "phanh"] },
  { ten: "Thước lái", tu: ["thuoc lai"] },
  { ten: "Rotuyn", tu: ["rotuyn", "ro tuyn"] },
  { ten: "Càng A", tu: ["cang a"] },
  { ten: "Cao su", tu: ["cao su", "gam em", "bac lot", "chup bui"] },
  { ten: "Vòng bi", tu: ["vong bi", "bac dan"] },
  { ten: "Giảm xóc", tu: ["giam xoc", "giam chan", "phuoc"] },
  { ten: "Điều hòa", tu: ["dieu hoa", "dan nong", "dan lanh", "may nen", "gas "] },
  { ten: "Đầu láp", tu: ["dau lap", "truc lap"] },
  { ten: "Pin, điện", tu: ["pin", "bms", "bien tan", "sac", "cell", "day dien", "cau chi", "ac quy", "relay", "role "] },
  { ten: "Lọc, dầu", tu: ["loc ", "dau ", "nuoc lam mat", "nuoc rua"] },
  { ten: "Đèn, gương", tu: ["den ", "bong den", "guong"] },
  { ten: "Lốp, mâm", tu: ["lop ", "mam ", "van lop"] },
  { ten: "Gạt mưa", tu: ["gat mua", "choi gat"] },
];
function nhomHang(name: string): string {
  const t = " " + boDau(name).replace(/[^a-z0-9]+/g, " ") + " ";
  for (const n of NHOM) if (n.tu.some((w) => t.includes(" " + w))) return n.ten;
  return "Khác";
}
const SAP_HET = 2; // tồn từ trên 0 đến 2 (đơn vị bán) coi là sắp hết
type LocTon = "all" | "con" | "sap" | "het" | "am";
const tinhTrang = (p: Part): LocTon => (p.stock < 0 ? "am" : p.stock === 0 ? "het" : p.stock <= SAP_HET ? "sap" : "con");
const MAU_TON: Record<LocTon, string> = {
  all: "", con: "bg-emerald-100 text-emerald-800", sap: "bg-amber-100 text-amber-800", het: "bg-red-100 text-red-700", am: "bg-red-600 text-white",
};
const TEN_TON: Record<LocTon, string> = { all: "Tất cả", con: "Còn hàng", sap: `Sắp hết (≤${SAP_HET})`, het: "Hết hàng", am: "Tồn âm" };

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick}
      className={`bare shrink-0 min-h-11 px-4 rounded-full border text-[15px] font-semibold whitespace-nowrap ${on ? "bg-brand-600 border-brand-600 text-white" : "bg-white border-slate-300 text-navy-800"}`}>
      {children}
    </button>
  );
}

/** Hàng vào kho KHÔNG qua trang Nhập hàng: tồn đầu khi thêm phụ tùng + kiểm kê tăng (sổ kho).
 *  Sổ kho không lưu giá nên tính theo giá nhập HIỆN TẠI của món (part_costs). Chỉ đọc. */
type ThemTay = { id: string; created_at: string; part_id: string | null; ten: string; ma: string | null; loai: string; sl: number; dv: string; nguoi: string | null; ghi_chu: string | null; gia: number; tien: number };
async function taiThemTay(tu: string, den: string): Promise<ThemTay[]> {
  const l = await supabase.from("stock_ledger").select("id, created_at, part_id, part_name, part_code, loai, so_luong, don_vi, created_by_name, ghi_chu")
    .in("loai", ["ton_dau", "kiem_ke"]).gt("so_luong", 0)
    .gte("created_at", `${tu}T00:00:00+07:00`).lte("created_at", `${den}T23:59:59.999+07:00`).order("created_at", { ascending: false }).limit(1000);
  if (l.error) throw new Error(l.error.message);
  const c = await supabase.from("part_costs").select("part_id, cost_price");
  if (c.error) throw new Error(c.error.message);
  const gm = new Map((c.data ?? []).map((x) => [x.part_id as string, Number(x.cost_price)]));
  // Bỏ dòng "tồn đầu kỳ" hệ thống tự tạo lúc bắt đầu dùng sổ kho (hàng có sẵn từ trước, không phải nhập mới)
  return (l.data as { id: string; created_at: string; part_id: string | null; part_name: string; part_code: string | null; loai: string; so_luong: number; don_vi: string; created_by_name: string | null; ghi_chu: string | null }[])
    .filter((x) => !(x.loai === "ton_dau" && (x.ghi_chu ?? "").startsWith("Tồn đầu kỳ (lúc bắt đầu dùng sổ kho)")))
    .map((x) => {
    const gia = x.part_id ? gm.get(x.part_id) ?? 0 : 0;
    return { id: x.id, created_at: x.created_at, part_id: x.part_id, ten: x.part_name, ma: x.part_code, loai: x.loai, sl: Number(x.so_luong), dv: x.don_vi, nguoi: x.created_by_name, ghi_chu: x.ghi_chu, gia, tien: Math.round(Number(x.so_luong) * gia) };
  });
}

const ngayVN = (d: string) => d.split("-").reverse().join("/");
const gioVN = (s: string) => new Date(s).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });

/** Khung chi tiết: máy tính hiện ngay dưới 3 ô; điện thoại (<640px) là bảng trượt từ dưới lên */
function KhungChiTiet({ tieuDe, onClose, children }: { tieuDe: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 bg-navy-900/50 sm:static sm:z-auto sm:bg-transparent" onClick={onClose}>
      <div className="absolute bottom-0 inset-x-0 max-h-[85vh] overflow-y-auto overscroll-contain rounded-t-3xl bg-white p-4 pb-8 space-y-3 sm:static sm:max-h-none sm:overflow-visible sm:rounded-2xl sm:shadow-[var(--shadow-card)] sm:pb-4"
        onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-between items-center gap-2 sticky -top-4 sm:static bg-white py-1 z-[1]">
          <b className="text-navy-900">{tieuDe}</b>
          <button type="button" onClick={onClose} className="btn-secondary text-sm shrink-0">Đóng</button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** Chi tiết tiền hàng trong kho hiện tại: cùng công thức gia_tri_ton (tồn × giá nhập hiện tại, làm tròn từng món) */
function ChiTietKho({ tongO, onClose }: { tongO: number | null; onClose: () => void }) {
  type R = { id: string; name: string; code: string | null; stock: number; dv: string; gia: number; ban: number; gt: number; co: boolean; an: boolean };
  const [rows, setRows] = useState<R[] | null>(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  useEffect(() => {
    (async () => {
      const p = await supabase.from("parts").select("id, name, code, stock, sale_price, don_vi_ban, is_hidden");
      const g = await supabase.rpc("gia_tri_ton");
      if (p.error || g.error) return setErr((p.error ?? g.error)!.message);
      const gm = new Map((g.data as GiaTri[]).map((x) => [x.part_id, x]));
      setRows((p.data as { id: string; name: string; code: string | null; stock: number; sale_price: number; don_vi_ban: string; is_hidden: boolean }[])
        .filter((x) => Number(x.stock) !== 0)
        .map((x) => { const v = gm.get(x.id); return { id: x.id, name: x.name, code: x.code, stock: Number(x.stock), dv: x.don_vi_ban, gia: Number(v?.gia_von ?? 0), ban: Number(x.sale_price), gt: Number(v?.gia_tri_von ?? 0), co: !!v?.co_gia_nhap, an: x.is_hidden }; })
        .sort((a, b) => b.gt - a.gt));
    })();
  }, []);
  const tong = (rows ?? []).reduce((s, x) => s + x.gt, 0);
  const tk = q.split(/\s+/).map(squash).filter(Boolean);
  const shown = (rows ?? []).filter((x) => tk.every((k) => squash(`${x.name} ${x.code ?? ""}`).includes(k)));
  return (
    <KhungChiTiet tieuDe="Tiền hàng trong kho gồm những gì (hiện tại)" onClose={onClose}>
      <Toast text={err} onClose={() => setErr("")} />
      {!rows ? <LoadingBlock rows={2} /> : <>
        <input type="search" placeholder="Tìm món (không cần dấu)..." aria-label="Tìm món trong kho" className="w-full border px-3 py-2 min-h-11" value={q} onChange={(e) => setQ(e.target.value)} />
        <p className="text-sm text-slate-600">{rows.length} món có tồn · tổng <b className="text-navy-900">{money(tong)}</b> (tồn × giá nhập hiện tại, món nhiều tiền nhất ở trên)</p>
        {tongO !== null && Math.round(tong) !== Math.round(tongO) && <p className="text-sm text-red-700 font-semibold">Lệch với ô tổng: ô {money(tongO)}, bảng {money(tong)} (lệch {money(tong - tongO)}).</p>}
        <ul className="divide-y divide-slate-100">
          {shown.map((x) => (
            <li key={x.id} className="py-2 flex justify-between gap-3 text-sm">
              <div className="min-w-0">
                <Link href={`/phu-tung/${x.id}`} className="font-medium text-brand-700 break-words">{x.name}</Link>
                {x.code && <span className="text-slate-500"> · {x.code}</span>}{x.an && <span className="text-amber-700"> (đã ẩn)</span>}
                <div className="text-slate-500">
                  <span className={x.stock < 0 ? "text-red-700 font-semibold" : ""}>Tồn {qtyText(x.stock)} {x.dv}{x.stock < 0 ? " (tồn âm)" : ""}</span>
                  {" × "}{x.co ? `giá nhập ${money2(x.gia)}` : <span className="text-red-700 font-semibold">chưa có giá nhập</span>}
                  {` · giá bán ${money(x.ban)}`}
                </div>
              </div>
              <b className={`shrink-0 tabular-nums ${x.gt < 0 ? "text-red-700" : "text-navy-900"}`}>{money(x.gt)}</b>
            </li>
          ))}
          {shown.length === 0 && <li className="py-2 text-sm text-slate-500">Không có món nào khớp.</li>}
        </ul>
        <div className="flex justify-between font-bold border-t border-slate-200 pt-2"><span>Tổng tiền hàng trong kho</span><span className="tabular-nums">{money(tong)}</span></div>
      </>}
    </KhungChiTiet>
  );
}

/** Chi tiết các lần nhập trong kỳ (theo ngày nhập). Lần đã hủy hiện mờ, không cộng tổng. */
function ChiTietNhap({ tu, den, ky, tongO, tayO, onClose }: { tu: string; den: string; ky: string; tongO: number | null; tayO: number | null; onClose: () => void }) {
  type Lan = { id: string; imported_on: string; created_at: string; supplier: string | null; created_by_name: string | null; note: string | null; total: number; da_huy: boolean; huy_ly_do: string | null;
    stock_import_items: { name: string; code: string | null; qty: number; cost_price: number }[] };
  const [rows, setRows] = useState<Lan[] | null>(null);
  const [err, setErr] = useState("");
  const [mo, setMo] = useState<string | null>(null);
  const [tay, setTay] = useState<ThemTay[] | null>(null);
  useEffect(() => { taiThemTay(tu, den).then(setTay, (e: Error) => setErr(e.message)); }, [tu, den]);
  useEffect(() => {
    supabase.from("stock_imports").select("id, imported_on, created_at, supplier, created_by_name, note, total, da_huy, huy_ly_do, stock_import_items(name, code, qty, cost_price)")
      .gte("imported_on", tu).lte("imported_on", den).order("imported_on", { ascending: false }).order("created_at", { ascending: false }).limit(500)
      .then((r) => { if (r.error) setErr(r.error.message); else setRows(r.data as unknown as Lan[]); });
  }, [tu, den]);
  const tong = (rows ?? []).filter((n) => !n.da_huy).reduce((s, n) => s + Number(n.total), 0);
  const tongTay = (tay ?? []).reduce((s, x) => s + x.tien, 0);
  return (
    <KhungChiTiet tieuDe={`Hàng nhập vào kho ${ky}`} onClose={onClose}>
      <Toast text={err} onClose={() => setErr("")} />
      <b className="text-navy-900 block">1. Qua trang Nhập hàng</b>
      {!rows ? <LoadingBlock rows={2} /> : rows.length === 0 ? <p className="text-sm text-slate-500">Không có lần nhập nào trong kỳ này.</p> : <>
        <p className="text-xs text-slate-500">Bấm vào một lần nhập để xem các món. <Link href="/nhap-hang" className="text-brand-700 underline">Mở trang Nhập hàng</Link></p>
        <ul className="space-y-2">
          {rows.map((n) => (
            <li key={n.id} className={`border border-slate-200 rounded-xl text-sm ${n.da_huy ? "opacity-50" : ""}`}>
              <button type="button" onClick={() => setMo(mo === n.id ? null : n.id)} className="bare w-full text-left p-3 flex justify-between gap-2 min-h-11">
                <div className="min-w-0">
                  <div className="font-semibold text-navy-900 break-words">{n.supplier || "Không ghi nhà cung cấp"}{n.da_huy && <span className="ml-2 text-red-700">(đã hủy{n.huy_ly_do ? `: ${n.huy_ly_do}` : ""})</span>}</div>
                  <div className="text-slate-500">Ngày nhập {ngayVN(n.imported_on)} · ghi lúc {gioVN(n.created_at)}{n.created_by_name ? ` · người nhập: ${n.created_by_name}` : ""}</div>
                  {n.note && <div className="text-slate-500 break-words">Ghi chú: {n.note}</div>}
                </div>
                <div className="text-right shrink-0">
                  <b className={`tabular-nums ${n.da_huy ? "line-through" : "text-navy-900"}`}>{money(Number(n.total))}</b>
                  <div className="text-xs text-brand-700">{mo === n.id ? "▲ Ẩn món" : `▼ ${n.stock_import_items.length} món`}</div>
                </div>
              </button>
              {mo === n.id && (
                <ul className="px-3 pb-3 space-y-1">
                  {n.stock_import_items.map((it, i) => (
                    <li key={i} className="flex justify-between gap-2 border-t border-slate-100 pt-1">
                      <div className="min-w-0">
                        <div className="break-words text-navy-900">{it.name}{it.code ? <span className="text-slate-500"> · {it.code}</span> : null}</div>
                        <div className="text-slate-500">SL {qtyText(Number(it.qty))} × {money(Number(it.cost_price))}</div>
                      </div>
                      <span className="shrink-0 tabular-nums">{money(Number(it.qty) * Number(it.cost_price))}</span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
        <div className="flex justify-between font-bold border-t border-slate-200 pt-2"><span>Cộng qua Nhập hàng (không tính lần hủy)</span><span className="tabular-nums">{money(tong)}</span></div>
        {tongO !== null && Math.round(tong) !== Math.round(tongO) && <p className="text-sm text-red-700 font-semibold">Lệch với ô tổng: ô {money(tongO)}, bảng {money(tong)}.</p>}
      </>}
      <b className="text-navy-900 block pt-2">2. Thêm phụ tùng (tồn đầu) và kiểm kê tăng</b>
      <p className="text-xs text-slate-500">Sổ kho không lưu giá lúc thêm, nên tính theo giá nhập hiện tại của món.</p>
      {!tay ? <LoadingBlock rows={1} /> : tay.length === 0 ? <p className="text-sm text-slate-500">Không có lần thêm tay nào trong kỳ này.</p> : <>
        <ul className="divide-y divide-slate-100">
          {tay.map((x) => (
            <li key={x.id} className="py-2 flex justify-between gap-3 text-sm">
              <div className="min-w-0">
                {x.part_id ? <Link href={`/phu-tung/${x.part_id}`} className="font-medium text-brand-700 break-words">{x.ten}</Link> : <span className="font-medium break-words">{x.ten}</span>}
                {x.ma && <span className="text-slate-500"> · {x.ma}</span>}
                <div className="text-slate-500">{x.loai === "ton_dau" ? "Tồn đầu khi thêm phụ tùng" : "Kiểm kê tăng"} · {gioVN(x.created_at)}{x.nguoi ? ` · ${x.nguoi}` : ""}</div>
                <div className="text-slate-500">SL {qtyText(x.sl)} {x.dv} × {x.gia > 0 ? money2(x.gia) : <span className="text-red-700 font-semibold">chưa có giá nhập</span>}{x.ghi_chu ? ` · ${x.ghi_chu}` : ""}</div>
              </div>
              <b className="shrink-0 tabular-nums text-navy-900">{money(x.tien)}</b>
            </li>
          ))}
        </ul>
        <div className="flex justify-between font-bold border-t border-slate-200 pt-2"><span>Cộng thêm tay</span><span className="tabular-nums">{money(tongTay)}</span></div>
        {tayO !== null && Math.round(tongTay) !== Math.round(tayO) && <p className="text-sm text-red-700 font-semibold">Lệch với ô tổng: ô {money(tayO)}, bảng {money(tongTay)}.</p>}
      </>}
      {rows && tay && <div className="flex justify-between font-bold text-lg border-t-2 border-slate-300 pt-2"><span>Tổng hàng nhập vào kho</span><span className="tabular-nums">{money(tong + tongTay)}</span></div>}
    </KhungChiTiet>
  );
}

/** Chi tiết phụ tùng bán ra: cùng điều kiện bao_cao_tach (phiếu đã hoàn thành, không hủy, theo ngày hoàn thành paid_at) */
function ChiTietBan({ tu, den, ky, o, onClose }: { tu: string; den: string; ky: string; o: { dt: number; von: number; ln: number } | null; onClose: () => void }) {
  type Item = { name: string; kind: string; qty: number; unit_price: number; don_vi: string | null; repair_item_costs: { cost_price: number } | { cost_price: number }[] | null };
  type Phieu = { id: string; code: number; paid_at: string; vehicles: { plate: string } | null; repair_items: Item[] };
  type Dong = { key: string; oid: string; code: number; ngay: string; bien: string; ten: string; sl: number; dv: string; gia: number; tien: number; von: number };
  const [rows, setRows] = useState<Dong[] | null>(null);
  const [err, setErr] = useState("");
  const [gom, setGom] = useState(false);
  useEffect(() => {
    supabase.from("repair_orders").select("id, code, paid_at, vehicles(plate), repair_items(name, kind, qty, unit_price, don_vi, repair_item_costs(cost_price))")
      .eq("stock_deducted", true).eq("da_huy", false).gte("paid_at", tu).lte("paid_at", den).order("paid_at", { ascending: false }).limit(1000)
      .then((r) => {
        if (r.error) return setErr(r.error.message);
        const gv = (x: Item) => { const c = x.repair_item_costs; return Number((Array.isArray(c) ? c[0]?.cost_price : c?.cost_price) ?? 0); };
        setRows((r.data as unknown as Phieu[]).flatMap((p) => p.repair_items.filter((i) => i.kind === "part").map((i, n) => ({
          key: p.id + n, oid: p.id, code: p.code, ngay: p.paid_at, bien: p.vehicles?.plate ?? "", ten: i.name, sl: Number(i.qty), dv: i.don_vi ?? "",
          gia: Number(i.unit_price), tien: Number(i.qty) * Number(i.unit_price), von: Number(i.qty) * gv(i) }))));
      });
  }, [tu, den]);
  const tongTien = (rows ?? []).reduce((s, x) => s + x.tien, 0);
  const tongVon = (rows ?? []).reduce((s, x) => s + x.von, 0);
  // Giảm giá (dòng + cả phiếu phân bổ cho phụ tùng, và phần VAT nếu giá đã gồm VAT) = tổng dòng − doanh thu phụ tùng trên ô
  const giam = o ? tongTien - o.dt : 0;
  const nhom = Object.values((rows ?? []).reduce<Record<string, { ten: string; sl: number; dv: string; tien: number; von: number }>>((m, x) => {
    const k = squash(x.ten); const g = m[k] ?? (m[k] = { ten: x.ten, sl: 0, dv: x.dv, tien: 0, von: 0 });
    g.sl += x.sl; g.tien += x.tien; g.von += x.von; return m;
  }, {})).sort((a, b) => b.tien - a.tien);
  return (
    <KhungChiTiet tieuDe={`Phụ tùng bán ra ${ky}`} onClose={onClose}>
      <Toast text={err} onClose={() => setErr("")} />
      <div className="flex gap-2">
        <button type="button" onClick={() => setGom(false)} className={`text-sm ${gom ? "btn-secondary" : "btn-primary"}`}>Từng dòng</button>
        <button type="button" onClick={() => setGom(true)} className={`text-sm ${gom ? "btn-primary" : "btn-secondary"}`}>Gom theo món</button>
      </div>
      <p className="text-xs text-slate-500">Theo ngày hoàn thành phiếu. Tiền từng dòng = SL × giá bán, chưa trừ giảm giá.</p>
      {!rows ? <LoadingBlock rows={2} /> : rows.length === 0 ? <p className="text-sm text-slate-500">Không có phụ tùng nào bán ra trong kỳ này.</p> : <>
        <ul className="divide-y divide-slate-100">
          {!gom && rows.map((x) => (
            <li key={x.key} className="py-2 flex justify-between gap-3 text-sm">
              <div className="min-w-0">
                <div className="text-slate-500">{ngayVN(x.ngay)} · <Link href={`/tiep-nhan/${x.oid}`} className="text-brand-700 underline">PT{String(x.code).padStart(4, "0")}</Link>{x.bien ? ` · ${x.bien}` : ""}</div>
                <div className="break-words text-navy-900 font-medium">{x.ten}</div>
                <div className="text-slate-500">{qtyText(x.sl)}{x.dv ? ` ${x.dv}` : ""} × {money(x.gia)} · vốn {money(x.von)}</div>
              </div>
              <div className="text-right shrink-0 tabular-nums">
                <div className="font-semibold">{money(x.tien)}</div>
                <div className={x.tien - x.von < 0 ? "text-red-700" : "text-green-700"}>lãi {money(x.tien - x.von)}</div>
              </div>
            </li>
          ))}
          {gom && nhom.map((g) => (
            <li key={g.ten} className="py-2 flex justify-between gap-3 text-sm">
              <div className="min-w-0">
                <div className="break-words text-navy-900 font-medium">{g.ten}</div>
                <div className="text-slate-500">Tổng SL {qtyText(g.sl)}{g.dv ? ` ${g.dv}` : ""} · vốn {money(g.von)}</div>
              </div>
              <div className="text-right shrink-0 tabular-nums">
                <div className="font-semibold">{money(g.tien)}</div>
                <div className={g.tien - g.von < 0 ? "text-red-700" : "text-green-700"}>lãi {money(g.tien - g.von)}</div>
              </div>
            </li>
          ))}
        </ul>
        <div className="border-t border-slate-200 pt-2 text-sm space-y-1">
          <div className="flex justify-between"><span>Cộng tiền các dòng</span><span className="tabular-nums">{money(tongTien)}</span></div>
          {o && Math.round(giam) !== 0 && <div className="flex justify-between text-rose-700"><span>Giảm giá phân bổ cho phụ tùng</span><span className="tabular-nums">−{money(giam)}</span></div>}
          <div className="flex justify-between font-bold"><span>Doanh thu phụ tùng</span><span className="tabular-nums">{money(o ? o.dt : tongTien)}</span></div>
          <div className="flex justify-between"><span>Giá vốn đã xuất</span><span className="tabular-nums">{money(tongVon)}</span></div>
          <div className="flex justify-between font-bold"><span>Lợi nhuận phụ tùng</span><span className={`tabular-nums ${(o ? o.dt : tongTien) - tongVon < 0 ? "text-red-700" : "text-green-700"}`}>{money((o ? o.dt : tongTien) - tongVon)}</span></div>
          {o && (Math.round(tongVon) !== Math.round(o.von) || Math.round(o.dt - tongVon) !== Math.round(o.ln)) && <p className="text-red-700 font-semibold">Lệch với ô tổng: giá vốn ô {money(o.von)} / bảng {money(tongVon)}; lợi nhuận ô {money(o.ln)} / bảng {money(o.dt - tongVon)}.</p>}
        </div>
      </>}
    </KhungChiTiet>
  );
}

/** Tổng quan kho (chỉ Chủ, chỉ đọc): tiền hàng trong kho hiện tại, tiền nhập trong kỳ, phụ tùng bán ra trong kỳ */
function TongQuanKho() {
  const today = new Date().toLocaleDateString("sv-SE");
  const [kx, setKx] = useState({ tu: today.slice(0, 8) + "01", den: today });
  const kxLoi = !kx.tu || !kx.den ? "Hãy chọn đủ Từ ngày và Đến ngày." : kx.den > today ? "Đến ngày không được sau hôm nay." : kx.tu > kx.den ? "Từ ngày phải trước hoặc bằng Đến ngày." : "";
  const [xem, setXem] = useState(kx);
  const [kho, setKho] = useState<{ von: number; ban: number; con: number; thieu: number } | null>(null);
  const [nhap, setNhap] = useState<{ tong: number; lan: number; tay: number; soTay: number } | null>(null);
  const [ban, setBan] = useState<{ dt: number; von: number; ln: number; thieu: number } | null>(null);
  const [err, setErr] = useState("");
  const [mo, setMo] = useState<"" | "kho" | "nhap" | "ban">("");

  // Tiền hàng trong kho: luôn là số hiện tại
  useEffect(() => {
    supabase.rpc("tong_gia_tri_ton").then((r) => {
      const k = (r.data as { tong_von: number; tong_ban: number; so_con_hang: number; so_thieu_gia: number }[] | null)?.[0];
      if (r.error) setErr(r.error.message + " (đã chạy giai-doan-24.sql chưa?)");
      else if (k) setKho({ von: Number(k.tong_von), ban: Number(k.tong_ban), con: Number(k.so_con_hang), thieu: Number(k.so_thieu_gia) });
    });
  }, []);

  // Số theo kỳ
  useEffect(() => {
    if (kxLoi) return;
    let huy = false;
    (async () => {
      const n = await supabase.from("stock_imports").select("total").eq("da_huy", false).gte("imported_on", kx.tu).lte("imported_on", kx.den);
      let tay: ThemTay[] = [];
      try { tay = await taiThemTay(kx.tu, kx.den); } catch (e) { if (!huy) setErr((e as Error).message); }
      const t = await supabase.rpc("bao_cao_tach", { p_tu: kx.tu, p_den: kx.den, p_nhom: "thang" });
      if (huy) return;
      if (n.error || t.error) setErr((n.error ?? t.error)!.message + (t.error ? " (đã chạy giai-doan-33.sql chưa?)" : ""));
      setNhap(n.error ? null : { tong: (n.data ?? []).reduce((s, x) => s + Number(x.total), 0), lan: (n.data ?? []).length, tay: tay.reduce((s, x) => s + x.tien, 0), soTay: tay.length });
      const rows = (t.data ?? []) as { dt_pt: number; gia_von_pt: number; ln_pt: number; pt_thieu_gia: number }[];
      setBan(t.error ? null : rows.reduce((a, x) => ({ dt: a.dt + Number(x.dt_pt), von: a.von + Number(x.gia_von_pt), ln: a.ln + Number(x.ln_pt), thieu: a.thieu + Number(x.pt_thieu_gia) }), { dt: 0, von: 0, ln: 0, thieu: 0 }));
      setXem({ tu: kx.tu, den: kx.den });
    })();
    return () => { huy = true; };
  }, [kx.tu, kx.den, kxLoi]);

  const dmy = (d: string) => d.split("-").reverse().join("/");
  const cuoiThang = (d: string) => { const y = Number(d.slice(0, 4)), m = Number(d.slice(5, 7)); return `${d.slice(0, 8)}${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`; };
  const tronThang = xem.tu.endsWith("-01") && xem.tu.slice(0, 7) === xem.den.slice(0, 7) && (xem.den === cuoiThang(xem.tu) || xem.den === today);
  const ky = tronThang ? (xem.tu.slice(0, 7) === today.slice(0, 7) ? "tháng này" : `tháng ${Number(xem.tu.slice(5, 7))}/${xem.tu.slice(0, 4)}`) : `từ ${dmy(xem.tu).slice(0, 5)} đến ${dmy(xem.den)}`;
  const chonThang = (y: number, m: number) => {
    const d = new Date(y, m - 1, 1);
    const tu = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
    if (tu > today) return;
    setKx({ tu, den: cuoiThang(tu) > today ? today : cuoiThang(tu) });
  };
  const goc = kx.tu || today;
  const doiThang = (n: number) => chonThang(Number(goc.slice(0, 4)), Number(goc.slice(5, 7)) + n);
  const sauLaTuongLai = new Date(Number(goc.slice(0, 4)), Number(goc.slice(5, 7)), 1).toLocaleDateString("sv-SE") > today;
  const thisY = Number(today.slice(0, 4)), thisM = Number(today.slice(5, 7));
  const o = "border px-3 min-h-11 text-base rounded-lg bg-white";

  return (
    <div className="space-y-3">
      <div className="card !py-3 space-y-2">
        <div className="flex flex-wrap items-end gap-2">
          <label className="block"><span className="field-label">Từ ngày</span>
            <input type="date" className={o} value={kx.tu} max={today} onChange={(e) => setKx({ ...kx, tu: e.target.value })} /></label>
          <label className="block"><span className="field-label">Đến ngày</span>
            <input type="date" className={o} value={kx.den} max={today} onChange={(e) => setKx({ ...kx, den: e.target.value })} /></label>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => doiThang(-1)} className="btn-secondary !px-4" aria-label="Lùi 1 tháng">‹</button>
          <button type="button" onClick={() => chonThang(thisY, thisM)} className="btn-secondary text-sm">Tháng này</button>
          <button type="button" onClick={() => chonThang(thisY, thisM - 1)} className="btn-secondary text-sm">Tháng trước</button>
          <button type="button" onClick={() => doiThang(1)} disabled={sauLaTuongLai} className="btn-secondary !px-4 disabled:opacity-40" aria-label="Tiến 1 tháng">›</button>
          {!kxLoi && <span className="text-sm text-slate-600">Đang xem: <b className="text-navy-900">{ky}</b></span>}
        </div>
        {kxLoi && <p className="text-sm text-red-700 font-semibold">{kxLoi}</p>}
      </div>
      <Toast text={err} onClose={() => setErr("")} />
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <button type="button" onClick={() => setMo(mo === "kho" ? "" : "kho")} className={`bare card text-left space-y-1 ${mo === "kho" ? "ring-2 ring-brand-500" : ""}`}>
          <div className="text-sm text-slate-500">Tiền hàng thực tế trong kho (hiện tại)</div>
          <div className="text-2xl font-bold text-navy-900">{kho ? money(kho.von) : "…"}</div>
          {kho && <div className="text-xs text-slate-500">{kho.con} loại còn hàng · giá bán dự kiến {money(kho.ban)}</div>}
          <div className="text-xs text-slate-500">Luôn là số hiện tại, tự giảm khi phiếu hoàn thành xuất kho.</div>
          {kho && kho.thieu > 0 && <div className="text-xs text-amber-700 font-semibold">Còn {kho.thieu} món chưa có giá nhập (tính 0).</div>}
          <div className="text-sm font-semibold text-brand-700">{mo === "kho" ? "▲ Đóng chi tiết" : "▼ Bấm xem gồm những gì"}</div>
        </button>
        <button type="button" onClick={() => setMo(mo === "nhap" ? "" : "nhap")} className={`bare card text-left space-y-1 ${mo === "nhap" ? "ring-2 ring-brand-500" : ""}`}>
          <div className="text-sm text-slate-500">Tiền hàng nhập vào kho {ky}</div>
          <div className="text-2xl font-bold text-navy-900">{nhap ? money(nhap.tong + nhap.tay) : "…"}</div>
          {nhap && <>
            <div className="flex justify-between gap-2 text-sm pt-1 border-t border-slate-100"><span className="text-slate-600">Qua Nhập hàng ({nhap.lan} lần)</span><span className="tabular-nums">{money(nhap.tong)}</span></div>
            <div className="flex justify-between gap-2 text-sm"><span className="text-slate-600">Thêm phụ tùng / kiểm kê tăng ({nhap.soTay})</span><span className="tabular-nums">{money(nhap.tay)}</span></div>
            <div className="text-xs text-slate-500">Không tính lần nhập đã hủy. Phần thêm tay tính theo giá nhập hiện tại.</div>
          </>}
          <div className="text-sm font-semibold text-brand-700">{mo === "nhap" ? "▲ Đóng chi tiết" : "▼ Bấm xem từng lần nhập"}</div>
        </button>
        <button type="button" onClick={() => setMo(mo === "ban" ? "" : "ban")} className={`bare card text-left space-y-1 ${mo === "ban" ? "ring-2 ring-brand-500" : ""}`}>
          <div className="text-sm text-slate-500">Phụ tùng bán ra {ky}</div>
          <div className="text-2xl font-bold text-navy-900">{ban ? money(ban.dt) : "…"}</div>
          <div className="text-xs text-slate-500">Doanh thu phụ tùng</div>
          {ban && <>
            <div className="flex justify-between gap-2 text-sm pt-1 border-t border-slate-100"><span className="text-slate-600">Giá vốn đã xuất</span><span>{money(ban.von)}</span></div>
            <div className="flex justify-between gap-2 text-sm font-semibold"><span>Lợi nhuận phụ tùng</span><span className={ban.ln < 0 ? "text-red-700" : "text-green-700"}>{money(ban.ln)}</span></div>
            {ban.thieu > 0 && <div className="text-xs text-amber-700">Có {ban.thieu} dòng phụ tùng chưa có giá nhập (tính 0).</div>}
          </>}
          <div className="text-sm font-semibold text-brand-700">{mo === "ban" ? "▲ Đóng chi tiết" : "▼ Bấm xem bán gì, cho phiếu nào"}</div>
        </button>
      </div>
      {mo === "kho" && <ChiTietKho tongO={kho?.von ?? null} onClose={() => setMo("")} />}
      {mo === "nhap" && <ChiTietNhap key={xem.tu + xem.den} tu={xem.tu} den={xem.den} ky={ky} tongO={nhap?.tong ?? null} tayO={nhap?.tay ?? null} onClose={() => setMo("")} />}
      {mo === "ban" && <ChiTietBan key={xem.tu + xem.den} tu={xem.tu} den={xem.den} ky={ky} o={ban} onClose={() => setMo("")} />}
    </div>
  );
}

/** Nhập thêm hàng cho 1 món (chỉ Chủ): tạo 1 lần Nhập hàng thật + phiếu chi "Nhập hàng trả ngay" nếu trả ngay.
 *  Mọi tính toán (tồn mới, giá vốn bình quân) làm ở máy chủ (hàm nhap_them, giai-doan-37); ở đây chỉ xem trước. */
type HinhThuc = "tien_mat" | "chuyen_khoan" | "chua_tra";
const TEN_HT: Record<HinhThuc, string> = { tien_mat: "Tiền mặt", chuyen_khoan: "Chuyển khoản", chua_tra: "Chưa trả (nợ NCC)" };
function NhapThem({ p, onClose, onDone }: { p: Part; onClose: () => void; onDone: (msg: string) => void }) {
  const today = new Date().toLocaleDateString("sv-SE");
  const coHaiDv = Number(p.he_so) !== 1 && p.don_vi_nhap !== p.don_vi_ban;
  const [dv, setDv] = useState<"ban" | "nhap">("ban");
  const [sl, setSl] = useState("");
  const [gia, setGia] = useState("");
  const [ht, setHt] = useState<HinhThuc | "">("");
  const [ngay, setNgay] = useState(today);
  const [ncc, setNcc] = useState("");
  const [gc, setGc] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  const he = Number(p.he_so) || 1;
  const tenDv = dv === "nhap" ? p.don_vi_nhap : p.don_vi_ban;
  const qty = sl ? toNum(sl) : 0, cost = gia ? toNum(gia) : 0;
  const qtyBan = dv === "nhap" ? Math.round(qty * he * 1000) / 1000 : qty;
  const tien = Math.round(qty * cost);
  const vonCu = p.cost_price ?? 0;
  const vonLanNay = dv === "nhap" ? cost / he : cost;
  const vonMoi = qtyBan > 0 && cost > 0 ? (vonCu > 0 && p.stock > 0 ? (p.stock * vonCu + qty * cost) / (p.stock + qtyBan) : vonLanNay) : null;
  const loi = !(qty > 0) ? "Nhập số lượng lớn hơn 0." : Math.round(qty * 1000) / 1000 !== qty ? "Số lượng tối đa 3 chữ số thập phân."
    : !(cost > 0) ? "Nhập giá nhập lớn hơn 0." : !ht ? "Chọn hình thức trả." : !ngay ? "Chọn ngày nhập." : ngay > today ? "Ngày nhập không được sau hôm nay." : "";

  async function luu() {
    setErr("");
    if (loi) return setErr(loi);
    const tra = ht === "chua_tra" ? "Chưa trả: không ghi Sổ quỹ." : `Tự tạo phiếu chi "Nhập hàng trả ngay" ${money(tien)} từ quỹ ${ht === "tien_mat" ? "Tiền mặt" : "Tài khoản ngân hàng"}.`;
    if (!confirm(`Nhập thêm ${qtyText(qty)} ${tenDv} "${p.name}" × ${money2(cost)} = ${money(tien)}?\nTồn: ${qtyText(p.stock)} → ${qtyText(Math.round((p.stock + qtyBan) * 1000) / 1000)} ${p.don_vi_ban}.\n${tra}`)) return;
    setBusy(true);
    const r = await supabase.rpc("nhap_them", { p_part: p.id, p_so_luong: qty, p_don_vi: dv, p_gia_nhap: cost, p_hinh_thuc: ht, p_ncc: ncc, p_ngay: ngay, p_ghi_chu: gc });
    setBusy(false);
    if (r.error) return setErr("Chưa lưu gì cả. " + r.error.message + (r.error.message.includes("nhap_them") ? " (đã chạy giai-doan-37.sql chưa?)" : ""));
    const d = r.data as { ton_sau: number; phieu_chi: string | null; gia_von_sau: number };
    onDone(`Đã nhập thêm ${qtyText(qty)} ${tenDv} "${p.name}". Tồn mới ${qtyText(Number(d.ton_sau))} ${p.don_vi_ban}, vốn ${money2(Number(d.gia_von_sau))}/${p.don_vi_ban}${d.phieu_chi ? `, phiếu chi ${d.phieu_chi}` : ""}.`);
  }

  const o = "w-full border px-3 min-h-11 text-base rounded-lg bg-white";
  return (
    <div className="fixed inset-0 z-50 bg-navy-900/50 flex items-end sm:items-center justify-center" onClick={busy ? undefined : onClose}>
      <div role="dialog" aria-modal="true" aria-label={`Nhập thêm ${p.name}`}
        className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto overscroll-contain rounded-t-3xl sm:rounded-2xl bg-white p-4 pb-8 sm:pb-4 space-y-3"
        onClick={(e) => e.stopPropagation()}>
        <div className="flex justify-between items-start gap-2">
          <div className="min-w-0">
            <b className="text-navy-900 block">Nhập thêm hàng</b>
            <div className="text-sm text-slate-600 break-words">{p.name}{p.code ? ` · ${p.code}` : ""}</div>
            <div className="text-sm text-slate-600">Tồn hiện tại: <b>{tonText(p.stock, p)}</b> · Vốn {money2(vonCu)}/{p.don_vi_ban}</div>
          </div>
          <button type="button" onClick={onClose} disabled={busy} className="btn-secondary text-sm shrink-0">Đóng</button>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="block"><span className="field-label">Số lượng nhập thêm</span>
            <input inputMode="decimal" autoFocus className={o} value={sl} onChange={(e) => setSl(decimalInput(e.target.value))} placeholder="vd: 5" /></label>
          <label className="block"><span className="field-label">Đơn vị</span>
            {coHaiDv
              ? <select className={o} value={dv} onChange={(e) => setDv(e.target.value as "ban" | "nhap")}>
                  <option value="ban">{p.don_vi_ban}</option>
                  <option value="nhap">{p.don_vi_nhap} (= {qtyText(he)} {p.don_vi_ban})</option>
                </select>
              : <div className={`${o} flex items-center bg-slate-50`}>{p.don_vi_ban}</div>}
          </label>
        </div>
        <label className="block"><span className="field-label">Giá nhập lần này (1 {tenDv}, đ)</span>
          <input inputMode="decimal" className={o} value={gia} onChange={(e) => setGia(decimalInput(e.target.value, 4))} placeholder={`Vốn hiện tại ${money2(dv === "nhap" ? vonCu * he : vonCu)}`} /></label>

        <div>
          <span className="field-label">Hình thức trả</span>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {(Object.keys(TEN_HT) as HinhThuc[]).map((k) => (
              <button key={k} type="button" onClick={() => setHt(k)}
                className={`bare min-h-11 px-3 rounded-xl border-2 text-sm font-semibold ${ht === k ? "bg-brand-600 border-brand-600 text-white" : "bg-white border-slate-300 text-navy-800"}`}>
                {TEN_HT[k]}
              </button>
            ))}
          </div>
          {ht && <p className="text-xs text-slate-500 pt-1">{ht === "chua_tra" ? "Không ghi Sổ quỹ. Khi trả tiền, lập phiếu chi “Trả nhà cung cấp” trong Sổ quỹ." : `Tự tạo phiếu chi “Nhập hàng trả ngay” từ quỹ ${ht === "tien_mat" ? "Tiền mặt" : "Tài khoản ngân hàng"} (không tính lãi lỗ).`}</p>}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <label className="block"><span className="field-label">Ngày nhập</span>
            <input type="date" className={o} value={ngay} max={today} onChange={(e) => setNgay(e.target.value)} /></label>
          <label className="block"><span className="field-label">Nhà cung cấp (không bắt buộc)</span>
            <input className={o} value={ncc} maxLength={200} onChange={(e) => setNcc(e.target.value)} /></label>
        </div>
        <label className="block"><span className="field-label">Ghi chú (không bắt buộc)</span>
          <input className={o} value={gc} maxLength={500} onChange={(e) => setGc(e.target.value)} /></label>

        {qty > 0 && (
          <div className="rounded-xl bg-slate-50 p-3 text-sm space-y-1">
            <div className="flex justify-between gap-2"><span>Tồn sau khi nhập</span><b className="tabular-nums">{qtyText(p.stock)} → {qtyText(Math.round((p.stock + qtyBan) * 1000) / 1000)} {p.don_vi_ban}</b></div>
            {cost > 0 && <div className="flex justify-between gap-2"><span>Tiền lần nhập</span><b className="tabular-nums">{money(tien)}</b></div>}
            {vonMoi !== null && <div className="flex justify-between gap-2"><span>Vốn mới (bình quân)</span><b className="tabular-nums">{money2(Math.round(vonMoi * 10000) / 10000)}/{p.don_vi_ban}</b></div>}
            <p className="text-xs text-slate-500">Giá vốn đã chốt của các phiếu cũ không đổi.</p>
          </div>
        )}

        <Toast text={err} onClose={() => setErr("")} />
        <button type="button" onClick={luu} disabled={busy || !!loi} className="btn-primary w-full min-h-12 disabled:opacity-50">
          {busy ? "Đang lưu..." : loi || "Xác nhận nhập thêm"}
        </button>
      </div>
    </div>
  );
}

export default function PartsPage() {
  const isOwner = useRole() === "chu";
  const [list, setList] = useState<Part[]>([]);
  const [form, setForm] = useState(empty);
  const [editId, setEditId] = useState<string | null>(null);
  const [moForm, setMoForm] = useState(false);
  const [q, setQ] = useState("");
  const [xe, setXe] = useState("all");
  const [nhom, setNhom] = useState("all");
  const [locTon, setLocTon] = useState<LocTon>("all");
  const [showHidden, setShowHidden] = useState(false);
  const [sort, setSort] = useState("ten");
  const [error, setError] = useState("");
  const [ok, setOk] = useState("");
  const [nhapThem, setNhapThem] = useState<Part | null>(null);
  const [lam, setLam] = useState(0); // đổi số để tải lại Tổng quan kho sau khi nhập thêm
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase.from("parts").select("*").order("name");
    if (error) return setError(error.message);
    let rows = (data as Part[]).map((p) => ({ ...p, stock: Number(p.stock), he_so: Number(p.he_so), sale_price: Number(p.sale_price) }));
    if (isOwner) {
      const c = await supabase.from("part_costs").select("part_id, cost_price");
      if (c.error) return setError(c.error.message);
      const m = new Map((c.data ?? []).map((x) => [x.part_id as string, Number(x.cost_price)]));
      const g = await supabase.rpc("gia_tri_ton");
      if (g.error) return setError(g.error.message + " (đã chạy giai-doan-24.sql chưa?)");
      const gm = new Map((g.data as GiaTri[]).map((x) => [x.part_id, x]));
      rows = rows.map((p) => {
        const x = gm.get(p.id);
        return { ...p, cost_price: m.get(p.id) ?? 0, gia_tri_von: Number(x?.gia_tri_von ?? 0), gia_tri_ban: Number(x?.gia_tri_ban ?? 0), co_gia_nhap: x?.co_gia_nhap ?? false };
      });
    }
    setList(rows);
    setLoaded(true);
  }, [isOwner]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const row = {
      name: form.name.trim(), code: form.code.trim() || null,
      sale_price: Number(form.sale_price || 0),
    };
    const initQty = toNum(form.stock || "0");
    const he = toNum(form.he_so || "1");
    if (!editId) {
      if (!form.don_vi_ban.trim() || !form.don_vi_nhap.trim()) return setError("Hãy nhập đơn vị nhập và đơn vị bán.");
      if (!(he > 0)) return setError("Hệ số phải lớn hơn 0.");
    }
    const res = editId
      ? await supabase.from("parts").update(row).eq("id", editId).select("id").single()
      : await supabase.from("parts").insert({ ...row, stock: 0, don_vi_nhap: form.don_vi_nhap.trim(), don_vi_ban: form.don_vi_ban.trim(), he_so: he }).select("id").single();
    if (res.error) return setError(res.error.code === "23505" ? "Mã phụ tùng đã tồn tại." : res.error.message);
    if (!editId && initQty > 0) {
      const t = await supabase.rpc("dat_ton_dau", { p_part: res.data.id, p_qty: initQty });
      if (t.error) return setError(t.error.message);
    }
    if (isOwner) {
      // Thêm mới: ô giá nhập là giá 1 đơn vị nhập -> giá vốn mỗi đơn vị bán = giá nhập / hệ số. Sửa: ô là giá vốn mỗi đơn vị bán.
      const cost = editId ? toNum(form.cost_price || "0") : Math.round((toNum(form.cost_price || "0") / he) * 10000) / 10000;
      const c = await supabase.from("part_costs").upsert({ part_id: res.data.id, cost_price: cost });
      if (c.error) return setError(c.error.message);
    }
    setForm(empty); setEditId(null); setMoForm(false); load();
  }
  function edit(p: Part) {
    setEditId(p.id); setMoForm(true);
    setForm({ name: p.name, code: p.code ?? "", cost_price: String(p.cost_price ?? 0), sale_price: String(p.sale_price), stock: String(p.stock), don_vi_nhap: p.don_vi_nhap, don_vi_ban: p.don_vi_ban, he_so: String(p.he_so) });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  async function remove(p: Part) {
    if (!confirm(`Xóa phụ tùng "${p.name}"? Chỉ xóa được phụ tùng chưa có lịch sử kho / phiếu / nhập hàng; việc xóa được ghi nhật ký.`)) return;
    const { error } = await supabase.from("parts").delete().eq("id", p.id);
    if (error) setError(error.message); else load();
  }
  async function unhide(p: Part) {
    const { error } = await supabase.rpc("bo_an_phu_tung", { p_part: p.id });
    if (error) setError(error.message); else load();
  }
  function dongForm() { setEditId(null); setForm(empty); setMoForm(false); }

  // Tìm không dấu, bỏ khoảng trắng; nhiều từ thì phải khớp đủ các từ (vd: "ma phanh vf5")
  const tuKhoa = q.split(/\s+/).map(squash).filter(Boolean);
  const giau = useMemo(() => list.map((p) => ({ p, t: squash(`${p.name} ${p.code ?? ""}`), xe: dongXe(p), nhom: nhomHang(p.name) })), [list]);
  type Giau = (typeof giau)[number];
  const khopTim = (x: Giau) => tuKhoa.every((k) => x.t.includes(k));
  const tinhTong = giau.filter(khopTim).map((x) => x.p); // tổng luôn gồm cả phụ tùng đã ẩn
  const sauTim = giau.filter((x) => (showHidden || !x.p.is_hidden) && khopTim(x));
  const sauXe = sauTim.filter((x) => xe === "all" || x.xe.includes(xe));
  const sauNhom = sauXe.filter((x) => nhom === "all" || x.nhom === nhom);
  const shownG = sauNhom.filter((x) => locTon === "all" || tinhTrang(x.p) === locTon);
  if (sort === "ton_it") shownG.sort((a, b) => a.p.stock - b.p.stock);
  else if (sort === "ton_nhieu") shownG.sort((a, b) => b.p.stock - a.p.stock);
  else if (sort === "gia_ban") shownG.sort((a, b) => b.p.sale_price - a.p.sale_price);
  else if (sort === "gt" && isOwner) shownG.sort((a, b) => (b.p.gia_tri_von ?? 0) - (a.p.gia_tri_von ?? 0));

  const demXe = new Map<string, number>();
  sauTim.forEach((x) => x.xe.forEach((d) => demXe.set(d, (demXe.get(d) ?? 0) + 1)));
  const dsXe: [string, number][] = [["all", sauTim.length], ...[...demXe.entries()].sort((a, b) => Number(!a[0].startsWith("VF")) - Number(!b[0].startsWith("VF")) || a[0].localeCompare(b[0], "vi", { numeric: true }))];
  const demNhom = new Map<string, number>();
  sauXe.forEach((x) => demNhom.set(x.nhom, (demNhom.get(x.nhom) ?? 0) + 1));
  const dsNhom = [...NHOM.map((n) => n.ten), "Khác"].filter((n) => demNhom.has(n));
  const demTon: Record<LocTon, number> = { all: sauNhom.length, con: 0, sap: 0, het: 0, am: 0 };
  sauNhom.forEach((x) => { demTon[tinhTrang(x.p)]++; });
  const coLoc = !!q || xe !== "all" || nhom !== "all" || locTon !== "all";
  const tongHien = list.filter((p) => showHidden || !p.is_hidden).length;
  const input = "w-full border px-3 py-2";

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <PageTitle icon={<Icon name="box" />} title="Phụ tùng" />
        {moForm
          ? <button type="button" onClick={dongForm} className="btn-secondary">Đóng</button>
          : <button type="button" onClick={() => setMoForm(true)} className="btn-primary"><Icon name="plus" />Thêm phụ tùng</button>}
      </div>

      {isOwner && <TongQuanKho key={lam} />}

      {moForm && (
        <form onSubmit={save} className="card grid gap-3 sm:grid-cols-2">
          <b className="sm:col-span-2 text-navy-900">{editId ? "Sửa phụ tùng" : "Thêm phụ tùng mới"}</b>
          <input required placeholder="Tên phụ tùng * (ghi kèm dòng xe, vd: Má phanh trước VF5)" className={input} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          <input placeholder="Mã phụ tùng" className={input} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
          {!editId && (
            <div className="sm:col-span-2 grid grid-cols-3 gap-2">
              <label className="space-y-1"><span className="text-xs text-slate-500">Đơn vị nhập</span>
                <input className={input} value={form.don_vi_nhap} onChange={(e) => setForm({ ...form, don_vi_nhap: e.target.value })} placeholder="can" /></label>
              <label className="space-y-1"><span className="text-xs text-slate-500">Đơn vị bán</span>
                <input className={input} value={form.don_vi_ban} onChange={(e) => setForm({ ...form, don_vi_ban: e.target.value })} placeholder="lít" /></label>
              <label className="space-y-1"><span className="text-xs text-slate-500">Hệ số (1 {form.don_vi_nhap || "nhập"} = ? {form.don_vi_ban || "bán"})</span>
                <input inputMode="decimal" className={input} value={form.he_so} onChange={(e) => setForm({ ...form, he_so: decimalInput(e.target.value) })} /></label>
            </div>
          )}
          {isOwner && <input placeholder={editId ? `Giá vốn mỗi ${form.don_vi_ban} (đ)` : `Giá nhập 1 ${form.don_vi_nhap || "đơn vị nhập"} (đ)`} inputMode="decimal" className={input} value={form.cost_price} onChange={(e) => setForm({ ...form, cost_price: decimalInput(e.target.value, 4) })} />}
          <input placeholder={`Giá bán mỗi ${form.don_vi_ban || "đơn vị"} (đ)`} inputMode="numeric" className={input} value={form.sale_price} onChange={(e) => setForm({ ...form, sale_price: digits(e.target.value) })} />
          {editId
            ? <p className="text-sm text-slate-500 self-center">Tồn kho không sửa ở đây: dùng Nhập hàng hoặc Kiểm kê điều chỉnh (trong trang chi tiết). Đổi đơn vị: vào chi tiết phụ tùng (chỉ Chủ).</p>
            : <input placeholder={`Tồn đầu (tính theo ${form.don_vi_ban || "đơn vị bán"})`} inputMode="decimal" className={input} value={form.stock} onChange={(e) => setForm({ ...form, stock: decimalInput(e.target.value) })} />}
          <div className="flex gap-2">
            <button className="btn-primary">{editId ? "Lưu thay đổi" : "Thêm phụ tùng"}</button>
            <button type="button" onClick={dongForm} className="btn-secondary">Hủy</button>
          </div>
        </form>
      )}
      <Toast text={error} onClose={() => setError("")} />
      <Toast text={ok} kind="ok" onClose={() => setOk("")} />
      {nhapThem && <NhapThem p={nhapThem} onClose={() => setNhapThem(null)} onDone={(m) => { setNhapThem(null); setOk(m); setLam((x) => x + 1); load(); }} />}

      {/* Ô tìm kiếm lớn + lọc theo tình trạng tồn */}
      <div className="rounded-2xl p-3 md:p-4 space-y-3" style={{ background: "linear-gradient(135deg,#0f2747,#0866b8)" }}>
        <div className="relative">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"><Icon name="search" className="w-6 h-6" /></span>
          <input type="search" placeholder="Tìm món cần thay: má phanh, rotuyn VF5, mã..." aria-label="Tìm phụ tùng"
            className="w-full rounded-xl border-0 bg-white pl-12 pr-3 min-h-14 text-[17px] text-navy-900 shadow" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="flex gap-2 overflow-x-auto [scrollbar-width:none] pb-1 md:flex-wrap md:overflow-visible">
          {(["all", "con", "sap", "het", "am"] as LocTon[]).filter((k) => k === "all" || k === locTon || demTon[k] > 0).map((k) => (
            <button key={k} type="button" onClick={() => setLocTon(k)}
              className={`bare shrink-0 min-h-11 px-3 rounded-xl text-sm font-semibold whitespace-nowrap ${locTon === k ? "bg-white text-navy-900" : "bg-white/15 text-white"}`}>
              {TEN_TON[k]} · {demTon[k]}
            </button>
          ))}
        </div>
      </div>

      <div className="md:grid md:grid-cols-[7.5rem_minmax(0,1fr)] md:gap-4 space-y-3 md:space-y-0">
        {/* Dòng xe: điện thoại cuộn ngang, máy tính cột dọc bên trái */}
        <div className="flex md:flex-col gap-2 overflow-x-auto [scrollbar-width:none] md:overflow-visible pb-1 md:pb-0 md:self-start md:sticky md:top-20">
          {dsXe.map(([d, n]) => (
            <button key={d} type="button" onClick={() => { setXe(d); setNhom("all"); }}
              className={`bare shrink-0 min-h-14 min-w-[5.5rem] md:w-full rounded-2xl border-2 px-2 py-1.5 flex flex-col items-center justify-center leading-tight ${xe === d ? "bg-brand-600 border-brand-600 text-white" : "bg-white border-slate-200 text-navy-900"}`}>
              <Icon name="car" className="w-6 h-6" />
              <span className="font-bold text-[15px]">{d === "all" ? "Mọi xe" : d}</span>
              <span className={`text-xs ${xe === d ? "text-white/80" : "text-slate-500"}`}>{n} món</span>
            </button>
          ))}
        </div>

        <div className="space-y-3 min-w-0">
          {/* Nhóm hàng */}
          <div className="flex gap-2 overflow-x-auto [scrollbar-width:none] pb-1 md:flex-wrap md:overflow-visible">
            <Chip on={nhom === "all"} onClick={() => setNhom("all")}>Tất cả</Chip>
            {dsNhom.map((n) => <Chip key={n} on={nhom === n} onClick={() => setNhom(n)}>{n} <span className="font-normal opacity-75">{demNhom.get(n)}</span></Chip>)}
          </div>

          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="text-sm text-slate-600 flex items-center flex-wrap">
              {loaded ? <span>Đang xem <b className="text-navy-900">{shownG.length}</b> / {tongHien} phụ tùng</span> : "Đang tải..."}
              {coLoc && <button type="button" onClick={() => { setQ(""); setXe("all"); setNhom("all"); setLocTon("all"); }} className="bare text-brand-700 font-semibold ml-2 min-h-11 px-1">Bỏ lọc</button>}
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-600">Sắp xếp
              <select className="border px-3 py-2 min-h-11 text-base" value={sort} onChange={(e) => setSort(e.target.value)}>
                <option value="ten">Tên A-Z</option>
                <option value="ton_it">Tồn ít nhất trước</option>
                <option value="ton_nhieu">Tồn nhiều nhất trước</option>
                <option value="gia_ban">Giá bán cao xuống thấp</option>
                {isOwner && <option value="gt">Giá trị tồn cao xuống thấp</option>}
              </select>
            </label>
          </div>
          {isOwner && list.some((p) => p.is_hidden) && (
            <label className="flex items-center gap-2 text-sm text-slate-600 min-h-11"><input type="checkbox" className="w-5 h-5" checked={showHidden} onChange={(e) => setShowHidden(e.target.checked)} /> Hiện cả phụ tùng đã ẩn</label>
          )}

          {!loaded && <LoadingBlock rows={3} />}
          {loaded && shownG.length === 0 && <EmptyState icon={<Icon name="box" />} text={coLoc ? "Không có phụ tùng nào khớp. Thử bỏ bớt bộ lọc." : "Chưa có phụ tùng. Bấm “Thêm phụ tùng” để thêm."} />}

          {/* Thẻ phụ tùng: điện thoại 2 cột, máy tính 3 cột */}
          <ul className="grid grid-cols-2 lg:grid-cols-3 gap-2 md:gap-3">
            {shownG.map(({ p, xe: xs, nhom: nh }) => {
              const tt = tinhTrang(p);
              return (
                <li key={p.id} className={`card !p-0 flex flex-col overflow-hidden min-w-0 ${tt === "am" ? "ring-2 ring-red-500" : ""} ${p.is_hidden ? "opacity-70" : ""}`}>
                  <Link href={`/phu-tung/${p.id}`} className="flex-1 p-3 space-y-1.5 min-w-0">
                    <div className="flex flex-wrap gap-1">
                      {xs.map((d) => <span key={d} className="rounded-md bg-red-600 text-white text-[11px] font-bold px-1.5 py-0.5">{d}</span>)}
                      <span className="rounded-md bg-slate-100 text-slate-600 text-[11px] font-semibold px-1.5 py-0.5">{nh}</span>
                    </div>
                    <div className="font-semibold text-navy-900 leading-snug break-words line-clamp-3">{p.name}</div>
                    {p.code && <div className="text-xs text-slate-500 break-all">Mã: {p.code}</div>}
                    {p.is_hidden && <div className="text-xs text-amber-700">(đã ẩn)</div>}
                    <div className="text-lg font-bold text-red-600 leading-tight break-words">{money(p.sale_price)}<span className="text-xs font-normal text-slate-500">/{p.don_vi_ban}</span></div>
                    <span className={`inline-block rounded-lg px-2 py-1 text-sm font-semibold ${MAU_TON[tt]}`}>Tồn: {tonText(p.stock, p)}</span>
                    {isOwner && (
                      <div className="text-xs text-slate-500 space-y-0.5 pt-1 border-t border-slate-100">
                        <div>Vốn {money2(p.cost_price ?? 0)}/{p.don_vi_ban}</div>
                        {p.co_gia_nhap || p.stock === 0
                          ? <div className={p.stock < 0 ? "text-red-700 font-semibold" : ""}>Giá trị tồn: {money(p.gia_tri_von ?? 0)}</div>
                          : <div className="text-amber-700">Chưa có giá nhập</div>}
                      </div>
                    )}
                    <div className="text-xs font-semibold text-brand-700">Xem lịch sử kho ›</div>
                  </Link>
                  {isOwner && (
                    <button type="button" onClick={() => setNhapThem(p)} className="bare w-full min-h-11 border-t border-slate-100 text-sm font-semibold text-brand-700 bg-[var(--brand-50)]">+ Nhập thêm</button>
                  )}
                  {isOwner && (
                    <div className="flex border-t border-slate-100 text-sm">
                      <button type="button" onClick={() => edit(p)} className="bare flex-1 min-h-11 font-medium text-navy-800">Sửa</button>
                      {p.is_hidden
                        ? <button type="button" onClick={() => unhide(p)} className="bare flex-1 min-h-11 border-l border-slate-100 text-amber-700">Bỏ ẩn</button>
                        : <button type="button" onClick={() => remove(p)} className="bare flex-1 min-h-11 border-l border-slate-100 text-red-600">Xóa</button>}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      {isOwner && loaded && (
        <details className="card">
          <summary className="cursor-pointer font-bold text-navy-900 min-h-11 flex items-center">Giá trị tồn kho và đối chiếu kho</summary>
          <div className="space-y-3 pt-2">
            <TongTon rows={tinhTong} loc={tuKhoa.length > 0} />
            <Reconcile />
          </div>
        </details>
      )}
    </div>
  );
}
