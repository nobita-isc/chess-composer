/**
 * analysis-styles.js
 * Scoped CSS for the Game Analysis feature (injected once). Uses global design tokens
 * from public/css/styles.css. Chessground geometry/pieces come from the global chessground CSS.
 */

export const ANALYSIS_STYLES = `
.ga-page { padding: 20px; max-width: 1080px; margin: 0 auto; }
.ga-toolbar { display:flex; align-items:center; justify-content:space-between; margin-bottom:16px; gap:12px; flex-wrap:wrap; }
.ga-h2 { margin:0; font-size:1.4rem; }
.ga-toolbar-actions { display:flex; gap:8px; }

.ga-btn { padding:7px 12px; border:1px solid var(--color-gray-300,#ccc); background:var(--color-gray-50,#fff);
  color:var(--color-gray-800,#222); border-radius:6px; cursor:pointer; font-size:0.85rem; transition:all .15s; }
.ga-btn:hover { background:var(--color-gray-100,#eee); }
.ga-btn.ga-primary { background:var(--color-brand-500,#3b82f6); border-color:var(--color-brand-500,#3b82f6); color:#fff; }
.ga-btn.ga-primary:hover { background:var(--color-brand-600,#2563eb); }
.ga-btn.ga-danger { color:var(--color-error-600,#c4382f); }
.ga-btn.ga-sm { padding:4px 9px; font-size:0.78rem; }
.ga-btn:disabled { opacity:.6; cursor:default; }

/* list */
.ga-empty { padding:40px; text-align:center; color:var(--color-gray-500,#888); }
.ga-table { width:100%; border-collapse:collapse; font-size:0.88rem; }
.ga-table th, .ga-table td { text-align:left; padding:9px 10px; border-bottom:1px solid var(--color-gray-200,#eee); }
.ga-table th { font-weight:600; color:var(--color-gray-600,#666); }
.ga-td-title { font-weight:600; }
.ga-td-actions { display:flex; gap:6px; justify-content:flex-end; }
.ga-st { font-size:0.78rem; padding:2px 8px; border-radius:99px; }
.ga-st-done { background:#e6f4ea; color:#1e7e44; }
.ga-st-run { background:#fef3e0; color:#b5710e; }
.ga-st-pending { background:var(--color-gray-100,#eee); color:var(--color-gray-600,#666); }

/* uploader modal */
.ga-modal { position:fixed; inset:0; background:rgba(0,0,0,.45); display:flex; align-items:center; justify-content:center; z-index:60000; }
.ga-uploader { background:#fff; border-radius:10px; width:min(520px,92vw); padding:18px; box-shadow:0 10px 40px rgba(0,0,0,.3); }
.ga-uploader-head { display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; }
.ga-uploader-head h3 { margin:0; }
.ga-dropzone { border:2px dashed var(--color-gray-300,#ccc); border-radius:8px; padding:24px; text-align:center; color:var(--color-gray-600,#666); cursor:pointer; }
.ga-dropzone.drag { border-color:var(--color-brand-500,#3b82f6); background:var(--color-brand-50,#eff6ff); }
.ga-drop-files { margin-top:10px; display:flex; flex-wrap:wrap; gap:6px; justify-content:center; }
.ga-chip { background:var(--color-gray-100,#eee); border-radius:99px; padding:2px 10px; font-size:0.78rem; }
.ga-or { text-align:center; color:var(--color-gray-400,#999); margin:12px 0; font-size:0.8rem; }
.ga-paste { width:100%; box-sizing:border-box; font-family:monospace; font-size:0.8rem; padding:8px; border:1px solid var(--color-gray-300,#ccc); border-radius:6px; resize:vertical; }
.ga-uploader-foot { display:flex; align-items:center; justify-content:space-between; margin-top:14px; gap:10px; }
.ga-up-status { font-size:0.8rem; color:var(--color-gray-600,#666); }

/* review */
.ga-review-top { display:flex; align-items:center; justify-content:space-between; gap:12px; margin-bottom:12px; }
.ga-game-title { font-weight:600; }
.ga-top-actions { display:flex; gap:8px; }
.ga-muted { color:var(--color-gray-400,#999); font-weight:400; }
.ga-review-body { display:grid; grid-template-columns: minmax(280px, 460px) 1fr; gap:20px; align-items:start; }
.ga-board { position:relative; width:100%; aspect-ratio:1/1; }
.ga-board-inner { width:100%; height:100%; }
.ga-move-badge { position:absolute; transform:translate(-50%,-50%); width:22px; height:22px; border-radius:50%; background:var(--cat,#888); color:#fff; font-size:0.72rem; font-weight:800; display:flex; align-items:center; justify-content:center; box-shadow:0 1px 4px rgba(0,0,0,.4); border:2px solid #fff; z-index:5; pointer-events:none; }
.ga-controls { display:flex; align-items:center; justify-content:center; gap:8px; margin-top:12px; }
.ga-navbtn { width:42px; height:34px; border:1px solid var(--color-gray-300,#ccc); background:var(--color-gray-50,#fff); border-radius:6px; cursor:pointer; font-size:0.9rem; transition:all .15s; }
.ga-navbtn:hover { background:var(--color-brand-50,#eff6ff); border-color:var(--color-brand-400,#60a5fa); }
.ga-ply-label { min-width:140px; text-align:center; font-size:0.85rem; }
.ga-graph-slot { margin-top:14px; }
.ga-right { display:flex; flex-direction:column; gap:14px; }

/* commentary */
.ga-commentary { display:flex; gap:12px; align-items:flex-start; padding:12px 14px; border-radius:10px; background:var(--color-gray-50,#f6f7f9); border:1px solid var(--color-gray-200,#eee); border-left:4px solid var(--color-gray-300,#ccc); }
.ga-commentary.cat-blunder, .ga-commentary.cat-mistake, .ga-commentary.cat-miss { background:#fdf3f1; border-left-color:#c4382f; }
.ga-commentary.cat-inaccuracy { background:#fdf7ec; border-left-color:#e6a23c; }
.ga-commentary.cat-brilliant, .ga-commentary.cat-great, .ga-commentary.cat-best { background:#eef7f0; border-left-color:#1aac8b; }
.ga-cm-icon { flex:0 0 34px; width:34px; height:34px; border-radius:50%; background:var(--cat,#888); color:#fff; font-weight:800; font-size:0.85rem; display:flex; align-items:center; justify-content:center; }
.ga-cm-body { flex:1; min-width:0; }
.ga-cm-title { font-size:0.95rem; margin-bottom:3px; }
.ga-cm-sub { font-size:0.82rem; color:var(--color-gray-700,#444); }
.ga-cm-win { font-size:0.78rem; color:var(--color-gray-500,#888); margin-top:3px; }
.ga-cm-best { font-size:0.82rem; margin-top:6px; padding:5px 8px; background:rgba(0,0,0,.04); border-radius:6px; }
.ga-cm-tip { font-size:0.8rem; margin-top:6px; color:var(--color-gray-600,#666); }
.ga-movelist { max-height:340px; overflow-y:auto; border:1px solid var(--color-gray-200,#eee); border-radius:8px; padding:6px; }
.ga-ml-row { display:grid; grid-template-columns: 34px 1fr 1fr; align-items:center; gap:4px; }
.ga-ml-no { color:var(--color-gray-400,#999); font-size:0.8rem; text-align:right; padding-right:4px; }
.ga-ml-cell { display:flex; align-items:center; gap:4px; background:none; border:none; border-radius:5px; padding:3px 6px; cursor:pointer; font-size:0.85rem; text-align:left; }
.ga-ml-cell:hover { background:var(--color-gray-100,#eee); }
.ga-ml-cell.current { background:var(--color-brand-100,#dbeafe); }
.ga-ml-empty { cursor:default; }
.ga-ml-sym { color:var(--cat,#888); font-weight:700; font-size:0.78rem; }

/* summary */
.ga-summary { border:1px solid var(--color-gray-200,#eee); border-radius:8px; padding:12px; }
.ga-acc { display:flex; gap:16px; margin-bottom:10px; }
.ga-acc-side { flex:1; text-align:center; background:var(--color-gray-50,#f8f8f8); border-radius:8px; padding:8px; }
.ga-acc-label { display:block; font-size:0.72rem; color:var(--color-gray-500,#888); }
.ga-acc-val { font-size:1.3rem; font-weight:700; }
.ga-counts-row { font-size:0.78rem; margin:4px 0; display:flex; flex-wrap:wrap; gap:5px; align-items:center; }
.ga-badge { padding:1px 7px; border-radius:4px; background:var(--color-gray-50,#f8f8f8); color:var(--cat,#555); font-weight:600; }
.ga-key { margin-top:10px; }
.ga-key-title { font-weight:600; font-size:0.82rem; margin-bottom:6px; }
.ga-key-item { display:flex; align-items:center; gap:7px; width:100%; text-align:left; background:var(--color-gray-50,#f8f8f8); border:none; border-radius:6px; padding:6px 9px; margin-bottom:4px; cursor:pointer; font-size:0.8rem; }
.ga-key-item::before { content:''; flex:0 0 8px; width:8px; height:8px; border-radius:50%; background:var(--cat,#888); }
.ga-key-item:hover { background:var(--color-gray-100,#eee); }

/* eval graph */
.ga-evalgraph { width:100%; }
.ga-eg-svg { width:100%; height:120px; display:block; border-radius:6px; }
.ga-eg-bg { fill:var(--color-gray-800,#2b2b3a); }
.ga-eg-area { fill:rgba(255,255,255,.10); }
.ga-eg-mid { stroke:rgba(255,255,255,.25); stroke-width:1; }
.ga-eg-line { fill:none; stroke:#fff; stroke-width:1.6; }
.ga-eg-key { fill:#e6a23c; }
.ga-eg-cursor { stroke:var(--color-brand-400,#60a5fa); stroke-width:1.5; }

/* analyzing overlay */
.ga-analyzing { display:flex; flex-direction:column; align-items:center; justify-content:center; gap:14px; padding:80px 20px; }
.ga-an-text { color:var(--color-gray-600,#666); }
.ga-spinner { width:36px; height:36px; border:4px solid var(--color-gray-200,#eee); border-top-color:var(--color-brand-500,#3b82f6); border-radius:50%; animation:ga-spin 1s linear infinite; }
@keyframes ga-spin { to { transform:rotate(360deg); } }

@media (max-width:780px) { .ga-review-body { grid-template-columns:1fr; } }
`
