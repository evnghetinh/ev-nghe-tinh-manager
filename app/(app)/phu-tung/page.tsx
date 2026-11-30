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
