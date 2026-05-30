import { useState, useEffect, useRef } from "react";

const PRICES = { "10ml": 25, "30ml": 45, "50ml": 70 };
const SIZES = ["10ml", "30ml", "50ml"];
const STORAGE_KEY = "solaze_v4";
const fmt = (n) => `RM ${Number(n).toFixed(2)}`;

function load() {
  try { const r = localStorage.getItem(STORAGE_KEY); if (r) return JSON.parse(r); } catch {}
  return null;
}

const SAMPLE = [
  { id: 1, name: "Sample Scent 1", stock: { "10ml": 5, "30ml": 3, "50ml": 2 } },
  { id: 2, name: "Sample Scent 2", stock: { "10ml": 0, "30ml": 6, "50ml": 4 } },
  { id: 3, name: "Sample Scent 3", stock: { "10ml": 8, "30ml": 1, "50ml": 0 } },
];

function newScent() {
  return { id: Date.now() + Math.random(), name: "", stock: { "10ml": 0, "30ml": 0, "50ml": 0 }, _new: true };
}

export default function App() {
  const saved = load();
  const [scents, setScents] = useState(saved?.scents || SAMPLE);
  const [sales, setSales] = useState(saved?.sales || []);
  const [tab, setTab] = useState("inventory");
  const [toast, setToast] = useState(null);
  const [editMode, setEditMode] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(null); // id to confirm delete
  const newRowRef = useRef(null);

  const [onlineQtys, setOnlineQtys] = useState(saved?.onlineQtys || {});
  const [onlineNote, setOnlineNote] = useState(saved?.onlineNote || "");
  const [cashQtys, setCashQtys] = useState(saved?.cashQtys || {});
  const [cashNote, setCashNote] = useState(saved?.cashNote || "");
  const [saleTab, setSaleTab] = useState("online"); // which sub-tab is active

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ scents, sales, onlineQtys, onlineNote, cashQtys, cashNote })); } catch {}
  }, [scents, sales, onlineQtys, onlineNote, cashQtys, cashNote]);

  const notify = (msg, err) => { setToast({ msg, err }); setTimeout(() => setToast(null), 2800); };

  // Debug: check localStorage is working
  const testLocalStorage = () => {
    try {
      localStorage.setItem("_test", "ok");
      const val = localStorage.getItem("_test");
      localStorage.removeItem("_test");
      return val === "ok";
    } catch { return false; }
  };
  const hasStorage = testLocalStorage();

  // Export data as backup
  const exportData = () => {
    const data = { scents, sales, onlineQtys, onlineNote, cashQtys, cashNote };
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `solaze-backup-${new Date().toISOString().split("T")[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify("Backup downloaded");
  };

  // ── Inventory edit helpers ──
  const updateName = (id, val) => setScents(p => p.map(s => s.id === id ? { ...s, name: val } : s));
  const updateStock = (id, size, val) => {
    const n = Math.max(0, parseInt(val) || 0);
    setScents(p => p.map(s => s.id === id ? { ...s, stock: { ...s.stock, [size]: n } } : s));
  };
  const addRow = () => {
    const s = newScent();
    setScents(p => [...p, s]);
    setEditMode(true);
    setTimeout(() => newRowRef.current?.focus(), 80);
  };
  const deleteRow = (id) => {
    setScents(p => p.filter(s => s.id !== id));
    setDeleteConfirm(null);
    notify("Scent removed");
  };
  const duplicateRow = (scent) => {
    const copy = { ...scent, id: Date.now() + Math.random(), name: scent.name + " (copy)", stock: { ...scent.stock } };
    setScents(p => {
      const idx = p.findIndex(s => s.id === scent.id);
      const next = [...p];
      next.splice(idx + 1, 0, copy);
      return next;
    });
    notify("Row duplicated");
  };
  const clearStock = (id) => setScents(p => p.map(s => s.id === id ? { ...s, stock: { "10ml": 0, "30ml": 0, "50ml": 0 } } : s));
  const adjustStock = (id, size, delta) => {
    setScents(p => p.map(s => s.id === id ? { ...s, stock: { ...s.stock, [size]: Math.max(0, s.stock[size] + delta) } } : s));
  };

  // ── Sale helpers — separate for online and cash ──
  const getQty = (method, scentId, size) => {
    const qtys = method === "online" ? onlineQtys : cashQtys;
    return qtys[scentId]?.[size] ?? "";
  };
  const setQty = (method, scentId, size, val) => {
    if (method === "online") setOnlineQtys(prev => ({ ...prev, [scentId]: { ...prev[scentId], [size]: val } }));
    else setCashQtys(prev => ({ ...prev, [scentId]: { ...prev[scentId], [size]: val } }));
  };
  const getSaleTotals = (method) => SIZES.map(sz => {
    let units = 0, amount = 0;
    scents.forEach(sc => { const q = Number(getQty(method, sc.id, sz)) || 0; units += q; amount += q * PRICES[sz]; });
    return { sz, units, amount };
  });
  const getGrandTotal = (method) => getSaleTotals(method).reduce((s, t) => s + t.amount, 0);
  const hasAnySale = (method) => getSaleTotals(method).some(t => t.units > 0);

  const recordSales = (method) => {
    const qtys = method === "online" ? onlineQtys : cashQtys;
    const note = method === "online" ? onlineNote : cashNote;
    let errors = [], newSalesList = [], updatedScents = [...scents];
    scents.forEach(sc => {
      SIZES.forEach(sz => {
        const qty = Number(qtys[sc.id]?.[sz]) || 0;
        if (qty <= 0) return;
        const stock = updatedScents.find(s => s.id === sc.id).stock[sz];
        if (stock < qty) { errors.push(`${sc.name} ${sz}: only ${stock} in stock`); return; }
        updatedScents = updatedScents.map(s => s.id === sc.id ? { ...s, stock: { ...s.stock, [sz]: s.stock[sz] - qty } } : s);
        newSalesList.push({ id: Date.now() + Math.random(), scentId: sc.id, scentName: sc.name, size: sz, qty, price: PRICES[sz], total: PRICES[sz] * qty, method, note, date: new Date().toISOString() });
      });
    });
    if (errors.length > 0) { notify(errors[0], true); return; }
    if (newSalesList.length === 0) { notify("Enter at least one quantity", true); return; }
    setSales(p => [...newSalesList.reverse(), ...p]);
    setScents(updatedScents);
    if (method === "online") { setOnlineQtys({}); setOnlineNote(""); }
    else { setCashQtys({}); setCashNote(""); }
    notify(`${newSalesList.length} ${method} sale${newSalesList.length > 1 ? "s" : ""} recorded — ${fmt(getGrandTotal(method))}`);
  };

  const deleteSale = (id) => {
    const s = sales.find(x => x.id === id); if (!s) return;
    setSales(p => p.filter(x => x.id !== id));
    setScents(p => p.map(sc => sc.id === s.scentId ? { ...sc, stock: { ...sc.stock, [s.size]: sc.stock[s.size] + s.qty } } : sc));
    notify("Sale removed, stock restored");
  };

  const totalRev = sales.reduce((s, t) => s + t.total, 0);
  const cashRev = sales.filter(t => t.method === "cash").reduce((s, t) => s + t.total, 0);
  const onlineRev = sales.filter(t => t.method === "online").reduce((s, t) => s + t.total, 0);
  const unitsSold = sales.reduce((s, t) => s + t.qty, 0);

  const tabs = [
    { id: "inventory", label: "Inventory" },
    { id: "sales", label: "Record Sale" },
    { id: "summary", label: "Summary" },
    { id: "history", label: "History" },
  ];

  const inp = { background: "#fff", border: "1.5px solid #c8b99a", borderRadius: "4px", padding: "8px 10px", fontSize: "14px", fontFamily: "'Jost', sans-serif", color: "#1a1208", outline: "none", width: "100%" };
  const lbl = { fontSize: "11px", fontWeight: "600", letterSpacing: "0.12em", textTransform: "uppercase", color: "#7a6a50", display: "block", marginBottom: "6px", fontFamily: "'Jost', sans-serif" };

  return (
    <div style={{ minHeight: "100vh", background: "#f2ead8", color: "#1a1208" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=Libre+Baskerville:ital,wght@0,400;0,700;1,400&family=Jost:wght@300;400;500;600&display=swap');
        * { box-sizing: border-box; margin: 0; padding: 0; }
        ::-webkit-scrollbar { width: 5px; } ::-webkit-scrollbar-track { background: #ede4ce; } ::-webkit-scrollbar-thumb { background: #c8b99a; border-radius: 3px; }
        button { cursor: pointer; font-family: 'Jost', sans-serif; }
        input { font-family: 'Jost', sans-serif; }
        input:focus { border-color: #1a1208 !important; outline: none; }
        .serif { font-family: 'Libre Baskerville', Georgia, serif; }

        .btn-dark { background: #1a1208; color: #f2ead8; border: none; padding: 10px 24px; font-size: 12px; font-weight: 600; letter-spacing: 0.14em; text-transform: uppercase; border-radius: 3px; transition: background 0.2s; }
        .btn-dark:hover { background: #2e2210; }
        .btn-dark:disabled { opacity: 0.4; cursor: not-allowed; }
        .btn-outline { background: transparent; color: #1a1208; border: 1.5px solid #1a1208; padding: 8px 20px; font-size: 12px; font-weight: 600; letter-spacing: 0.12em; text-transform: uppercase; border-radius: 3px; transition: all 0.2s; }
        .btn-outline:hover { background: #1a120812; }
        .btn-green { background: #2a5a2a; color: #fff; border: none; padding: 10px 24px; font-size: 12px; font-weight: 600; letter-spacing: 0.14em; text-transform: uppercase; border-radius: 3px; transition: background 0.2s; }
        .btn-green:hover { background: #3a7a3a; }
        .btn-sm { padding: 6px 14px !important; font-size: 11px !important; }
        .btn-icon { background: none; border: 1.5px solid #ddd0b3; color: #7a6a50; width: 30px; height: 30px; border-radius: 4px; display: flex; align-items: center; justify-content: center; font-size: 15px; transition: all 0.15s; flex-shrink: 0; }
        .btn-icon:hover { border-color: #9a8a6a; color: #1a1208; background: #ede4ce; }
        .btn-icon.danger:hover { border-color: #c03030; color: #c03030; background: #fdeaea; }
        .btn-icon.dup:hover { border-color: #2a5a2a; color: #2a5a2a; background: #e8f2e8; }

        .tab-btn { background: none; border: none; padding: 13px 20px; font-size: 12px; font-weight: 600; letter-spacing: 0.12em; text-transform: uppercase; color: #7a6a50; border-bottom: 2.5px solid transparent; transition: all 0.2s; }
        .tab-btn.active { color: #f2ead8; border-bottom-color: #c8a050; }
        .tab-btn:hover:not(.active) { color: #c8b89a; }

        .card { background: #faf5ea; border: 1px solid #ddd0b3; border-radius: 6px; overflow: hidden; }
        .tbl-head { background: #ede4ce; border-bottom: 2px solid #c8b99a; }
        .tbl-head-cell { font-family: 'Jost', sans-serif; font-size: 11px; font-weight: 700; letter-spacing: 0.18em; text-transform: uppercase; color: #5a4a30; padding: 12px 14px; }
        .tbl-row { border-bottom: 1px solid #ede4ce; transition: background 0.12s; }
        .tbl-row:last-child { border-bottom: none; }
        .tbl-row:hover { background: #f5eedb; }
        .tbl-row.editing { background: #fffdf5; }
        .tbl-cell { padding: 10px 14px; vertical-align: middle; font-family: 'Jost', sans-serif; font-size: 14px; }

        /* inline editable name cell */
        .name-input { border: none; background: transparent; font-family: 'Libre Baskerville', serif; font-style: italic; font-size: 15px; color: #1a1208; width: 100%; padding: 4px 6px; border-radius: 3px; transition: background 0.15s, border 0.15s; border: 1.5px solid transparent; }
        .name-input:hover { background: #ede4ce55; border-color: #c8b99a; }
        .name-input:focus { background: #fff; border-color: #1a1208 !important; outline: none; }
        .name-input.placeholder { color: #b0a080; font-style: italic; }

        /* stock spinner cell */
        .stock-cell { display: flex; align-items: center; justify-content: center; gap: 5px; }
        .spin-btn { background: #ede4ce; border: 1px solid #c8b99a; color: #5a4a30; width: 26px; height: 26px; border-radius: 3px; font-size: 16px; font-weight: 600; display: flex; align-items: center; justify-content: center; transition: all 0.15s; flex-shrink: 0; line-height: 1; }
        .spin-btn:hover { background: #c8b99a; color: #1a1208; }
        .stock-num-input { width: 46px; text-align: center; border: 1.5px solid #c8b99a; border-radius: 3px; padding: 4px 2px; font-size: 14px; font-weight: 700; background: #fff; color: #1a1208; -moz-appearance: textfield; }
        .stock-num-input::-webkit-inner-spin-button, .stock-num-input::-webkit-outer-spin-button { -webkit-appearance: none; }
        .stock-num-input:focus { border-color: #1a1208 !important; }
        .stock-num-input.zero { color: #c03030; border-color: #e8b0b0; }
        .stock-num-input.low { color: #b05020; border-color: #e8c090; }
        .stock-num-input.good { color: #2a5a2a; }

        /* action bar */
        .action-bar { display: flex; gap: 8px; align-items: center; justify-content: center; flex-wrap: nowrap; }

        /* context menu style tooltip */
        .row-menu { position: absolute; right: 0; top: 36px; background: #faf5ea; border: 1px solid #ddd0b3; border-radius: 6px; box-shadow: 0 4px 16px rgba(26,18,8,0.15); z-index: 50; min-width: 160px; overflow: hidden; }
        .row-menu-item { display: flex; align-items: center; gap: 10px; padding: 11px 16px; font-family: 'Jost', sans-serif; font-size: 13px; color: #1a1208; background: none; border: none; width: 100%; text-align: left; transition: background 0.15s; }
        .row-menu-item:hover { background: #ede4ce; }
        .row-menu-item.red { color: #c03030; }
        .row-menu-item.red:hover { background: #fdeaea; }

        /* delete confirm */
        .confirm-row { background: #fdeaea !important; border-left: 3px solid #c03030; }

        /* totals */
        .totals-row { background: #1a1208; }
        .totals-cell { font-family: 'Jost', sans-serif; font-size: 13px; font-weight: 600; padding: 14px; color: #f2ead8; }

        /* history */
        .hist-row { display: grid; grid-template-columns: 2fr 70px 50px 100px 90px 90px 56px; border-bottom: 1px solid #ede4ce; transition: background 0.12s; }
        .hist-row:hover { background: #f5eedb; }
        .hist-row:last-child { border-bottom: none; }
        .hist-cell { font-family: 'Jost', sans-serif; font-size: 13px; padding: 12px 14px; display: flex; align-items: center; }

        .badge-cash { background: #e8f2e8; border: 1px solid #a8c8a8; color: #2a5a2a; font-size: 11px; font-weight: 600; padding: 3px 10px; border-radius: 20px; }
        .badge-online { background: #e8eef8; border: 1px solid #a8b8d8; color: #1a2a5a; font-size: 11px; font-weight: 600; padding: 3px 10px; border-radius: 20px; }
        .method-chip { border: 1.5px solid #c8b99a; background: #fff; color: #5a4a30; padding: 8px 22px; font-size: 12px; font-weight: 600; letter-spacing: 0.08em; text-transform: capitalize; border-radius: 4px; transition: all 0.15s; }
        .method-chip.sel { border-color: #1a1208; background: #1a1208; color: #f2ead8; }
        .qty-input { width: 66px; background: #fff; border: 1.5px solid #c8b99a; border-radius: 4px; padding: 7px 8px; font-size: 14px; text-align: center; color: #1a1208; outline: none; transition: border-color 0.2s; -moz-appearance: textfield; }
        .qty-input::-webkit-inner-spin-button, .qty-input::-webkit-outer-spin-button { -webkit-appearance: none; }
        .qty-input:focus { border-color: #1a1208; }
        .subtotal-txt { font-size: 11px; color: #7a6a50; margin-top: 3px; min-height: 15px; text-align: center; }

        .stat-box { background: #faf5ea; border: 1px solid #ddd0b3; border-radius: 6px; padding: 20px 22px; }
        .stat-big { font-family: 'Libre Baskerville', serif; font-size: 1.7rem; font-weight: 400; color: #1a1208; line-height: 1; }
        .stat-lbl { font-family: 'Jost', sans-serif; font-size: 10px; font-weight: 600; letter-spacing: 0.18em; text-transform: uppercase; color: #9a8a6a; margin-top: 7px; }

        .modal-bg { position: fixed; inset: 0; background: rgba(26,18,8,0.5); z-index: 200; display: flex; align-items: center; justify-content: center; padding: 20px; backdrop-filter: blur(3px); }
        .modal { background: #faf5ea; border: 1px solid #ddd0b3; border-radius: 8px; padding: 32px; width: 100%; max-width: 380px; }

        .toast { position: fixed; bottom: 28px; right: 28px; z-index: 999; background: #1a1208; color: #f2ead8; padding: 13px 22px; font-family: 'Jost', sans-serif; font-size: 13px; border-radius: 4px; animation: up 0.3s ease; }
        .toast.err { background: #6a1a1a; }
        @keyframes up { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }

        .add-row-btn { width: 100%; background: none; border: none; border-top: 1px dashed #c8b99a; padding: 13px; font-family: 'Jost', sans-serif; font-size: 12px; font-weight: 600; letter-spacing: 0.15em; text-transform: uppercase; color: #9a8a6a; display: flex; align-items: center; justify-content: center; gap: 8px; transition: all 0.2s; }
        .add-row-btn:hover { background: #f5eedb; color: #1a1208; }

        .edit-banner { background: #fffbe6; border: 1px solid #e8d080; border-radius: 4px; padding: 10px 16px; font-family: 'Jost', sans-serif; font-size: 12px; color: #6a5a10; display: flex; align-items: center; gap: 8px; margin-bottom: 16px; }

        @media (max-width: 640px) {
          .spin-btn { width: 22px; height: 22px; font-size: 13px; }
          .stock-num-input { width: 38px; font-size: 13px; }
          .tbl-head-cell { padding: 10px 8px; }
          .tbl-cell { padding: 10px 8px; }
        }
      `}</style>

      {/* HEADER */}
      <div style={{ background: "#1a1208", borderBottom: !hasStorage ? "2px solid #c03030" : "none" }}>
        <div style={{ maxWidth: "980px", margin: "0 auto", padding: "20px 24px 0" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "16px" }}>
            <div>
              <div className="serif" style={{ fontSize: "1.5rem", fontStyle: "italic", color: "#f2ead8", letterSpacing: "0.08em" }}>Solazé</div>
              <div style={{ fontFamily: "'Jost', sans-serif", fontSize: "9px", letterSpacing: "0.3em", textTransform: "uppercase", color: "#6a5a3a", marginTop: "2px" }}>
                Inventory & Sales
                {!hasStorage && <span style={{ marginLeft: "12px", color: "#c03030", fontWeight: "600" }}>⚠ Storage not working</span>}
                {hasStorage && <span style={{ marginLeft: "12px", color: "#2a7a2a", fontWeight: "600" }}>✓ Data saving</span>}
              </div>
            </div>
            <div style={{ display: "flex", gap: "20px" }}>
              {SIZES.map(sz => (
                <div key={sz} style={{ textAlign: "center" }}>
                  <div style={{ fontFamily: "'Jost', sans-serif", fontSize: "11px", fontWeight: 600, color: "#c8a050" }}>{sz}</div>
                  <div style={{ fontFamily: "'Jost', sans-serif", fontSize: "12px", color: "#9a8a6a", marginTop: "2px" }}>{fmt(PRICES[sz])}</div>
                </div>
              ))}
              <button onClick={exportData} style={{ background: "none", border: "1px solid #3a3a2a", color: "#9a8a6a", padding: "6px 12px", borderRadius: "3px", fontFamily: "'Jost', sans-serif", fontSize: "10px", fontWeight: "600", letterSpacing: "0.1em", textTransform: "uppercase", cursor: "pointer", transition: "all 0.2s" }} 
                onMouseEnter={e => { e.currentTarget.borderColor = "#c8b99a"; e.currentTarget.color = "#c8b99a"; }}
                onMouseLeave={e => { e.currentTarget.borderColor = "#3a3a2a"; e.currentTarget.color = "#9a8a6a"; }}>
                📥 Backup
              </button>
            </div>
          </div>
          <div style={{ display: "flex" }}>
            {tabs.map(t => (
              <button key={t.id} className={`tab-btn ${tab === t.id ? "active" : ""}`} onClick={() => setTab(t.id)}>{t.label}</button>
            ))}
          </div>
        </div>
      </div>

      <div style={{ maxWidth: "980px", margin: "0 auto", padding: "28px 24px" }}>

        {!hasStorage && (
          <div style={{ background: "#6a1a1a", border: "1px solid #c03030", borderRadius: "4px", padding: "14px 18px", marginBottom: "20px", display: "flex", alignItems: "center", gap: "12px" }}>
            <span style={{ fontSize: "20px" }}>⚠</span>
            <div>
              <div style={{ fontFamily: "'Jost', sans-serif", fontWeight: "700", color: "#f2ead8", fontSize: "13px", marginBottom: "3px" }}>Storage not working</div>
              <div style={{ fontFamily: "'Jost', sans-serif", color: "#e8c0c0", fontSize: "12px" }}>
                Your browser isn't saving data. Check if you're in private mode, or download a backup below. Refresh the page to try again.
              </div>
            </div>
          </div>
        )}

        {/* ══ INVENTORY ══ */}
        {tab === "inventory" && (
          <div>
            {/* Top bar */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "16px", flexWrap: "wrap", gap: "10px" }}>
              <h2 className="serif" style={{ fontSize: "1.3rem", fontStyle: "italic", fontWeight: 400 }}>
                Your Scents
                <span style={{ fontFamily: "'Jost', sans-serif", fontSize: "12px", fontStyle: "normal", color: "#9a8a6a", marginLeft: "12px", fontWeight: 400 }}>{scents.length} scents</span>
              </h2>
              <div style={{ display: "flex", gap: "8px" }}>
                {!editMode ? (
                  <>
                    <button className="btn-outline btn-sm" onClick={() => setEditMode(true)}>✏ Edit Mode</button>
                    <button className="btn-dark btn-sm" onClick={addRow}>+ Add Scent</button>
                  </>
                ) : (
                  <>
                    <button className="btn-dark btn-sm" onClick={addRow}>+ Add Row</button>
                    <button className="btn-green btn-sm" onClick={() => setEditMode(false)}>✓ Done Editing</button>
                  </>
                )}
              </div>
            </div>

            {editMode && (
              <div className="edit-banner">
                <span>✏</span>
                <span>Edit mode is on — click any name or number to edit directly. Use +/− to adjust stock. Changes save automatically.</span>
              </div>
            )}

            <div className="card" style={{ overflowX: "auto" }}>
              {/* Header */}
              <div className="tbl-head" style={{ display: "grid", gridTemplateColumns: editMode ? "2fr 160px 160px 160px 130px" : "2fr 140px 140px 140px 130px", minWidth: "600px" }}>
                <div className="tbl-head-cell">Scent Name</div>
                {SIZES.map(sz => (
                  <div key={sz} className="tbl-head-cell" style={{ textAlign: "center" }}>
                    <div>{sz}</div>
                    <div style={{ fontSize: "10px", fontWeight: 400, color: "#8a7a5a", marginTop: "2px" }}>{fmt(PRICES[sz])} ea</div>
                  </div>
                ))}
                <div className="tbl-head-cell" style={{ textAlign: "center" }}>Actions</div>
              </div>

              {scents.length === 0 && (
                <div style={{ padding: "40px", textAlign: "center", fontFamily: "'Jost', sans-serif", color: "#b0a080", fontSize: "13px" }}>
                  No scents yet — click <strong>+ Add Scent</strong> to get started
                </div>
              )}

              {scents.map((s, idx) => (
                <div key={s.id}
                  className={`tbl-row ${deleteConfirm === s.id ? "confirm-row" : editMode ? "editing" : ""}`}
                  style={{ display: "grid", gridTemplateColumns: editMode ? "2fr 160px 160px 160px 130px" : "2fr 140px 140px 140px 130px", minWidth: "600px", position: "relative" }}>

                  {/* Name */}
                  <div className="tbl-cell" style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <span style={{ fontFamily: "'Jost', sans-serif", fontSize: "11px", color: "#c8b99a", minWidth: "18px" }}>{idx + 1}</span>
                    {editMode ? (
                      <input
                        ref={s._new ? newRowRef : null}
                        className="name-input"
                        value={s.name}
                        placeholder="Enter scent name..."
                        onChange={e => updateName(s.id, e.target.value)}
                        onKeyDown={e => e.key === "Enter" && addRow()}
                      />
                    ) : (
                      <span className="serif" style={{ fontStyle: "italic", fontSize: "15px" }}>
                        {s.name || <span style={{ color: "#b0a080", fontStyle: "italic" }}>Unnamed scent</span>}
                      </span>
                    )}
                  </div>

                  {/* Stock per size */}
                  {SIZES.map(sz => {
                    const qty = s.stock[sz];
                    return (
                      <div key={sz} className="tbl-cell">
                        {editMode ? (
                          <div className="stock-cell">
                            <button className="spin-btn" onClick={() => adjustStock(s.id, sz, -1)}>−</button>
                            <input
                              type="number"
                              className={`stock-num-input ${qty === 0 ? "zero" : qty <= 3 ? "low" : "good"}`}
                              value={qty}
                              min="0"
                              onChange={e => updateStock(s.id, sz, e.target.value)}
                            />
                            <button className="spin-btn" onClick={() => adjustStock(s.id, sz, 1)}>+</button>
                          </div>
                        ) : (
                          <div style={{ textAlign: "center" }}>
                            <span style={{ fontWeight: 700, fontSize: "18px", color: qty === 0 ? "#c03030" : qty <= 3 ? "#b05020" : "#2a5a2a" }}>{qty}</span>
                            {qty === 0 && <div style={{ fontFamily: "'Jost', sans-serif", fontSize: "10px", color: "#c03030", marginTop: "2px" }}>Out of stock</div>}
                            {qty > 0 && qty <= 3 && <div style={{ fontFamily: "'Jost', sans-serif", fontSize: "10px", color: "#b05020", marginTop: "2px" }}>Low</div>}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {/* Actions */}
                  <div className="tbl-cell">
                    {deleteConfirm === s.id ? (
                      <div style={{ display: "flex", flexDirection: "column", gap: "5px", alignItems: "center" }}>
                        <div style={{ fontFamily: "'Jost', sans-serif", fontSize: "10px", color: "#c03030", fontWeight: 600, textAlign: "center" }}>Delete?</div>
                        <div style={{ display: "flex", gap: "5px" }}>
                          <button className="btn-dark btn-sm" style={{ background: "#c03030", padding: "5px 12px", fontSize: "11px" }} onClick={() => deleteRow(s.id)}>Yes</button>
                          <button className="btn-outline btn-sm" style={{ padding: "5px 10px", fontSize: "11px" }} onClick={() => setDeleteConfirm(null)}>No</button>
                        </div>
                      </div>
                    ) : (
                      <div className="action-bar">
                        {editMode && (
                          <button className="btn-icon dup" title="Duplicate row" onClick={() => duplicateRow(s)}>⧉</button>
                        )}
                        {editMode && (
                          <button className="btn-icon" title="Clear stock to zero" onClick={() => clearStock(s.id)}>↺</button>
                        )}
                        <button
                          className="btn-icon danger"
                          title="Delete scent"
                          onClick={() => setDeleteConfirm(s.id)}
                        >✕</button>
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {/* Add row button (always visible at bottom) */}
              <button className="add-row-btn" onClick={addRow}>
                <span style={{ fontSize: "18px", lineHeight: 1 }}>+</span> Add new scent
              </button>

              {/* Total stock footer */}
              {scents.length > 0 && (
                <div style={{ display: "grid", gridTemplateColumns: editMode ? "2fr 160px 160px 160px 130px" : "2fr 140px 140px 140px 130px", background: "#ede4ce", borderTop: "2px solid #c8b99a", minWidth: "600px" }}>
                  <div className="tbl-cell" style={{ fontFamily: "'Jost', sans-serif", fontWeight: 700, fontSize: "11px", letterSpacing: "0.12em", textTransform: "uppercase", color: "#5a4a30" }}>Total Stock</div>
                  {SIZES.map(sz => {
                    const total = scents.reduce((s, p) => s + p.stock[sz], 0);
                    return (
                      <div key={sz} className="tbl-cell" style={{ textAlign: "center", fontFamily: "'Jost', sans-serif", fontWeight: 700, fontSize: "17px", color: "#1a1208" }}>
                        {total}
                        <span style={{ fontSize: "10px", color: "#7a6a50", fontWeight: 400, marginLeft: "4px" }}>units</span>
                      </div>
                    );
                  })}
                  <div />
                </div>
              )}
            </div>

            {/* Legend */}
            <div style={{ marginTop: "10px", fontFamily: "'Jost', sans-serif", fontSize: "11px", color: "#9a8a6a", display: "flex", gap: "16px", flexWrap: "wrap" }}>
              <span><span style={{ color: "#2a5a2a", fontWeight: 700 }}>Green</span> = in stock</span>
              <span><span style={{ color: "#b05020", fontWeight: 700 }}>Orange</span> = 3 or fewer</span>
              <span><span style={{ color: "#c03030", fontWeight: 700 }}>Red</span> = out of stock</span>
              {editMode && <span>· <strong>↺</strong> resets stock to 0 · <strong>⧉</strong> duplicates row · Press Enter to add next row</span>}
            </div>
          </div>
        )}

        {/* ══ RECORD SALE ══ */}
        {tab === "sales" && (
          <div>
            <h2 className="serif" style={{ fontSize:"1.3rem", fontStyle:"italic", fontWeight:400, marginBottom:"18px" }}>Record Sale</h2>

            {/* Online / Cash sub-tabs */}
            <div style={{ display:"flex", gap:"0", marginBottom:"22px", background:"#ede4ce", borderRadius:"6px", padding:"4px", width:"fit-content" }}>
              {[
                { id:"online", label:"🌐 Online" },
                { id:"cash",   label:"💵 Cash"   },
              ].map(t => (
                <button key={t.id} onClick={() => setSaleTab(t.id)}
                  style={{ padding:"9px 28px", fontFamily:"'Jost',sans-serif", fontSize:"12px", fontWeight:700, letterSpacing:"0.1em", textTransform:"uppercase", border:"none", borderRadius:"4px", cursor:"pointer", transition:"all 0.18s",
                    background: saleTab===t.id ? "#1a1208" : "transparent",
                    color:       saleTab===t.id ? "#f2ead8"  : "#7a6a50",
                  }}>
                  {t.label}
                  {hasAnySale(t.id) && (
                    <span style={{ marginLeft:"7px", width:"7px", height:"7px", borderRadius:"50%", background:"#4aaa4a", display:"inline-block", verticalAlign:"middle" }} />
                  )}
                </button>
              ))}
            </div>

            {scents.length === 0 && (
              <div className="card" style={{ padding:"40px", textAlign:"center", color:"#b0a080", fontFamily:"'Jost',sans-serif", fontSize:"13px" }}>
                Add scents to your inventory first
              </div>
            )}

            {["online","cash"].map(method => saleTab !== method ? null : (
              <div key={method}>
                {/* Draft status */}
                <div style={{ fontFamily:"'Jost',sans-serif", fontSize:"12px", color:"#9a8a6a", marginBottom:"14px", display:"flex", alignItems:"center", justifyContent:"space-between", flexWrap:"wrap", gap:"8px" }}>
                  <span>
                    Entering <strong style={{ color: method==="online" ? "#1a2a6a" : "#2a5a2a" }}>{method}</strong> sales — quantities here are independent from {method==="online" ? "cash" : "online"}.
                  </span>
                  {hasAnySale(method) && (
                    <span style={{ display:"flex", alignItems:"center", gap:"6px" }}>
                      <span style={{ width:"7px", height:"7px", borderRadius:"50%", background:"#2a7a2a", display:"inline-block" }}/>
                      <span style={{ color:"#2a7a2a", fontWeight:600 }}>Draft saved</span>
                      <button
                        onClick={() => { if(method==="online"){setOnlineQtys({});setOnlineNote("");} else {setCashQtys({});setCashNote("");} }}
                        style={{ background:"none", border:"none", color:"#9a8a6a", fontSize:"11px", textDecoration:"underline", cursor:"pointer", marginLeft:"4px" }}>
                        Clear
                      </button>
                    </span>
                  )}
                </div>

                {scents.length > 0 && (
                  <>
                    <div className="card" style={{ overflowX:"auto", borderTop: `3px solid ${method==="online" ? "#2a3a8a" : "#2a6a2a"}` }}>
                      {/* Table header */}
                      <div className="tbl-head" style={{ display:"grid", gridTemplateColumns:"2fr 1fr 1fr 1fr", minWidth:"480px" }}>
                        <div className="tbl-head-cell">Scent</div>
                        {SIZES.map(sz => (
                          <div key={sz} className="tbl-head-cell" style={{ textAlign:"center" }}>
                            <div>{sz}</div>
                            <div style={{ fontSize:"10px", fontWeight:400, color:"#8a7a5a", marginTop:"2px" }}>{fmt(PRICES[sz])} ea</div>
                          </div>
                        ))}
                      </div>

                      {/* Scent rows */}
                      {scents.map(sc => (
                        <div key={sc.id} className="tbl-row" style={{ display:"grid", gridTemplateColumns:"2fr 1fr 1fr 1fr", minWidth:"480px" }}>
                          <div className="tbl-cell">
                            <div className="serif" style={{ fontStyle:"italic", fontSize:"15px" }}>{sc.name}</div>
                            <div style={{ fontFamily:"'Jost',sans-serif", fontSize:"10px", color:"#9a8a6a", marginTop:"2px" }}>
                              {SIZES.map(sz => `${sz}: ${sc.stock[sz]}`).join(" · ")}
                            </div>
                          </div>
                          {SIZES.map(sz => {
                            const q = Number(getQty(method, sc.id, sz)) || 0;
                            return (
                              <div key={sz} className="tbl-cell" style={{ textAlign:"center" }}>
                                <input className="qty-input" type="number" min="0" placeholder="—"
                                  value={getQty(method, sc.id, sz)}
                                  onChange={e => setQty(method, sc.id, sz, e.target.value)}
                                  style={{ border: q>0 ? "1.5px solid #1a1208" : undefined }} />
                                <div className="subtotal-txt">{q>0 ? fmt(q*PRICES[sz]) : ""}</div>
                              </div>
                            );
                          })}
                        </div>
                      ))}

                      {/* Totals row */}
                      <div className="totals-row" style={{ display:"grid", gridTemplateColumns:"2fr 1fr 1fr 1fr", minWidth:"480px" }}>
                        <div className="totals-cell">
                          <div style={{ fontSize:"10px", fontWeight:700, letterSpacing:"0.15em", textTransform:"uppercase", color:"#c8a050" }}>
                            {method==="online" ? "Online" : "Cash"} Total
                          </div>
                          <div style={{ fontSize:"16px", marginTop:"4px" }}>{fmt(getGrandTotal(method))}</div>
                        </div>
                        {getSaleTotals(method).map(t => (
                          <div key={t.sz} className="totals-cell" style={{ textAlign:"center" }}>
                            <div style={{ fontSize:"11px", color:"#c8b89a" }}>{t.units} unit{t.units!==1?"s":""}</div>
                            <div style={{ fontSize:"15px", marginTop:"3px" }}>{t.units>0 ? fmt(t.amount) : "—"}</div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Note + submit */}
                    <div style={{ marginTop:"16px", display:"flex", gap:"12px", alignItems:"flex-end", flexWrap:"wrap" }}>
                      <div style={{ flex:1, minWidth:"200px" }}>
                        <span style={lbl}>Note (optional)</span>
                        <input style={{ ...inp, background:"#faf5ea", border:"1.5px solid #c8b99a" }}
                          placeholder="Customer name, order ref..."
                          value={method==="online" ? onlineNote : cashNote}
                          onChange={e => method==="online" ? setOnlineNote(e.target.value) : setCashNote(e.target.value)} />
                      </div>
                      <button className="btn-dark"
                        style={{ padding:"12px 32px", opacity: hasAnySale(method) ? 1 : 0.4,
                          background: method==="cash" ? "#2a5a2a" : "#1a1208" }}
                        disabled={!hasAnySale(method)}
                        onClick={() => recordSales(method)}>
                        Record {method==="online" ? "Online" : "Cash"} Sales
                      </button>
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        )}

        {/* ══ SUMMARY ══ */}
        {tab === "summary" && (
          <div>
            <h2 className="serif" style={{ fontSize: "1.3rem", fontStyle: "italic", fontWeight: 400, marginBottom: "20px" }}>Sales Summary</h2>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: "12px", marginBottom: "28px" }}>
              {[{ label: "Total Revenue", val: fmt(totalRev) }, { label: "Cash Sales", val: fmt(cashRev) }, { label: "Online Sales", val: fmt(onlineRev) }, { label: "Units Sold", val: unitsSold }, { label: "Transactions", val: sales.length }].map(st => (
                <div key={st.label} className="stat-box">
                  <div className="stat-big">{st.val}</div>
                  <div className="stat-lbl">{st.label}</div>
                </div>
              ))}
            </div>

            <h3 className="serif" style={{ fontSize: "1rem", fontStyle: "italic", fontWeight: 400, marginBottom: "12px" }}>By Bottle Size</h3>
            <div className="card" style={{ marginBottom: "24px" }}>
              <div className="tbl-head" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr" }}>
                {["Size", "Units Sold", "Revenue", "Price/Unit"].map(h => <div key={h} className="tbl-head-cell">{h}</div>)}
              </div>
              {SIZES.map(sz => {
                const rows = sales.filter(s => s.size === sz);
                return (
                  <div key={sz} className="tbl-row" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr" }}>
                    <div className="tbl-cell" style={{ fontWeight: 700 }}>{sz}</div>
                    <div className="tbl-cell">{rows.reduce((a, b) => a + b.qty, 0)}</div>
                    <div className="tbl-cell" style={{ fontWeight: 600 }}>{fmt(rows.reduce((a, b) => a + b.total, 0))}</div>
                    <div className="tbl-cell" style={{ color: "#7a6a50" }}>{fmt(PRICES[sz])}</div>
                  </div>
                );
              })}
            </div>

            <h3 className="serif" style={{ fontSize: "1rem", fontStyle: "italic", fontWeight: 400, marginBottom: "12px" }}>By Scent</h3>
            <div className="card">
              <div className="tbl-head" style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr" }}>
                {["Scent", "Units Sold", "Revenue"].map(h => <div key={h} className="tbl-head-cell">{h}</div>)}
              </div>
              {scents.map(sc => {
                const rows = sales.filter(s => s.scentId === sc.id);
                return (
                  <div key={sc.id} className="tbl-row" style={{ display: "grid", gridTemplateColumns: "2fr 1fr 1fr" }}>
                    <div className="tbl-cell"><span className="serif" style={{ fontStyle: "italic" }}>{sc.name}</span></div>
                    <div className="tbl-cell">{rows.reduce((a, b) => a + b.qty, 0)}</div>
                    <div className="tbl-cell" style={{ fontWeight: 600 }}>{fmt(rows.reduce((a, b) => a + b.total, 0))}</div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ══ HISTORY ══ */}
        {tab === "history" && (() => {
          const monthMap = {};
          sales.forEach(s => {
            const d = new Date(s.date);
            const key = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`;
            if (!monthMap[key]) monthMap[key] = [];
            monthMap[key].push(s);
          });
          const monthKeys = Object.keys(monthMap).sort((a,b) => b.localeCompare(a));
          return (
            <div>
              {/* All-time totals bar */}
              <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:"22px", flexWrap:"wrap", gap:"12px" }}>
                <h2 className="serif" style={{ fontSize:"1.3rem", fontStyle:"italic", fontWeight:400 }}>Transaction History</h2>
                <div style={{ display:"flex", gap:"20px", flexWrap:"wrap" }}>
                  {[
                    { label:"All Time", val:fmt(totalRev), color:"#1a1208" },
                    { label:"Cash Total", val:fmt(cashRev), color:"#2a5a2a" },
                    { label:"Online Total", val:fmt(onlineRev), color:"#1a2a5a" },
                  ].map(st => (
                    <div key={st.label} style={{ textAlign:"right" }}>
                      <div style={{ fontFamily:"'Jost',sans-serif", fontSize:"16px", fontWeight:700, color:st.color }}>{st.val}</div>
                      <div style={{ fontFamily:"'Jost',sans-serif", fontSize:"10px", letterSpacing:"0.15em", textTransform:"uppercase", color:"#9a8a6a", marginTop:"2px" }}>{st.label}</div>
                    </div>
                  ))}
                </div>
              </div>

              {sales.length === 0 && (
                <div className="card" style={{ padding:"40px", textAlign:"center", fontFamily:"'Jost',sans-serif", color:"#b0a080", fontSize:"13px" }}>
                  No transactions yet — record a sale first
                </div>
              )}

              {monthKeys.map(mk => {
                const mSales = monthMap[mk];
                const mTotal = mSales.reduce((s,t) => s+t.total, 0);
                const mCash  = mSales.filter(t => t.method==="cash").reduce((s,t) => s+t.total, 0);
                const mOnline= mSales.filter(t => t.method==="online").reduce((s,t) => s+t.total, 0);
                const mUnits = mSales.reduce((s,t) => s+t.qty, 0);
                const [yr, mo] = mk.split("-");
                const monthLabel = new Date(Number(yr), Number(mo)-1, 1).toLocaleDateString("en-MY", { month:"long", year:"numeric" });

                return (
                  <div key={mk} style={{ marginBottom:"28px" }}>

                    {/* Month header */}
                    <div style={{ background:"#1a1208", borderRadius:"6px 6px 0 0", padding:"14px 20px", display:"flex", alignItems:"center", justifyContent:"space-between", flexWrap:"wrap", gap:"12px" }}>
                      <div>
                        <span style={{ fontFamily:"'Jost',sans-serif", fontSize:"13px", fontWeight:700, letterSpacing:"0.12em", textTransform:"uppercase", color:"#c8a050" }}>{monthLabel}</span>
                        <span style={{ fontFamily:"'Jost',sans-serif", fontSize:"11px", color:"#6a5a3a", marginLeft:"12px" }}>{mSales.length} transaction{mSales.length!==1?"s":""} · {mUnits} units</span>
                      </div>
                      <div style={{ display:"flex", gap:"0", background:"#0f0e0c22", borderRadius:"4px", overflow:"hidden" }}>
                        {[
                          { label:"Cash", val:fmt(mCash), bg:"#1e3a1e", col:"#a0d0a0", border:"#2a5a2a" },
                          { label:"Online", val:fmt(mOnline), bg:"#1a1e3a", col:"#a0b0e0", border:"#2a3a6a" },
                          { label:"Month Total", val:fmt(mTotal), bg:"#2a2210", col:"#f2ead8", border:"#5a4a20" },
                        ].map((b,i) => (
                          <div key={b.label} style={{ padding:"10px 18px", textAlign:"center", background:b.bg, borderLeft: i>0 ? `1px solid #3a3020` : "none" }}>
                            <div style={{ fontFamily:"'Jost',sans-serif", fontSize:"10px", letterSpacing:"0.15em", textTransform:"uppercase", color:b.col, opacity:0.7 }}>{b.label}</div>
                            <div style={{ fontFamily:"'Jost',sans-serif", fontSize:"15px", fontWeight:700, color:b.col, marginTop:"3px" }}>{b.val}</div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Transactions */}
                    <div style={{ background:"#faf5ea", border:"1px solid #ddd0b3", borderTop:"none", borderRadius:"0 0 6px 6px", overflowX:"auto" }}>
                      {/* Col header */}
                      <div style={{ display:"grid", gridTemplateColumns:"2fr 70px 50px 100px 95px 86px 50px", minWidth:"580px", background:"#f0e8d4", borderBottom:"1px solid #ddd0b3" }}>
                        {["Scent","Size","Qty","Total","Method","Date",""].map((h,i) => (
                          <div key={i} style={{ fontFamily:"'Jost',sans-serif", fontSize:"10px", fontWeight:700, letterSpacing:"0.15em", textTransform:"uppercase", color:"#7a6a50", padding:"10px 14px" }}>{h}</div>
                        ))}
                      </div>

                      {mSales.map((s,i) => (
                        <div key={s.id}
                          style={{ display:"grid", gridTemplateColumns:"2fr 70px 50px 100px 95px 86px 50px", minWidth:"580px", borderBottom: i<mSales.length-1 ? "1px solid #ede4ce" : "none", transition:"background 0.12s" }}
                          onMouseEnter={e => e.currentTarget.style.background="#f5eedb"}
                          onMouseLeave={e => e.currentTarget.style.background=""}>
                          <div style={{ padding:"12px 14px", display:"flex", flexDirection:"column", justifyContent:"center", gap:"2px" }}>
                            <span className="serif" style={{ fontStyle:"italic", fontSize:"14px" }}>{s.scentName}</span>
                            {s.note && <span style={{ fontFamily:"'Jost',sans-serif", fontSize:"10px", color:"#9a8a6a" }}>{s.note}</span>}
                          </div>
                          <div style={{ fontFamily:"'Jost',sans-serif", fontSize:"13px", fontWeight:600, padding:"12px 14px", display:"flex", alignItems:"center" }}>{s.size}</div>
                          <div style={{ fontFamily:"'Jost',sans-serif", fontSize:"13px", padding:"12px 14px", display:"flex", alignItems:"center" }}>×{s.qty}</div>
                          <div style={{ fontFamily:"'Jost',sans-serif", fontSize:"13px", fontWeight:700, padding:"12px 14px", display:"flex", alignItems:"center" }}>{fmt(s.total)}</div>
                          <div style={{ padding:"12px 14px", display:"flex", alignItems:"center" }}>
                            <span className={s.method==="cash" ? "badge-cash" : "badge-online"}>{s.method}</span>
                          </div>
                          <div style={{ fontFamily:"'Jost',sans-serif", fontSize:"12px", color:"#9a8a6a", padding:"12px 14px", display:"flex", alignItems:"center" }}>
                            {new Date(s.date).toLocaleDateString("en-MY", { day:"numeric", month:"short" })}
                          </div>
                          <div style={{ padding:"12px 14px", display:"flex", alignItems:"center" }}>
                            <button className="btn-icon danger" title="Delete & restore stock" onClick={() => deleteSale(s.id)}>✕</button>
                          </div>
                        </div>
                      ))}

                      {/* Month subtotal footer */}
                      <div style={{ display:"grid", gridTemplateColumns:"2fr 70px 50px 100px 95px 86px 50px", minWidth:"580px", background:"#ede4ce", borderTop:"2px solid #c8b99a" }}>
                        <div style={{ fontFamily:"'Jost',sans-serif", fontSize:"11px", fontWeight:700, letterSpacing:"0.12em", textTransform:"uppercase", color:"#5a4a30", padding:"12px 14px" }}>Subtotal</div>
                        <div style={{ padding:"12px 14px" }} />
                        <div style={{ fontFamily:"'Jost',sans-serif", fontSize:"14px", fontWeight:700, color:"#1a1208", padding:"12px 14px", display:"flex", alignItems:"center" }}>{mUnits}</div>
                        <div style={{ fontFamily:"'Jost',sans-serif", fontSize:"14px", fontWeight:700, color:"#1a1208", padding:"12px 14px", display:"flex", alignItems:"center" }}>{fmt(mTotal)}</div>
                        <div style={{ padding:"12px 14px", display:"flex", flexDirection:"column", justifyContent:"center", gap:"4px" }}>
                          <span style={{ fontFamily:"'Jost',sans-serif", fontSize:"11px", color:"#2a5a2a", fontWeight:700 }}>Cash: {fmt(mCash)}</span>
                          <span style={{ fontFamily:"'Jost',sans-serif", fontSize:"11px", color:"#1a2a6a", fontWeight:700 }}>Online: {fmt(mOnline)}</span>
                        </div>
                        <div /><div />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })()}
      </div>

      {toast && <div className={`toast ${toast.err ? "err" : ""}`}>{toast.msg}</div>}
    </div>
  );
}
