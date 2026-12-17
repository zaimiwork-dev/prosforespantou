'use client';

// Admin «Αναφορές» tab — what shoppers reported with «Λάθος τιμή ή στοιχείο;
// Πες μας» in the app (api/v1/reports, owner 2026-12-02). Open first; «Έγινε»
// once checked (and the price fixed, if it was wrong).

import { useState, useEffect, useCallback } from "react";
import { listPriceReports, resolvePriceReport } from "@/actions/admin/price-reports";
import { SUPERMARKETS } from "@/lib/constants";
import { formatPrice } from "@/lib/format-price";

const MUTED = "#707680";
const REASON = {
  price: "Η τιμή είναι λάθος",
  ended: "Η προσφορά έχει λήξει",
  details: "Λάθος φωτογραφία ή όνομα",
  other: "Κάτι άλλο",
};

const chainName = (id) => SUPERMARKETS.find((s) => s.id === id)?.name ?? id ?? "";
const when = (iso) => new Date(iso).toLocaleString("el-GR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

export default function AdminReports({ showMsg }) {
  const [open, setOpen] = useState(true);
  const [data, setData] = useState({ reports: [], open: 0 });
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await listPriceReports({ open });
    setLoading(false);
    if (res.success) setData({ reports: res.reports, open: res.open });
    else showMsg?.(res.error ?? "Σφάλμα", "err");
  }, [open, showMsg]);

  // load() sets its own loading flag, so it runs from a timer rather than
  // synchronously inside the effect (react-hooks/set-state-in-effect).
  useEffect(() => {
    const t = setTimeout(load, 0);
    return () => clearTimeout(t);
  }, [load]);

  const mark = async (id, resolved) => {
    const res = await resolvePriceReport({ id, resolved });
    if (res.success) load();
    else showMsg?.(res.error ?? "Σφάλμα", "err");
  };

  const link = (r) => (r.discountId ? `/offer/${r.discountId}` : r.chain && r.itemCode ? `/item/${r.chain}/${encodeURIComponent(r.itemCode)}` : null);

  return (
    <div>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 16 }}>
        <button onClick={() => setOpen(true)} style={{ background: open ? "#1c1e24" : "#fff", color: open ? "#fff" : MUTED, border: "1px solid #ddd", borderRadius: 8, padding: "6px 12px", cursor: "pointer", fontWeight: 700, fontSize: 12 }}>Ανοιχτές ({data.open})</button>
        <button onClick={() => setOpen(false)} style={{ background: !open ? "#1c1e24" : "#fff", color: !open ? "#fff" : MUTED, border: "1px solid #ddd", borderRadius: 8, padding: "6px 12px", cursor: "pointer", fontWeight: 700, fontSize: 12 }}>Όλες</button>
        <button onClick={load} style={{ marginLeft: "auto", background: "#fff", border: "1px solid #ddd", borderRadius: 8, padding: "6px 12px", cursor: "pointer", fontWeight: 700, fontSize: 11 }}>{loading ? "…" : "RELOAD"}</button>
      </div>
      {data.reports.length === 0 ? (
        <p style={{ color: MUTED, fontSize: 13 }}>{open ? "Καμία ανοιχτή αναφορά." : "Καμία αναφορά ακόμα."}</p>
      ) : (
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead>
            <tr style={{ textAlign: "left", color: MUTED, fontSize: 11 }}>
              <th style={{ padding: 8 }}>Πότε</th><th style={{ padding: 8 }}>Κατάστημα</th><th style={{ padding: 8 }}>Προϊόν</th>
              <th style={{ padding: 8 }}>Τιμή που είδε</th><th style={{ padding: 8 }}>Τι λέει</th><th style={{ padding: 8 }} />
            </tr>
          </thead>
          <tbody>
            {data.reports.map((r) => (
              <tr key={r.id} style={{ borderTop: "1px solid #eee", opacity: r.resolvedAt ? 0.55 : 1 }}>
                <td style={{ padding: 8, whiteSpace: "nowrap" }}>{when(r.createdAt)}</td>
                <td style={{ padding: 8 }}>{chainName(r.chain)}</td>
                <td style={{ padding: 8 }}>
                  {link(r) ? <a href={link(r)} target="_blank" rel="noreferrer" style={{ color: "#009de0" }}>{r.productName ?? r.itemCode}</a> : (r.productName ?? "—")}
                </td>
                <td style={{ padding: 8 }}>{r.shownPrice != null ? formatPrice(r.shownPrice) : "—"}</td>
                <td style={{ padding: 8 }}>
                  <b>{REASON[r.reason] ?? r.reason}</b>
                  {r.note ? <div style={{ color: MUTED, marginTop: 2 }}>«{r.note}»</div> : null}
                </td>
                <td style={{ padding: 8, textAlign: "right" }}>
                  <button onClick={() => mark(r.id, !r.resolvedAt)} style={{ background: r.resolvedAt ? "#fff" : "#2d6a4f", color: r.resolvedAt ? MUTED : "#fff", border: "1px solid #ddd", borderRadius: 8, padding: "6px 10px", cursor: "pointer", fontWeight: 700, fontSize: 11 }}>
                    {r.resolvedAt ? "Ξανά ανοιχτή" : "Έγινε"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
