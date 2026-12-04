"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { money, tonText } from "@/lib/format";
import { useRole } from "@/lib/role";
import { Icon, PageTitle, EmptyState, LoadingBlock, Toast } from "@/components/ui";

// Mỗi dòng = một ngày hoặc một tháng: doanh thu SAU giảm giá, TRƯỚC thuế (hàm bao_cao_phieu, giai đoạn 31)
type Paid = { ky: string; doanh_thu: number; giam_gia: number; vat: number; gia_von: number; chi_vat_tu: number; chi_thue_ngoai: number; chi_khac: number };
const num = (x: Paid): Paid => ({ ...x, doanh_thu: Number(x.doanh_thu), giam_gia: Number(x.giam_gia), vat: Number(x.vat), gia_von: Number(x.gia_von), chi_vat_tu: Number(x.chi_vat_tu), chi_thue_ngoai: Number(x.chi_thue_ngoai), chi_khac: Number(x.chi_khac) });
type Bd = { rev: number; parts: number; vat_tu: number; thue_ngoai: number; khac: number; vat: number; giam: number };
const emptyBd = (): Bd => ({ rev: 0, parts: 0, vat_tu: 0, thue_ngoai: 0, khac: 0, vat: 0, giam: 0 });
const addBd = (b: Bd, r: Paid) => { b.rev += r.doanh_thu; b.parts += r.gia_von; b.vat_tu += r.chi_vat_tu; b.thue_ngoai += r.chi_thue_ngoai; b.khac += r.chi_khac; b.vat += r.vat; b.giam += r.giam_gia; };
const profitOf = (b: Bd) => b.rev - b.parts - b.vat_tu - b.thue_ngoai - b.khac;
const rows: [string, "rev" | "parts" | "vat_tu" | "thue_ngoai" | "khac"][] = [["Doanh thu", "rev"], ["Giá vốn phụ tùng", "parts"], ["Chi phí vật tư tiêu hao", "vat_tu"], ["Chi phí thuê ngoài", "thue_ngoai"], ["Chi phí khác", "khac"]];
type Low = { id: string; name: string; stock: number; min_stock: number; don_vi_nhap: string; don_vi_ban: string; he_so: number };
type Month = { label: string; rev: number; parts: number; other: number; profit: number };

export default function Dashboard() {
  const role = useRole();
  // Khoảng ngày đang xem (mặc định: ngày 1 tháng này → hôm nay; không chọn sau hôm nay)
  const today0 = new Date().toLocaleDateString("sv-SE");
  const thisY = Number(today0.slice(0, 4));
  const [kx, setKx] = useState({ tu: today0.slice(0, 8) + "01", den: today0 });
  const kxLoi = !kx.tu || !kx.den ? "Hãy chọn đủ Từ ngày và Đến ngày." : kx.den > today0 ? "Đến ngày không được sau hôm nay." : kx.tu > kx.den ? "Từ ngày phải trước hoặc bằng Đến ngày." : "";
  // Khoảng đã tải xong (tên thẻ, cột bảng theo khoảng này; chọn sai ngày thì vẫn giữ số + tên cũ)
  const [xem, setXem] = useState(kx);
  const coHomNay = xem.tu <= today0 && xem.den >= today0;
  const [open, setOpen] = useState(0);
  const [mo, setMo] = useState<Ct | "">("");
  const [bd, setBd] = useState<[Bd, Bd]>([emptyBd(), emptyBd()]); // [hôm nay, tháng này]
  const [low, setLow] = useState<Low[]>([]);
  const [error, setError] = useState("");
  const [months, setMonths] = useState<Month[]>([]);
  const [kho, setKho] = useState<{ von: number; ban: number; con: number; thieu: number } | null>(null);
  const [no, setNo] = useState<{ tong: number; khach: number } | null>(null);
  // Tách công / phụ tùng tháng này (giai đoạn 33). null = chưa chạy file SQL
  const [tach, setTach] = useState<{ cong: number; pt: number; ln_pt: number; phan_cong: number } | null>(null);

  useEffect(() => {
    if (role !== "chu" || kxLoi) return;
    (async () => {
      const today = new Date().toLocaleDateString("sv-SE");
      const first = kx.tu, last = kx.den;
      const o = await supabase.from("repair_orders").select("*", { count: "exact", head: true }).in("status", ["Chờ xử lý", "Đang sửa"]);
      const p = await supabase.rpc("bao_cao_phieu", { p_tu: first, p_den: last, p_nhom: "ngay" });
      const pt = await supabase.from("parts").select("id, name, stock, min_stock, don_vi_nhap, don_vi_ban, he_so").eq("is_hidden", false).order("stock");
      if (p.error || pt.error) setError((p.error ?? pt.error)!.message);
      const day = emptyBd(), mon = emptyBd();
      for (const r of ((p.data ?? []) as Paid[]).map(num)) {
        addBd(mon, r);
        if (r.ky === today) addBd(day, r);
      }
      // 6 tháng kết thúc ở tháng đang xem cho biểu đồ (cùng công thức doanh thu / lợi nhuận)
      const now = new Date(Number(last.slice(0, 4)), Number(last.slice(5, 7)) - 1, 1);
      const keys = Array.from({ length: 6 }, (_, n) => {
        const d = new Date(now.getFullYear(), now.getMonth() - 5 + n, 1);
        return { k: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`, label: `T${d.getMonth() + 1}${d.getFullYear() !== thisY ? "/" + String(d.getFullYear()).slice(2) : ""}` };
      });
      const h = await supabase.rpc("bao_cao_phieu", { p_tu: keys[0].k + "-01", p_den: last, p_nhom: "thang" });
      const agg = new Map(keys.map((x) => [x.k, emptyBd()]));
      for (const r of ((h.data ?? []) as Paid[]).map(num)) {
        const b = agg.get(r.ky.slice(0, 7));
        if (b) addBd(b, r);
      }
      // Khoảng chọn đúng trọn tháng cuối: lấy đúng số của thẻ "Lợi nhuận" để luôn khớp
      if (first === keys[5].k + "-01") agg.set(keys[5].k, mon);
      setMonths(keys.map((x) => {
        const b = agg.get(x.k)!;
        return { label: x.label, rev: b.rev, parts: b.parts, other: b.vat_tu + b.thue_ngoai + b.khac, profit: profitOf(b) };
      }));
      const cn = await supabase.rpc("cong_no_tong");
      const row = (cn.data as { tong: number; so_khach: number }[] | null)?.[0];
      setNo(row ? { tong: Number(row.tong), khach: Number(row.so_khach) } : null);
      const tk = await supabase.rpc("tong_gia_tri_ton");
      const k = (tk.data as { tong_von: number; tong_ban: number; so_con_hang: number; so_thieu_gia: number }[] | null)?.[0];
      setKho(k ? { von: Number(k.tong_von), ban: Number(k.tong_ban), con: Number(k.so_con_hang), thieu: Number(k.so_thieu_gia) } : null);
      const tc = await supabase.rpc("bao_cao_tach", { p_tu: first, p_den: last, p_nhom: "thang" });
      const tr = (tc.data as { dt_cong: number; dt_pt: number; ln_pt: number; phan_cong: number }[] | null) ?? null;
      setTach(tc.error || !tr ? null : tr.reduce((a, x) => ({ cong: a.cong + Number(x.dt_cong), pt: a.pt + Number(x.dt_pt), ln_pt: a.ln_pt + Number(x.ln_pt), phan_cong: a.phan_cong + Number(x.phan_cong) }), { cong: 0, pt: 0, ln_pt: 0, phan_cong: 0 }));
      setOpen(o.count ?? 0);
      setBd([day, mon]);
      setXem({ tu: first, den: last });
      setLow(((pt.data ?? []) as Low[]).filter((x) => Number(x.stock) <= Number(x.min_stock)));
    })();
  }, [role, kx.tu, kx.den, kxLoi, thisY]);

  if (role !== "chu") return <EmptyState text="Bạn không có quyền xem trang này." />;

  const dmy = (d: string) => d.split("-").reverse().join("/");
  const cuoiThang = (d: string) => { const y = Number(d.slice(0, 4)), m = Number(d.slice(5, 7)); return `${d.slice(0, 8)}${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`; };
  // Trọn 1 tháng (tháng này tính đến hôm nay)?
  const tronThang = xem.tu.endsWith("-01") && xem.tu.slice(0, 7) === xem.den.slice(0, 7) && (xem.den === cuoiThang(xem.tu) || xem.den === today0);
  const thang = tronThang ? (xem.tu.slice(0, 7) === today0.slice(0, 7) ? "tháng này" : `tháng ${Number(xem.tu.slice(5, 7))}/${xem.tu.slice(0, 4)}`) : `từ ${dmy(xem.tu).slice(0, 5)} đến ${dmy(xem.den)}`;
  // Chọn trọn 1 tháng (lùi/tiến theo tháng của "Từ ngày"); tháng hiện tại tính đến hôm nay
  const chonThang = (y: number, m: number) => {
    const d = new Date(y, m - 1, 1);
    const tu = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
    if (tu > today0) return;
    const den = cuoiThang(tu) > today0 ? today0 : cuoiThang(tu);
    setKx({ tu, den });
  };
  const goc = kx.tu || today0;
  const doiThang = (n: number) => chonThang(Number(goc.slice(0, 4)), Number(goc.slice(5, 7)) + n);
  const sauLaTuongLai = (() => { const d = new Date(Number(goc.slice(0, 4)), Number(goc.slice(5, 7)), 1); return d.toLocaleDateString("sv-SE") > today0; })();
  const cards = [
    { label: "Xe đang sửa / chờ xử lý", value: String(open), href: "/tiep-nhan", icon: "wrench", tone: "bg-sky-100 text-sky-700", loss: false },
    { label: no ? `Khách còn nợ (${no.khach} khách)` : "Khách còn nợ", value: no ? money(no.tong) : "—", href: "/cong-no", icon: "receipt", tone: "bg-red-100 text-red-700", loss: false },
    { label: "Tiền hàng trong kho", value: kho ? money(kho.von) : "—", href: "/phu-tung", icon: "box", tone: "bg-amber-100 text-amber-700", loss: false,
      sub: kho ? `${kho.con} loại còn hàng · giá bán dự kiến ${money(kho.ban)}${kho.thieu > 0 ? ` · ${kho.thieu} món chưa có giá nhập` : ""}` : undefined },
    ...(coHomNay ? [{ ct: "dt_ngay" as Ct, label: "Doanh thu hôm nay", value: money(bd[0].rev), icon: "money", tone: "bg-blue-100 text-blue-700", loss: false }] : []),
    { ct: "dt" as Ct, label: `Doanh thu ${thang}`, value: money(bd[1].rev), icon: "money", tone: "bg-indigo-100 text-indigo-700", loss: false },
    { ct: "vat" as Ct, label: `VAT thu hộ ${thang}`, value: money(bd[1].vat), icon: "receipt", tone: "bg-violet-100 text-violet-700", loss: false, sub: "Thuế thu hộ nhà nước, không tính vào doanh thu" },
    { ct: "giam" as Ct, label: `Giảm giá ${thang}`, value: money(bd[1].giam), icon: "money", tone: "bg-rose-100 text-rose-700", loss: false, sub: "Tổng tiền đã giảm cho khách" },
    ...(coHomNay ? [{ ct: "ln_ngay" as Ct, label: "Lợi nhuận hôm nay", value: money(profitOf(bd[0])), loss: profitOf(bd[0]) < 0, icon: "trend", tone: "bg-emerald-100 text-emerald-700" }] : []),
    { ct: "ln" as Ct, label: `Lợi nhuận ${thang}`, value: money(profitOf(bd[1])), loss: profitOf(bd[1]) < 0, icon: "trend", tone: "bg-teal-100 text-teal-700" },
    { ct: "cong" as Ct, label: `Doanh thu công ${thang}`, value: tach ? money(tach.cong) : "—", icon: "wrench", tone: "bg-sky-100 text-sky-700", loss: false,
      sub: tach ? `Sau chi phí phiếu còn ${money(tach.phan_cong)} · chia cho thợ cuối tháng` : "Cần chạy giai-doan-33.sql" },
    { ct: "pt" as Ct, label: `Doanh thu phụ tùng ${thang}`, value: tach ? money(tach.pt) : "—", icon: "box", tone: "bg-amber-100 text-amber-700", loss: false,
      sub: tach ? `Lợi nhuận phụ tùng ${money(tach.ln_pt)} · của chủ, không chia` : "Cần chạy giai-doan-33.sql" },
  ];
  // Số trên ô để đối chiếu với bảng chi tiết
  const oNgay = { dt: bd[0].rev, vat: bd[0].vat, giam: bd[0].giam, ln: profitOf(bd[0]) };
  const oKy = { dt: bd[1].rev, vat: bd[1].vat, giam: bd[1].giam, ln: profitOf(bd[1]), cong: tach?.cong, pt: tach?.pt, ln_pt: tach?.ln_pt, phan_cong: tach?.phan_cong };
  return (
    <div className="space-y-4">
      <PageTitle icon={<Icon name="home" />} title="Tổng quan" />
      <Toast text={error ? error + " (đã chạy giai-doan-10.sql chưa?)" : ""} onClose={() => setError("")} />
      <div className="card !py-3 space-y-2">
        <div className="flex flex-wrap items-end gap-2">
          <label className="block"><span className="field-label">Từ ngày</span>
            <input type="date" className="border px-3 min-h-11 text-base rounded-lg bg-white" value={kx.tu} max={today0} onChange={(e) => setKx({ ...kx, tu: e.target.value })} /></label>
          <label className="block"><span className="field-label">Đến ngày</span>
            <input type="date" className="border px-3 min-h-11 text-base rounded-lg bg-white" value={kx.den} max={today0} onChange={(e) => setKx({ ...kx, den: e.target.value })} /></label>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => doiThang(-1)} className="btn-secondary !px-4" aria-label="Lùi 1 tháng">‹</button>
          <button type="button" onClick={() => chonThang(thisY, Number(today0.slice(5, 7)))} className="btn-secondary text-sm">Tháng này</button>
          <button type="button" onClick={() => chonThang(thisY, Number(today0.slice(5, 7)) - 1)} className="btn-secondary text-sm">Tháng trước</button>
          <button type="button" onClick={() => doiThang(1)} disabled={sauLaTuongLai} className="btn-secondary !px-4 disabled:opacity-40" aria-label="Tiến 1 tháng">›</button>
          {!kxLoi && <span className="text-sm text-slate-600">Đang xem: <b className="text-navy-900">{thang}</b></span>}
        </div>
        {kxLoi && <p className="text-sm text-red-700 font-semibold">{kxLoi}</p>}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {cards.map((c) => {
          const inner = (
            <div className="flex items-center gap-3">
              <span className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${c.tone}`}><Icon name={c.icon} className="w-6 h-6" /></span>
              <div className="min-w-0">
                <div className="text-sm text-slate-500">{c.label}</div>
                <div className={`text-2xl font-bold truncate ${c.loss ? "text-red-700" : "text-navy-900"}`}>{c.value}</div>
                {"sub" in c && c.sub && <div className="text-xs text-slate-500">{c.sub}</div>}
              </div>
            </div>
          );
          if ("href" in c && c.href) return <Link key={c.label} href={c.href} className="card block hover:ring-2 hover:ring-brand-500">{inner}</Link>;
          const ct = (c as { ct: Ct }).ct;
          return (
            <button key={c.label} type="button" onClick={() => setMo(mo === ct ? "" : ct)} className={`bare card block text-left w-full ${mo === ct ? "ring-2 ring-brand-500" : ""}`}>
              {inner}
              <div className="text-sm font-semibold text-brand-700 mt-1 pl-[3.75rem]">{mo === ct ? "▲ Đóng chi tiết" : "▼ Bấm xem từ đâu"}</div>
            </button>
          );
        })}
      </div>
      {mo && !kxLoi && (
        <ChiTietTongQuan key={mo + xem.tu + xem.den} loai={mo}
          tu={mo.endsWith("_ngay") ? today0 : xem.tu} den={mo.endsWith("_ngay") ? today0 : xem.den}
          ky={mo.endsWith("_ngay") ? "hôm nay" : thang} o={mo.endsWith("_ngay") ? oNgay : oKy} onClose={() => setMo("")} />
      )}
      <div className="card">
        <h2 className="font-semibold text-navy-900">Doanh thu và lợi nhuận 6 tháng đến tháng {Number(xem.den.slice(5, 7))}/{xem.den.slice(0, 4)}</h2>
        <BarChart data={months} />
      </div>
      <div className="card overflow-x-auto">
        <h2 className="font-semibold text-navy-900">Chia nhỏ lợi nhuận</h2>
        <p className="text-xs text-slate-500 mb-2">Tính vào ngày/tháng thu tiền của phiếu.</p>
        <table className="tbl">
          <thead><tr><th></th>{coHomNay && <th className="!text-right">Hôm nay</th>}<th className="!text-right">{thang.charAt(0).toUpperCase() + thang.slice(1)}</th></tr></thead>
          <tbody>
            {rows.map(([name, k]) => (
              <tr key={k} className="text-right"><td className="!text-left">{name}</td>{coHomNay && <td>{money(bd[0][k])}</td>}<td>{money(bd[1][k])}</td></tr>
            ))}
            <tr className="text-right font-bold">
              <td className="!text-left">Lợi nhuận</td>
              {bd.map((b, i) => (i === 0 && !coHomNay ? null : <td key={i} className={profitOf(b) < 0 ? "text-red-700" : "text-green-700"}>{money(profitOf(b))}</td>))}
            </tr>
          </tbody>
        </table>
      </div>
      <div className="card">
        <h2 className="font-semibold text-navy-900 mb-2">Phụ tùng sắp hết hàng</h2>
        {low.length === 0 ? <EmptyState icon={<Icon name="box" />} text="Kho đang đủ hàng, chưa có phụ tùng nào sắp hết." /> : (
          <ul className="divide-y">
            {low.map((x) => (
              <li key={x.id} className="py-2 flex justify-between gap-2 text-sm"><span>{x.name}</span><span className="badge bg-red-100 text-red-700 shrink-0">Còn {tonText(Number(x.stock), { ...x, he_so: Number(x.he_so) })}</span></li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

type Ct = "dt_ngay" | "dt" | "vat" | "giam" | "ln_ngay" | "ln" | "cong" | "pt";
type DongPhieu = { id: string; code: number; ngay: string; khach: string; bien: string; dt: number; giam: number; vat: number; von: number;
  vat_tu: number; thue_ngoai: number; khac: number; chi: number; ln: number; dt_cong: number; dt_pt: number; ln_pt: number; phan_cong: number };

/** Khung chi tiết: máy tính hiện ngay dưới lưới thẻ; điện thoại (<640px) là bảng trượt từ dưới lên */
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

/** Chi tiết từng phiếu tạo nên số trên ô. Cùng điều kiện bao_cao_phieu / bao_cao_tach:
 *  phiếu đã hoàn thành, không hủy, theo ngày hoàn thành (paid_at). Chỉ đọc. */
function ChiTietTongQuan({ loai, tu, den, ky, o, onClose }: { loai: Ct; tu: string; den: string; ky: string;
  o: { dt: number; vat: number; giam: number; ln: number; cong?: number; pt?: number; ln_pt?: number; phan_cong?: number }; onClose: () => void }) {
  const [rows, setRows] = useState<DongPhieu[] | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    (async () => {
      const r = await supabase.from("repair_orders").select("id, code, paid_at, customers(name), vehicles(plate), repair_costs(amount, kind, da_huy), repair_items(kind, qty, repair_item_costs(cost_price))")
        .eq("stock_deducted", true).eq("da_huy", false).gte("paid_at", tu).lte("paid_at", den).order("paid_at", { ascending: false }).limit(1000);
      if (r.error) return setErr(r.error.message);
      type O = { id: string; code: number; paid_at: string; customers: { name: string } | null; vehicles: { plate: string } | null;
        repair_costs: { amount: number; kind: string; da_huy: boolean }[]; repair_items: { kind: string; qty: number; repair_item_costs: { cost_price: number } | { cost_price: number }[] | null }[] };
      const ds = r.data as unknown as O[];
      const kq = await Promise.all(ds.map(async (x) => {
        const [t, tc] = await Promise.all([supabase.rpc("tinh_tong_phieu", { p_order: x.id }), supabase.rpc("tach_phieu", { p_order: x.id })]);
        const tt = (t.data as Record<string, number>[] | null)?.[0];
        const tp = (tc.data as Record<string, number>[] | null)?.[0];
        const cp = x.repair_costs.filter((c) => !c.da_huy);
        const sumK = (k: string) => cp.filter((c) => c.kind === k).reduce((s, c) => s + Number(c.amount), 0);
        const von = x.repair_items.filter((i) => i.kind === "part").reduce((s, i) => { const c = i.repair_item_costs; return s + Number(i.qty) * Number((Array.isArray(c) ? c[0]?.cost_price : c?.cost_price) ?? 0); }, 0);
        const dt = Number(tt?.doanh_thu ?? 0), vat_tu = sumK("vat_tu"), thue_ngoai = sumK("thue_ngoai"), khac = sumK("khac");
        return { id: x.id, code: x.code, ngay: x.paid_at, khach: x.customers?.name ?? "", bien: x.vehicles?.plate ?? "", dt, giam: Number(tt?.giam_gia ?? 0), vat: Number(tt?.vat ?? 0), von,
          vat_tu, thue_ngoai, khac, chi: vat_tu + thue_ngoai + khac, ln: dt - von - vat_tu - thue_ngoai - khac,
          dt_cong: Number(tp?.dt_cong ?? 0), dt_pt: Number(tp?.dt_pt ?? 0), ln_pt: Number(tp?.ln_pt ?? 0), phan_cong: Number(tp?.phan_cong ?? 0) };
      }));
      setRows(kq);
    })();
  }, [tu, den]);
  const sum = (k: keyof DongPhieu) => (rows ?? []).reduce((s, x) => s + Number(x[k]), 0);
  const cot: Record<Ct, { tieu: string; chinh: keyof DongPhieu; phu: [string, keyof DongPhieu][]; o?: number }> = {
    dt_ngay: { tieu: "Doanh thu hôm nay từ các phiếu", chinh: "dt", phu: [["Giảm giá", "giam"]], o: o.dt },
    dt: { tieu: `Doanh thu ${ky} từ các phiếu`, chinh: "dt", phu: [["Giảm giá", "giam"]], o: o.dt },
    vat: { tieu: `VAT thu hộ ${ky} theo phiếu`, chinh: "vat", phu: [], o: o.vat },
    giam: { tieu: `Giảm giá ${ky} theo phiếu`, chinh: "giam", phu: [], o: o.giam },
    ln_ngay: { tieu: "Lợi nhuận hôm nay từ các phiếu", chinh: "ln", phu: [["Doanh thu", "dt"], ["Giá vốn phụ tùng", "von"], ["Vật tư tiêu hao", "vat_tu"], ["Thuê ngoài", "thue_ngoai"], ["Chi phí khác", "khac"]], o: o.ln },
    ln: { tieu: `Lợi nhuận ${ky} từ các phiếu`, chinh: "ln", phu: [["Doanh thu", "dt"], ["Giá vốn phụ tùng", "von"], ["Vật tư tiêu hao", "vat_tu"], ["Thuê ngoài", "thue_ngoai"], ["Chi phí khác", "khac"]], o: o.ln },
    cong: { tieu: `Doanh thu công ${ky} theo phiếu`, chinh: "dt_cong", phu: [["Chi phí phiếu", "chi"], ["Còn lại sau chi phí", "phan_cong"]], o: o.cong },
    pt: { tieu: `Doanh thu phụ tùng ${ky} theo phiếu`, chinh: "dt_pt", phu: [["Giá vốn phụ tùng", "von"], ["Lợi nhuận phụ tùng", "ln_pt"]], o: o.pt },
  };
  const c = cot[loai];
  const shown = (rows ?? []).filter((x) => Math.round(Number(x[c.chinh])) !== 0 || c.phu.some(([, k]) => Math.round(Number(x[k])) !== 0));
  const tong = sum(c.chinh);
  return (
    <KhungChiTiet tieuDe={c.tieu} onClose={onClose}>
      <Toast text={err} onClose={() => setErr("")} />
      <p className="text-xs text-slate-500">Chỉ tính phiếu đã hoàn thành, không tính phiếu hủy, theo ngày hoàn thành. Bấm mã phiếu để mở.{(loai === "ln" || loai === "ln_ngay") ? " Lợi nhuận = doanh thu − giá vốn phụ tùng − chi phí phiếu (chưa trừ tiền nhà, lương…)." : ""}</p>
      {!rows ? <LoadingBlock rows={2} /> : shown.length === 0 ? <p className="text-sm text-slate-500">Không có phiếu nào trong kỳ này.</p> : <>
        <ul className="divide-y divide-slate-100">
          {shown.map((x) => (
            <li key={x.id} className="py-2 flex justify-between gap-3 text-sm">
              <div className="min-w-0">
                <div><Link href={`/tiep-nhan/${x.id}`} className="font-semibold text-brand-700 underline">PT{String(x.code).padStart(4, "0")}</Link>
                  <span className="text-slate-500"> · {x.ngay.split("-").reverse().join("/")}{x.bien ? ` · ${x.bien}` : ""}{x.khach ? ` · ${x.khach}` : ""}</span></div>
                {c.phu.length > 0 && <div className="text-slate-500">{c.phu.filter(([, k]) => Math.round(Number(x[k])) !== 0).map(([n, k]) => `${n} ${money(Number(x[k]))}`).join(" · ")}</div>}
              </div>
              <b className={`shrink-0 tabular-nums ${Number(x[c.chinh]) < 0 ? "text-red-700" : "text-navy-900"}`}>{money(Number(x[c.chinh]))}</b>
            </li>
          ))}
        </ul>
        <div className="border-t border-slate-200 pt-2 text-sm space-y-1">
          {c.phu.map(([n, k]) => <div key={k} className="flex justify-between"><span>Cộng {n.toLowerCase()}</span><span className="tabular-nums">{money(sum(k))}</span></div>)}
          <div className="flex justify-between font-bold text-base"><span>Tổng ({shown.length} phiếu)</span><span className={`tabular-nums ${tong < 0 ? "text-red-700" : ""}`}>{money(tong)}</span></div>
          {c.o !== undefined && Math.round(tong) !== Math.round(c.o) && <p className="text-red-700 font-semibold">Lệch với số trên ô: ô {money(c.o)}, bảng {money(tong)}.</p>}
          {(loai === "cong" || loai === "pt") && <Link href="/chia-tien" className="text-brand-700 underline inline-flex items-center min-h-11">Xem chia tiền</Link>}
        </div>
      </>}
    </KhungChiTiet>
  );
}

/** Biểu đồ cột SVG nhẹ: doanh thu (xanh điện) và lợi nhuận (navy). */
function BarChart({ data }: { data: Month[] }) {
  const [sel, setSel] = useState<number | null>(null);
  const W = 360, H = 200, pad = { l: 4, r: 4, t: 18, b: 40 };
  const max = Math.max(1, ...data.flatMap((d) => [d.rev, d.profit]));
  const min = Math.min(0, ...data.map((d) => d.profit));
  const span = max - min || 1;
  const ph = H - pad.t - pad.b;
  const y = (v: number) => pad.t + ph * (1 - (v - min) / span);
  const zero = y(0);
  const slot = (W - pad.l - pad.r) / Math.max(data.length, 1);
  const bw = Math.min(26, slot / 2 - 2);
  const short = (v: number) => (Math.abs(v) >= 1e6 ? (v / 1e6).toFixed(1).replace(/\.0$/, "").replace(".", ",") + "tr" : Math.abs(v) >= 1e3 ? Math.round(v / 1e3) + "k" : String(v));
  if (data.length === 0) return <p className="text-sm text-slate-500 py-6 text-center">Đang tải biểu đồ...</p>;
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label="Biểu đồ cột doanh thu và lợi nhuận 6 tháng gần nhất">
        <line x1={pad.l} x2={W - pad.r} y1={zero} y2={zero} stroke="#cbd5e1" />
        {data.map((d, n) => {
          const cx = pad.l + slot * n + slot / 2;
          const bar = (v: number, x: number, fill: string) => <rect x={x} y={Math.min(y(v), zero)} width={bw} height={Math.max(Math.abs(y(v) - zero), v ? 1 : 0)} rx={3} fill={fill} />;
          const lab = (v: number, x: number, color: string) => (
            <text x={x} y={v < 0 ? y(v) + 10 : y(v) - 3} textAnchor="middle" fontSize="9" fontWeight="600" fill={color}>{short(v)}</text>
          );
          return (
            <g key={d.label} onClick={() => setSel(n)} onMouseEnter={() => setSel(n)} style={{ cursor: "pointer" }}>
              <title>{`${d.label}: doanh thu ${money(d.rev)}, lợi nhuận ${money(d.profit)}`}</title>
              <rect x={pad.l + slot * n} y={0} width={slot} height={H} fill={sel === n ? "#eef4fb" : "transparent"} />
              {bar(d.rev, cx - bw - 1, "#1597f5")}
              {bar(d.profit, cx + 1, d.profit < 0 ? "#dc2626" : "#0f2747")}
              <text x={cx} y={H - 8} textAnchor="middle" fontSize="11" fill="#55657d">{d.label}</text>
              {lab(d.rev, cx - bw / 2 - 1, "#0866b8")}
              {lab(d.profit, cx + bw / 2 + 1, d.profit < 0 ? "#dc2626" : "#0f2747")}
            </g>
          );
        })}
      </svg>
      <p className="text-sm text-center text-slate-600 min-h-[1.5rem]">
        {sel === null ? "Bấm vào một tháng để xem số đầy đủ." : (
          <>{data[sel].label}: doanh thu <b>{money(data[sel].rev)}</b> · lợi nhuận <b className={data[sel].profit < 0 ? "text-red-700" : ""}>{money(data[sel].profit)}</b></>
        )}
      </p>
      <div className="flex gap-4 text-xs text-slate-600 justify-center">
        <span className="flex items-center gap-1"><i className="w-3 h-3 rounded-sm inline-block" style={{ background: "#1597f5" }} />Doanh thu</span>
        <span className="flex items-center gap-1"><i className="w-3 h-3 rounded-sm inline-block" style={{ background: "#0f2747" }} />Lợi nhuận</span>
        <span className="flex items-center gap-1"><i className="w-3 h-3 rounded-sm inline-block" style={{ background: "#dc2626" }} />Lỗ</span>
      </div>
      <div className="overflow-x-auto mt-3 -mx-1">
        <table className="tbl min-w-[560px]">
          <thead><tr><th>Tháng</th><th className="!text-right">Doanh thu</th><th className="!text-right">Giá vốn phụ tùng</th><th className="!text-right">Chi phí khác</th><th className="!text-right">Lợi nhuận</th><th className="!text-right">Tỷ lệ LN</th></tr></thead>
          <tbody>
            {data.map((d) => (
              <tr key={d.label} className="text-right">
                <td className="!text-left">{d.label}</td>
                <td>{money(d.rev)}</td>
                <td>{money(d.parts)}</td>
                <td>{money(d.other)}</td>
                <td className={`font-semibold ${d.profit < 0 ? "text-red-700" : "text-green-700"}`}>{money(d.profit)}</td>
                <td className={d.profit < 0 ? "text-red-700" : ""}>{d.rev > 0 ? (d.profit / d.rev * 100).toFixed(1).replace(".", ",") + "%" : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
