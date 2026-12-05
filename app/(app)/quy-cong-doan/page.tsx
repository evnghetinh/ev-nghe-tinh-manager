"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { EmptyState, Icon, LoadingBlock, PageTitle, Toast } from "@/components/ui";
import { supabase } from "@/lib/supabase";
import { money, digits } from "@/lib/format";
import { squash } from "@/lib/tim";
import { useRole } from "@/lib/role";

// Quỹ công đoàn (giai đoạn 36): sổ riêng, KHÔNG liên quan Sổ quỹ, doanh thu, lợi nhuận, chia tiền.
// so_tien có dấu: thu > 0, chi < 0; dòng hủy (dao_cua) mang số ngược dấu dòng gốc.
type Dong = {
  id: string; seq: number; created_at: string; ngay: string; loai: "thu" | "chi"; so_tien: number; noi_dung: string;
  dao_cua: string | null; ly_do: string | null; created_by_name: string | null;
};

const inp = "w-full border px-3 py-2 bg-white text-base min-h-11";
const pad2 = (n: number) => String(n).padStart(2, "0");
const dmy = (d: string) => d.split("-").reverse().join("/");
const cuoiThang = (d: string) => { const y = Number(d.slice(0, 4)), m = Number(d.slice(5, 7)); return `${d.slice(0, 8)}${pad2(new Date(y, m, 0).getDate())}`; };
const gioGhi = (s: string) => {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date(s)).map((x) => [x.type, x.value]));
  return `${p.hour}:${p.minute} ${p.day}/${p.month}`;
};
const chuaCoBang = (e: { code?: string; message?: string }) =>
  e.code === "42P01" || e.code === "PGRST205" || (/quy_cong_doan/.test(e.message ?? "") && /(does not exist|not find|schema cache)/i.test(e.message ?? ""));

export default function QuyCongDoan() {
  const role = useRole();
  const laChu = role === "chu";
  const today0 = new Date().toLocaleDateString("sv-SE");
  const thisY = Number(today0.slice(0, 4));
  const [kx, setKx] = useState({ tu: today0.slice(0, 8) + "01", den: today0 });
  const kxLoi = !kx.tu || !kx.den ? "Hãy chọn đủ Từ ngày và Đến ngày." : kx.den > today0 ? "Đến ngày không được sau hôm nay." : kx.tu > kx.den ? "Từ ngày phải trước hoặc bằng Đến ngày." : "";

  const [rows, setRows] = useState<Dong[] | null>(null);
  const [thieuBang, setThieuBang] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [q, setQ] = useState("");
  const [form, setForm] = useState<"" | "thu" | "chi">("");
  const [f, setF] = useState({ ngay: today0, tien: "", noiDung: "" });
  const [huy, setHuy] = useState<{ id: string; lyDo: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await supabase.from("quy_cong_doan")
      .select("id, seq, created_at, ngay, loai, so_tien, noi_dung, dao_cua, ly_do, created_by_name")
      .order("ngay", { ascending: false }).order("seq", { ascending: false });
    if (r.error) {
      if (chuaCoBang(r.error)) { setThieuBang(true); setRows([]); return; }
      setError(r.error.message); setRows([]); return;
    }
    setThieuBang(false);
    setRows(((r.data ?? []) as Dong[]).map((x) => ({ ...x, so_tien: Number(x.so_tien) })));
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  const all = useMemo(() => rows ?? [], [rows]);
  const soDu = useMemo(() => all.reduce((a, x) => a + x.so_tien, 0), [all]);
  // id dòng gốc → dòng hủy của nó
  const daoMap = useMemo(() => new Map(all.filter((x) => x.dao_cua).map((x) => [x.dao_cua as string, x])), [all]);
  const goc = useMemo(() => new Map(all.map((x) => [x.id, x])), [all]);

  const trongKhoang = useMemo(() => (kxLoi ? [] : all.filter((x) => x.ngay >= kx.tu && x.ngay <= kx.den)), [all, kx.tu, kx.den, kxLoi]);
  const tongThu = trongKhoang.filter((x) => x.loai === "thu").reduce((a, x) => a + x.so_tien, 0);
  const tongChi = -trongKhoang.filter((x) => x.loai === "chi").reduce((a, x) => a + x.so_tien, 0);
  const qs = squash(q);
  const hien = qs ? trongKhoang.filter((x) => squash(`${x.noi_dung} ${x.ly_do ?? ""} ${x.created_by_name ?? ""} ${daoMap.get(x.id)?.ly_do ?? ""}`).includes(qs)) : trongKhoang;

  // Chọn trọn 1 tháng (giống Tổng quan); tháng hiện tại tính đến hôm nay
  const chonThang = (y: number, m: number) => {
    const d = new Date(y, m - 1, 1);
    const tu = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-01`;
    if (tu > today0) return;
    setKx({ tu, den: cuoiThang(tu) > today0 ? today0 : cuoiThang(tu) });
  };
  const gocKx = kx.tu || today0;
  const doiThang = (n: number) => chonThang(Number(gocKx.slice(0, 4)), Number(gocKx.slice(5, 7)) + n);
  const sauLaTuongLai = new Date(Number(gocKx.slice(0, 4)), Number(gocKx.slice(5, 7)), 1).toLocaleDateString("sv-SE") > today0;
  const tronThang = kx.tu.endsWith("-01") && kx.tu.slice(0, 7) === kx.den.slice(0, 7) && (kx.den === cuoiThang(kx.tu) || kx.den === today0);
  const tenKy = tronThang ? (kx.tu.slice(0, 7) === today0.slice(0, 7) ? "tháng này" : `tháng ${Number(kx.tu.slice(5, 7))}/${kx.tu.slice(0, 4)}`) : `từ ${dmy(kx.tu)} đến ${dmy(kx.den)}`;

  const moForm = (k: "thu" | "chi") => { setError(""); setHuy(null); setF({ ngay: today0, tien: "", noiDung: "" }); setForm(form === k ? "" : k); };

  async function ghi(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    const tien = Number(f.tien);
    if (!(tien > 0)) return setError("Hãy nhập số tiền lớn hơn 0.");
    if (!f.noiDung.trim()) return setError("Hãy ghi nội dung.");
    if (!f.ngay || f.ngay > today0) return setError("Ngày không được sau hôm nay.");
    setBusy(true); setError("");
    const r = await supabase.rpc("quy_cong_doan_ghi", { p_loai: form, p_so_tien: tien, p_noi_dung: f.noiDung.trim(), p_ngay: f.ngay });
    setBusy(false);
    if (r.error) return setError(r.error.message);
    setNotice(`Đã ghi ${form === "thu" ? "thu" : "chi"} ${money(tien)} vào quỹ công đoàn.`);
    setForm("");
    load();
  }

  async function huyDong(e: React.FormEvent) {
    e.preventDefault();
    if (!huy) return;
    if (!huy.lyDo.trim()) return setError("Phải ghi lý do hủy.");
    setBusy(true); setError("");
    const r = await supabase.rpc("quy_cong_doan_huy", { p_id: huy.id, p_ly_do: huy.lyDo.trim() });
    setBusy(false);
    if (r.error) return setError(r.error.message);
    setNotice("Đã hủy dòng (thêm dòng đảo có lý do).");
    setHuy(null);
    load();
  }

  return (
    <div className="space-y-4">
      <PageTitle icon={<Icon name="heart" />} title="Quỹ công đoàn">
        {laChu && !thieuBang && rows && (
          <div className="flex gap-2">
            <button type="button" className="btn-primary min-h-11" onClick={() => moForm("thu")}>+ Thu</button>
            <button type="button" className="btn-danger min-h-11" onClick={() => moForm("chi")}>+ Chi</button>
          </div>
        )}
      </PageTitle>
      <Toast text={error} onClose={() => setError("")} />
      <Toast text={notice} kind="ok" onClose={() => setNotice("")} />

      {rows === null ? <LoadingBlock rows={3} /> : thieuBang ? (
        <EmptyState icon={<Icon name="wallet" />} text="Chưa chạy giai-doan-36.sql. Chủ xưởng dán file này vào Supabase rồi tải lại trang." />
      ) : <>
        <div className="card flex items-center gap-3">
          <span className="w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 bg-emerald-100 text-emerald-700"><Icon name="wallet" className="w-6 h-6" /></span>
          <div className="min-w-0">
            <div className="text-sm text-slate-500">Số dư quỹ hiện tại</div>
            <div className={`text-2xl font-bold break-words ${soDu < 0 ? "text-red-700" : "text-navy-900"}`}>{money(soDu)}</div>
            <div className="text-xs text-slate-500">Tiền quỹ để riêng, không tính vào Sổ quỹ, doanh thu hay chia tiền.</div>
          </div>
        </div>

        {form && laChu && (
          <form onSubmit={ghi} className="card space-y-3">
            <h2 className={`font-bold ${form === "thu" ? "text-green-700" : "text-red-700"}`}>{form === "thu" ? "Ghi thu vào quỹ" : "Ghi chi từ quỹ"}</h2>
            <div className="grid sm:grid-cols-2 gap-3">
              <label className="block"><span className="field-label">Ngày</span>
                <input type="date" className={inp} value={f.ngay} max={today0} onChange={(e) => setF({ ...f, ngay: e.target.value })} /></label>
              <label className="block"><span className="field-label">Số tiền (đ)</span>
                <input inputMode="numeric" className={inp} placeholder="0" value={f.tien ? new Intl.NumberFormat("vi-VN").format(Number(f.tien)) : ""} onChange={(e) => setF({ ...f, tien: digits(e.target.value).slice(0, 15) })} /></label>
              <label className="block sm:col-span-2"><span className="field-label">Nội dung (bắt buộc)</span>
                <input className={inp} value={f.noiDung} onChange={(e) => setF({ ...f, noiDung: e.target.value })} maxLength={500}
                  placeholder={form === "thu" ? "VD: Đóng quỹ tháng 12" : "VD: Thăm ốm anh A"} /></label>
            </div>
            {form === "chi" && Number(f.tien) > soDu && <p className="text-sm text-red-700 font-semibold">Quỹ chỉ còn {money(soDu)}, không đủ chi.</p>}
            <div className="flex gap-2 flex-wrap">
              <button disabled={busy || !f.tien || !f.noiDung.trim() || !f.ngay || f.ngay > today0} className="btn-primary min-h-11 disabled:opacity-50">{busy ? "Đang ghi..." : "Ghi sổ"}</button>
              <button type="button" className="btn-secondary min-h-11" onClick={() => setForm("")}>Đóng</button>
            </div>
          </form>
        )}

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
            {!kxLoi && <span className="text-sm text-slate-600">Đang xem: <b className="text-navy-900">{tenKy}</b></span>}
          </div>
          {kxLoi && <p className="text-sm text-red-700 font-semibold">{kxLoi}</p>}
        </div>

        {!kxLoi && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="card"><div className="text-sm text-slate-500">Tổng thu {tenKy}</div><div className="text-xl font-bold text-green-700 break-words">{money(tongThu)}</div></div>
            <div className="card"><div className="text-sm text-slate-500">Tổng chi {tenKy}</div><div className="text-xl font-bold text-red-700 break-words">{money(tongChi)}</div></div>
            <div className="card"><div className="text-sm text-slate-500">Chênh lệch {tenKy}</div><div className={`text-xl font-bold break-words ${tongThu - tongChi < 0 ? "text-red-700" : "text-navy-900"}`}>{tongThu - tongChi > 0 ? "+" : ""}{money(tongThu - tongChi)}</div></div>
          </div>
        )}

        <div className="card space-y-3">
          <input className={inp} placeholder="Tìm nội dung, lý do..." value={q} onChange={(e) => setQ(e.target.value)} aria-label="Tìm" />
          {hien.length === 0 ? (
            <p className="text-sm text-slate-500 py-4 text-center">{q ? "Không có dòng nào khớp." : "Chưa có thu chi nào trong khoảng này."}</p>
          ) : (
            <ul className="divide-y">
              {hien.map((x) => {
                const biHuy = daoMap.get(x.id);
                const laDao = !!x.dao_cua;
                const g = laDao ? goc.get(x.dao_cua as string) : undefined;
                return (
                  <li key={x.id} className={`py-3 space-y-1 ${biHuy ? "opacity-60" : ""}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap text-sm">
                          <span className="text-slate-600">{dmy(x.ngay)}</span>
                          <span className={`badge ${x.loai === "thu" ? "bg-green-100 text-green-800" : "bg-red-100 text-red-700"}`}>{x.loai === "thu" ? "Thu" : "Chi"}</span>
                          {laDao && <span className="badge bg-slate-200 text-slate-700">Dòng hủy</span>}
                        </div>
                        <div className={`font-medium text-navy-900 break-words ${biHuy ? "line-through" : ""}`}>{x.noi_dung}</div>
                      </div>
                      <div className={`font-bold shrink-0 text-right ${biHuy ? "line-through" : ""} ${x.so_tien > 0 ? "text-green-700" : "text-red-700"}`}>
                        {x.so_tien > 0 ? "+" : "−"}{money(Math.abs(x.so_tien))}
                      </div>
                    </div>
                    {biHuy && <div className="text-sm text-red-700">Đã hủy: {biHuy.ly_do}</div>}
                    {laDao && <div className="text-sm text-slate-700">Lý do hủy: {x.ly_do}{g && g.ngay !== x.ngay ? ` · dòng gốc ngày ${dmy(g.ngay)}` : ""}</div>}
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-xs text-slate-500">ghi bởi {x.created_by_name || "—"} lúc {gioGhi(x.created_at)}</span>
                      {laChu && !laDao && !biHuy && huy?.id !== x.id && (
                        <button type="button" className="btn-secondary min-h-11 text-sm text-red-700" onClick={() => { setForm(""); setError(""); setHuy({ id: x.id, lyDo: "" }); }}>Hủy dòng</button>
                      )}
                    </div>
                    {laChu && huy?.id === x.id && (
                      <form onSubmit={huyDong} className="rounded-xl bg-red-50 p-3 space-y-2">
                        <p className="text-sm text-red-800">Hủy dòng này sẽ thêm một dòng đảo ngược số tiền (dòng gốc vẫn giữ để đối chiếu).</p>
                        <label className="block"><span className="field-label">Lý do hủy (bắt buộc)</span>
                          <input className={inp} value={huy.lyDo} onChange={(e) => setHuy({ ...huy, lyDo: e.target.value })} maxLength={500} autoFocus /></label>
                        <div className="flex gap-2 flex-wrap">
                          <button disabled={busy || !huy.lyDo.trim()} className="btn-danger min-h-11 disabled:opacity-50">{busy ? "Đang hủy..." : "Xác nhận hủy"}</button>
                          <button type="button" className="btn-secondary min-h-11" onClick={() => setHuy(null)}>Thôi</button>
                        </div>
                      </form>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {!laChu && <p className="text-xs text-slate-500">Chỉ Chủ xưởng ghi thu chi. Bạn đang xem.</p>}
        </div>
      </>}
    </div>
  );
}
