"use strict";
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];

const TYPES = {
  full_name: "שם מלא", first_name: "שם פרטי", last_name: "שם משפחה", role: "תפקיד",
  id: "ת.ז", signature: "חתימה", stamp: "חותמת", date: "תאריך", custom: "טקסט חופשי",
  org_name: "שם הארגון", org_number: "מס' ארגון",
};
const FREE_TYPES = new Set(["date", "custom", "org_name", "org_number"]);   // לא תלויים בחותם
const IMG_TYPES = new Set(["signature", "stamp"]);
const COLORS = ["var(--s0)", "var(--s1)", "var(--s2)", "var(--s3)"];

const ICONS = {
  full_name: '<path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 20c1.5-3.5 4.5-5 8-5s6.5 1.5 8 5"/>',
  first_name: '<path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM7 20h10"/>',
  last_name: '<path d="M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM16 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 19c1-2.5 3-3.5 5-3.5s4 1 5 3.5M13 17c.8-1 1.8-1.5 3-1.5 2 0 4 1 5 3.5"/>',
  role: '<path d="M4 8h16v11H4zM9 8V5h6v3M4 13h16"/>',
  id: '<path d="M3 6h18v12H3zM7 10h4M7 14h6M16 10v4"/>',
  signature: '<path d="M3 17c3-6 5-9 6-7s-2 7 0 7 3-5 5-5-1 5 1 5 3-2 6-3M3 21h18"/>',
  stamp: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/>',
  date: '<path d="M4 6h16v14H4zM4 10h16M9 3v4M15 3v4"/>',
  custom: '<path d="M5 6h14M12 6v13M9 19h6"/>',
  org_name: '<path d="M4 20V8l8-4 8 4v12M9 20v-5h6v5M8 11h.01M12 11h.01M16 11h.01"/>',
  org_number: '<path d="M4 20V8l8-4 8 4v12M9 9h6M9 13h6M9 17h6"/>',
};
const icon = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[k] || ""}</svg>`;
function initials(p) {
  const f = (p.first_name || "").trim(), l = (p.last_name || "").trim();
  if (f || l) return (f[0] || "") + (l[0] || "");
  return ((p.label || "?").trim()[0] || "?");
}

let profiles = [];
let org = { name: "", number: "" };   // פרטי הארגון / העמותה / הרשות
let doc = null;          // {doc_id, name, pages, fields}
let blockSigner = {};    // גוש -> מזהה חותם
let person = null;       // האדם שנבחר להוספה ידנית
let placing = null;      // {type, signer} כשממתינים ללחיצה על המסמך
let selected = null;

pdfjsLib.GlobalWorkerOptions.workerSrc = "lib/pdf.worker.min.js";

/* אחסון מקומי (IndexedDB) – שום דבר לא יוצא מהטלפון */
const store = (() => {
  let dbp;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open("signdocs", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("kv");
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const tx = async (mode, fn) => { const db = await open(); return new Promise((res, rej) => {
    const t = db.transaction("kv", mode), req = fn(t.objectStore("kv"));
    t.oncomplete = () => res(req && req.result); t.onerror = () => rej(t.error);
  }); };
  return {
    get: k => tx("readonly", s => s.get(k)).catch(() => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }),
    set: (k, v) => tx("readwrite", s => s.put(v, k)).catch(() => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }),
  };
})();
const DEFAULT_PROFILES = () => [
  { id: "me", label: "אני", first_name: "", last_name: "", full_name: "", role: "", id_number: "", signature: "", stamp: "" },
  { id: "p2", label: "חותם נוסף", first_name: "", last_name: "", full_name: "", role: "", id_number: "", signature: "", stamp: "" },
];
function busy(on, text) { $("#busy").classList.toggle("hidden", !on); if (text) $("#busyText").textContent = text; }
function esc(s) { return String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }

/* ---------------------------------------------------------------- ניווט */
$$(".tab").forEach(b => b.onclick = () => {
  $$(".tab").forEach(x => x.classList.toggle("active", x === b));
  $$(".view").forEach(v => v.classList.toggle("hidden", v.id !== "view-" + b.dataset.view));
  if (b.dataset.view === "sign" && doc) { renderSide(); renderFields(); }
});

/* ---------------------------------------------------------------- פרופילים */
let saveTimer;
function saveProfiles() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    await store.set("profiles", profiles);
    $("#saved").textContent = "✓ נשמר בטלפון";
    setTimeout(() => $("#saved").textContent = "", 1500);
  }, 400);
}
function renderProfiles() {
  const box = $("#profiles");
  box.innerHTML = "";
  profiles.forEach((p, i) => {
    const el = $("#tplProfile").content.firstElementChild.cloneNode(true);
    el.style.setProperty("--c", COLORS[i % COLORS.length]);
    el.style.animationDelay = i * 60 + "ms";
    const av = $(".avatar", el); av.textContent = initials(p);
    $$("input[data-k]", el).forEach(inp => {
      inp.value = p[inp.dataset.k] || "";
      inp.oninput = () => { p[inp.dataset.k] = inp.value; av.textContent = initials(p); saveProfiles(); };
    });
    $(".del", el).onclick = () => {
      if (!confirm(`למחוק את "${p.label || "חותם"}"?`)) return;
      profiles.splice(i, 1); saveProfiles(); renderProfiles();
    };
    $$(".imgbox", el).forEach(ib => {
      const k = ib.dataset.img;
      const prev = $(".preview", ib);
      const show = () => prev.innerHTML = p[k] ? `<img src="${p[k]}">` : (k === "signature" ? "עוד אין חתימה" : "עוד אין חותמת");
      show();
      $("input[type=file]", ib).onchange = async e => {
        const f = e.target.files[0]; if (!f) return;
        p[k] = await cleanImage(f, k === "stamp" ? 600 : 900);
        show(); saveProfiles(); e.target.value = "";
      };
      $(".clear", ib).onclick = () => { p[k] = ""; show(); saveProfiles(); };
      const d = $(".draw", ib);
      if (d) d.onclick = () => drawPad(url => { p[k] = url; show(); saveProfiles(); });
    });
    box.appendChild(el);
  });
}
$("#addProfile").onclick = () => {
  profiles.push({ id: "p" + Date.now().toString(36), label: "חותם " + (profiles.length + 1), first_name: "", last_name: "",
    full_name: "", role: "", id_number: "", signature: "", stamp: "" });
  saveProfiles(); renderProfiles();
};

/* הסרת רקע לבן, חיתוך שוליים והקטנה */
function cleanImage(file, maxW) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const sc = Math.min(1, maxW / img.width);
      const w = Math.round(img.width * sc), h = Math.round(img.height * sc);
      const c = document.createElement("canvas"); c.width = w; c.height = h;
      const x = c.getContext("2d"); x.drawImage(img, 0, 0, w, h);
      const d = x.getImageData(0, 0, w, h), a = d.data;
      for (let i = 0; i < a.length; i += 4) {
        const l = (a[i] * 0.3 + a[i + 1] * 0.59 + a[i + 2] * 0.11);
        const sat = Math.max(a[i], a[i + 1], a[i + 2]) - Math.min(a[i], a[i + 1], a[i + 2]);
        if (l > 235 && sat < 30) a[i + 3] = 0;
        else if (l > 200 && sat < 30) a[i + 3] = Math.min(a[i + 3], Math.round((235 - l) / 35 * 255));
      }
      x.putImageData(d, 0, 0);
      res(trim(c));
      URL.revokeObjectURL(img.src);
    };
    img.onerror = () => rej(new Error("לא ניתן לקרוא את התמונה"));
    img.src = URL.createObjectURL(file);
  });
}
function trim(c) {
  const x = c.getContext("2d"), { width: w, height: h } = c;
  const a = x.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let xx = 0; xx < w; xx++) if (a[(y * w + xx) * 4 + 3] > 20) {
    if (xx < x0) x0 = xx; if (xx > x1) x1 = xx; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (x1 < 0) return c.toDataURL("image/png");
  const pad = 4; x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad);
  const o = document.createElement("canvas"); o.width = x1 - x0 + 1; o.height = y1 - y0 + 1;
  o.getContext("2d").drawImage(c, x0, y0, o.width, o.height, 0, 0, o.width, o.height);
  return o.toDataURL("image/png");
}
function drawPad(done) {
  modal(`<h3>החתימה שלך</h3><p class="hint">חותמים על הקו עם העכבר או משטח המגע</p>
    <canvas class="pad" width="640" height="240"></canvas>
    <div class="row"><button class="primary" id="padOk">שמירה</button><button id="padClr">ניקוי</button><button class="ghost" id="padX">ביטול</button></div>`);
  const c = $(".pad"), x = c.getContext("2d");
  x.lineCap = x.lineJoin = "round"; x.strokeStyle = "#0b1a4a";
  let drawing = false, last = null, lastW = 2.6, any = false;
  const pos = e => { const r = c.getBoundingClientRect(); return { x: (e.clientX - r.left) * c.width / r.width, y: (e.clientY - r.top) * c.height / r.height, t: e.timeStamp }; };
  c.onpointerdown = e => { drawing = true; last = pos(e); c.setPointerCapture(e.pointerId); };
  c.onpointermove = e => {
    if (!drawing) return;
    const p = pos(e), dist = Math.hypot(p.x - last.x, p.y - last.y), v = dist / Math.max(1, p.t - last.t);
    const w = Math.max(1.2, Math.min(3.6, 3.8 - v * 1.4)); lastW = lastW * 0.6 + w * 0.4;
    x.lineWidth = lastW; x.beginPath(); x.moveTo(last.x, last.y); x.lineTo(p.x, p.y); x.stroke();
    last = p; any = true;
  };
  c.onpointerup = () => drawing = false;
  $("#padClr").onclick = () => { x.clearRect(0, 0, c.width, c.height); any = false; };
  $("#padX").onclick = closeModal;
  $("#padOk").onclick = () => { if (any) done(trim(c)); closeModal(); };
}
function modal(html) { $("#modalBox").innerHTML = html; $("#modal").classList.remove("hidden"); }
function closeModal() { $("#modal").classList.add("hidden"); }
$("#modal").onclick = e => { if (e.target.id === "modal") closeModal(); };

/* ---------------------------------------------------------------- העלאה */
const drop = $("#drop");
["dragenter", "dragover"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add("over"); }));
["dragleave", "drop"].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove("over"); }));
drop.addEventListener("drop", e => { const f = e.dataTransfer.files[0]; if (f) upload(f); });
$("#file").onchange = e => { const f = e.target.files[0]; if (f) upload(f); e.target.value = ""; };
document.addEventListener("dragover", e => e.preventDefault());
document.addEventListener("drop", e => { e.preventDefault(); const f = e.dataTransfer?.files[0]; if (f && !$("#editor").classList.contains("hidden")) upload(f); });

async function fileToJpeg(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const sc = Math.min(1, 2400 / Math.max(img.width, img.height));
    const c = document.createElement("canvas"); c.width = Math.round(img.width * sc); c.height = Math.round(img.height * sc);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.9));
    return new Uint8Array(await blob.arrayBuffer());
  } finally { URL.revokeObjectURL(url); }
}

async function upload(file) {
  busy(true, "קורא את המסמך…");
  try {
    let bytes;
    const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
    if (isPdf) bytes = new Uint8Array(await file.arrayBuffer());
    else if (file.type.startsWith("image/") || /\.(jpe?g|png|heic|heif|webp)$/i.test(file.name)) bytes = await SignPdf.imageToPdf(await fileToJpeg(file), "image/jpeg");
    else throw new Error("אפשר לבחור קובץ PDF או תמונה");
    const pdf = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
    const pages = [], viewports = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      busy(true, `מכין עמוד ${i} מתוך ${pdf.numPages}…`);
      const page = await pdf.getPage(i);
      const vp1 = page.getViewport({ scale: 1 });
      const scale = Math.min(2.2, 1500 / vp1.width);
      const vp = page.getViewport({ scale });
      const c = document.createElement("canvas"); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
      await page.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise;
      const blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.85));
      pages.push({ w: vp1.width, h: vp1.height, img: URL.createObjectURL(blob) });
      viewports.push(vp1);
      c.width = c.height = 0;
    }
    busy(true, "מזהה שדות…");
    const det = await SignDetect.detect(pdf, profiles, org);
    if (doc) doc.pages.forEach(p => URL.revokeObjectURL(p.img));
    doc = { name: file.name.replace(/\.[^.]+$/, "") + ".pdf", pages, viewports, bytes, fields: det.fields, has_text: det.hasText };
    doc.fields.forEach(f => f.uid = Math.random().toString(36).slice(2));
    initBlocks(); assignSigners();
    if (!profById(person)) person = profiles[0]?.id || null;
    $("#drop").classList.add("hidden"); $("#editor").classList.remove("hidden");
    $("#docName").textContent = doc.name;
    $(".doc-icon").textContent = isPdf ? "PDF" : "IMG";
    const n = $("#notice");
    if (!det.hasText) { n.textContent = "זה צילום או מסמך סרוק, אז אין זיהוי אוטומטי. הוסיפו את הפרטים ידנית (שלב 2)."; n.classList.remove("hidden"); }
    else if (!det.fields.length) { n.textContent = "לא נמצאו שדות לחתימה במסמך. אפשר להוסיף ידנית (שלב 2)."; n.classList.remove("hidden"); }
    else n.classList.add("hidden");
    renderPages(); renderSide(); renderFields();
    $("#sheet").classList.toggle("open", !det.fields.length);
    window.scrollTo(0, 0);
  } catch (e) { console.error(e); alert("שגיאה: " + (e.message || e)); }
  finally { busy(false); }
}
$("#btnNew").onclick = () => { if (doc) doc.pages.forEach(p => URL.revokeObjectURL(p.img)); doc = null; selected = null; $("#editor").classList.add("hidden"); $("#drop").classList.remove("hidden"); };

/* ---------------------------------------------------------------- חותמים */
function profById(id) { return profiles.find(p => p.id === id); }
function colorOf(id) { const i = profiles.findIndex(p => p.id === id); return i < 0 ? "var(--none)" : COLORS[i % COLORS.length]; }
const uid = () => Math.random().toString(36).slice(2);

function initBlocks() {
  blockSigner = {};
  const blocks = [...new Set(doc.fields.map(f => f.block))].filter(b => b >= 0).sort((a, b) => a - b);
  let free = profiles.map(p => p.id);
  blocks.forEach(b => {   // שם שכבר מודפס במסמך קובע את החותם
    const h = doc.fields.find(f => f.block === b && f.hint_signer)?.hint_signer;
    if (h && profById(h)) { blockSigner[b] = h; free = free.filter(x => x !== h); }
  });
  blocks.forEach(b => { if (!(b in blockSigner)) blockSigner[b] = free.shift() ?? null; });
}
function assignSigners() {
  doc.fields.forEach(f => { if (!f.manual) f.signer = blockSigner[f.block] ?? null; });
}
function renderSide() { renderBlocks(); renderPeople(); }
// תאימות לקוד ישן
const renderSigners = renderSide;

function renderBlocks() {
  const box = $("#blocks"); box.innerHTML = "";
  const auto = doc.fields.filter(f => !f.manual && f.block >= 0);
  const blocks = [...new Set(auto.map(f => f.block))].sort((a, b) => a - b);
  if (!blocks.length) {
    box.innerHTML = `<p class="hint">לא נמצאו מקומות לחתימה במסמך הזה. הוסיפו ידנית בשלב 2.</p>`;
  }
  blocks.forEach((b, i) => {
    const fs = auto.filter(f => f.block === b);
    const sid = blockSigner[b] ?? "";
    const row = document.createElement("div"); row.className = "block-row";
    row.style.setProperty("--c", colorOf(sid));
    const hinted = fs.some(f => f.hint_signer && f.hint_signer === sid);
    row.innerHTML = `<div class="block-top"><span class="block-name">מקום חתימה ${i + 1}</span>
        ${hinted ? `<span class="auto-badge" title="השם כבר מודפס במסמך">זוהה לפי השם</span>` : ""}</div>
      <div class="block-icons">${fs.map(f => `<span title="${TYPES[f.type]}">${icon(f.type)}</span>`).join("")}</div>
      <select>${[`<option value="">— לא לחתום כאן —</option>`, ...profiles.map(p => `<option value="${p.id}" ${p.id === sid ? "selected" : ""}>${esc(p.label || "ללא שם")}</option>`)].join("")}</select>`;
    $("select", row).onchange = e => { blockSigner[b] = e.target.value || null; assignSigners(); renderBlocks(); renderFields(); };
    row.onmouseenter = () => $$(`.field[data-block="${b}"]`).forEach(x => x.classList.add("hl"));
    row.onmouseleave = () => $$(".field.hl").forEach(x => x.classList.remove("hl"));
    row.onclick = e => { if (e.target.tagName !== "SELECT") $(`.field[data-block="${b}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" }); };
    box.appendChild(row);
  });
  if (!profiles.some(p => p.first_name || p.full_name || p.signature)) {
    const w = document.createElement("p"); w.className = "warn";
    w.innerHTML = `⚠️ עוד לא מילאת פרטים. <a href="#" id="goProf">למילוי פרטי החותמים</a>`;
    box.appendChild(w); $("#goProf").onclick = e => { e.preventDefault(); $$(".tab")[1].click(); };
  }
}

function renderPeople() {
  const box = $("#people"); box.innerHTML = "";
  profiles.forEach(p => {
    const b = document.createElement("button");
    b.className = "person" + (p.id === person ? " on" : "");
    b.style.setProperty("--c", colorOf(p.id));
    b.innerHTML = `<span class="avatar">${esc(initials(p))}</span><span>${esc(p.label || "ללא שם")}</span>`;
    b.onclick = () => { person = p.id; placing = null; updPlacing(); renderPeople(); };
    box.appendChild(b);
  });
  renderChips();
}

const CHIP_TYPES = ["full_name", "first_name", "last_name", "role", "id", "signature", "stamp", "date", "org_name", "org_number", "custom"];
function renderChips() {
  const box = $("#chips"); box.innerHTML = "";
  const p = profById(person);
  if (!p) { box.innerHTML = `<p class="hint">הוסיפו חותם בלשונית "פרטי החותמים".</p>`; return; }
  box.style.setProperty("--c", colorOf(p.id));
  CHIP_TYPES.forEach(t => {
    let preview;
    if (IMG_TYPES.has(t)) preview = p[t] ? `<img src="${p[t]}">` : "";
    else if (t === "custom") preview = "טקסט שתקלידו";
    else preview = esc(valueFor({ type: t, signer: p.id }));
    if (!preview) return;  // אין ערך לאדם הזה
    const c = document.createElement("div");
    c.className = "chip" + (placing && placing.type === t ? " on" : "") + (IMG_TYPES.has(t) ? " img" : "");
    c.dataset.t = t;
    c.innerHTML = `<span class="chip-ico">${icon(t)}</span><span class="chip-txt"><small>${TYPES[t]}</small><b>${preview}</b></span>`;
    chipPointer(c, t, p.id);
    box.appendChild(c);
  });
}

function chipPointer(c, type, signer) {
  c.addEventListener("pointerdown", e => {
    e.preventDefault();
    const sx = e.clientX, sy = e.clientY;
    let ghost = null;
    const mv = ev => {
      if (!ghost && Math.hypot(ev.clientX - sx, ev.clientY - sy) > 6) {
        ghost = c.cloneNode(true); ghost.classList.add("ghost"); document.body.appendChild(ghost);
        document.body.classList.add("dragging");
      }
      if (ghost) { ghost.style.left = ev.clientX + "px"; ghost.style.top = ev.clientY + "px"; }
    };
    const up = ev => {
      window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up);
      document.body.classList.remove("dragging");
      if (ghost) {
        ghost.remove();
        const pageEl = document.elementsFromPoint(ev.clientX, ev.clientY).find(x => x.classList?.contains("page"));
        if (pageEl) placeAt(pageEl, +pageEl.dataset.page, ev.clientX, ev.clientY, type, signer);
      } else {
        placing = placing && placing.type === type ? null : { type, signer };
        updPlacing();
      }
    };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  });
}

function updPlacing() {
  if (placing) $("#sheet").classList.remove("open");
  $$("#chips .chip").forEach(b => b.classList.toggle("on", !!placing && b.dataset.t === placing.type));
  $("#addHint").classList.toggle("hidden", !placing);
  $$(".page").forEach(p => p.classList.toggle("adding", !!placing));
}

function placeAt(pageEl, pno, cx, cy, type, signer) {
  const pg = doc.pages[pno], r = pageEl.getBoundingClientRect(), k = pg.w / r.width;
  const x = (cx - r.left) * k, y = (cy - r.top) * k;
  const sz = type === "signature" ? [130, 40] : type === "stamp" ? [72, 72] : [120, 16];
  const f = { uid: uid(), page: pno, type, rtl: true, font_size: 11, manual: true, signer,
    rect: [x - sz[0] / 2, y - sz[1] / 2, x + sz[0] / 2, y + sz[1] / 2] };
  if (type === "custom") f.value = "";
  doc.fields.push(f); selected = f.uid; placing = null; updPlacing(); renderFields();
  if (type === "custom") setTimeout(() => $(".fbar .v")?.focus(), 30);
}

/* ---------------------------------------------------------------- עמודים ושדות */
function renderPages() {
  const box = $("#pages"); box.innerHTML = "";
  doc.pages.forEach((pg, i) => {
    const el = document.createElement("div"); el.className = "page"; el.dataset.page = i;
    el.innerHTML = `<span class="page-no">עמוד ${i + 1}</span><img src="${pg.img}">`;
    el.addEventListener("pointerdown", e => {
      if (e.target !== el) return;
      if (placing) { placeAt(el, i, e.clientX, e.clientY, placing.type, placing.signer); return; }
      select(null);
    });
    box.appendChild(el);
  });
  new ResizeObserver(() => renderFields()).observe(box);
}

function valueFor(f) {
  if (f.type === "custom") return f.value || "";
  if (f.type === "org_name") return f.value || org.name || "";
  if (f.type === "org_number") return f.value || org.number || "";
  if (f.value) return f.value;
  const p = profById(f.signer) || {};
  if (f.type === "date") { const d = new Date(); return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`; }
  if (f.type === "full_name") return (p.full_name || `${p.first_name || ""} ${p.last_name || ""}`).trim();
  if (f.type === "id") return p.id_number || "";
  return p[f.type] || "";
}

const _mctx = document.createElement("canvas").getContext("2d");
function fitText(f) {
  if (IMG_TYPES.has(f.type)) return;
  const v = valueFor(f), fs = f.font_size || 11;
  _mctx.font = `${fs}px Rubik`;
  const w = v ? _mctx.measureText(v).width + 3 : 90;
  const h = fs * 1.45;
  if (f.rtl !== false) f.rect[0] = f.rect[2] - w; else f.rect[2] = f.rect[0] + w;
  f.rect[1] = f.rect[3] - h;
}

function renderFields() {
  if (!doc) return;
  $$(".field, .fbar").forEach(e => e.remove());
  $("#fieldCount").textContent = doc.fields.length;
  doc.fields.forEach(f => {
    const pageEl = $(`.page[data-page="${f.page}"]`); if (!pageEl) return;
    const pg = doc.pages[f.page], W = pageEl.clientWidth, k = W / pg.w;
    fitText(f);
    const [x0, y0, x1, y1] = f.rect;
    const el = document.createElement("div");
    if (!f.manual) el.dataset.block = f.block;
    el.className = "field" + (f.uid === selected ? " sel" : "") + (f.signer || FREE_TYPES.has(f.type) ? "" : " nosigner");
    el.style.cssText = `left:${x0 / pg.w * 100}%;top:${y0 / pg.h * 100}%;width:${(x1 - x0) / pg.w * 100}%;height:${(y1 - y0) / pg.h * 100}%;--c:${colorOf(f.signer)}`;
    const p = profById(f.signer);
    let inner;
    if (IMG_TYPES.has(f.type)) {
      inner = p && p[f.type] ? `<img class="val" src="${p[f.type]}">` : `<div class="val ph" style="font-size:${11}px;text-align:center;align-self:center">${TYPES[f.type]} – חסר</div>`;
    } else {
      const v = valueFor(f);
      const rtl = /[֐-׿]/.test(v) || (f.rtl && !/[A-Za-z]/.test(v));
      const align = f.rtl !== false ? "right" : "left";
      const fs = (f.font_size || 11) * k;
      const color = $("input[name=color]:checked").value;
      inner = v ? `<div class="val" dir="${rtl ? "rtl" : "ltr"}" style="font-size:${fs}px;text-align:${align};color:${color}">${esc(v)}</div>`
                : `<div class="val ph" style="font-size:${Math.max(10, fs * .85)}px;text-align:${align}">${TYPES[f.type]} – חסר</div>`;
    }
    el.innerHTML = `<span class="tag">${TYPES[f.type]}${p ? " · " + esc(p.label) : FREE_TYPES.has(f.type) ? "" : " · ללא חותם"}</span>${inner}<span class="rs"></span>`;
    makeDraggable(el, f, pageEl, pg);
    pageEl.appendChild(el);
    if (f.uid === selected) showBar(f, el, pageEl);
  });
}
$$("input[name=color]").forEach(r => r.onchange = renderFields);

function makeDraggable(el, f, pageEl, pg) {
  el.addEventListener("pointerdown", e => {
    e.stopPropagation();
    if (selected !== f.uid) { selected = f.uid; renderFields(); }
    const target = $(".field.sel", pageEl) || el;   // אחרי רינדור מחדש האלמנט הוחלף
    const resize = e.target.classList.contains("rs");
    const k = pg.w / pageEl.clientWidth, sx = e.clientX, sy = e.clientY, r0 = [...f.rect], fs0 = f.font_size || 11;
    const isText = !IMG_TYPES.has(f.type);
    let moved = false;
    const mv = ev => {
      const dx = (ev.clientX - sx) * k, dy = (ev.clientY - sy) * k;
      if (Math.abs(dx) + Math.abs(dy) > 1) moved = true;
      if (resize && isText) {   // בטקסט: גרירת הפינה משנה את גודל הגופן
        const h0 = r0[3] - r0[1];
        f.font_size = Math.round(Math.max(6, Math.min(36, fs0 * (h0 - dy) / h0)) * 2) / 2;
        f.rect = [...r0]; renderFields(); return;
      }
      if (resize) f.rect = [Math.min(r0[0] + dx, r0[2] - 12), r0[1], r0[2], Math.max(r0[3] + dy, r0[1] + 8)];
      else f.rect = [r0[0] + dx, r0[1] + dy, r0[2] + dx, r0[3] + dy];
      target.style.left = f.rect[0] / pg.w * 100 + "%"; target.style.top = f.rect[1] / pg.h * 100 + "%";
      target.style.width = (f.rect[2] - f.rect[0]) / pg.w * 100 + "%"; target.style.height = (f.rect[3] - f.rect[1]) / pg.h * 100 + "%";
      $(".fbar")?.remove();
    };
    const up = () => { window.removeEventListener("pointermove", mv); window.removeEventListener("pointerup", up); if (moved) renderFields(); };
    window.addEventListener("pointermove", mv); window.addEventListener("pointerup", up);
  });
}

function select(uid) { selected = uid; renderFields(); }

function showBar(f, el, pageEl) {
  const bar = document.createElement("div"); bar.className = "fbar";
  const opts = [`<option value="">ללא חותם</option>`, ...profiles.map(p => `<option value="${p.id}" ${p.id === f.signer ? "selected" : ""}>${esc(p.label)}</option>`)].join("");
  const topts = Object.entries(TYPES).map(([k, v]) => `<option value="${k}" ${k === f.type ? "selected" : ""}>${v}</option>`).join("");
  bar.innerHTML = `<select class="s">${opts}</select><select class="t">${topts}</select>
    ${IMG_TYPES.has(f.type) ? "" : `<button class="m" title="הקטן גופן">A-</button><button class="p" title="הגדל גופן">A+</button>
    <input class="v" placeholder="טקסט אחר (אופציונלי)" value="${esc(f.value || "")}">`}
    <button class="d" title="שכפל">⧉</button><button class="x" title="מחק">🗑</button>`;
  bar.style.top = (el.offsetTop + el.offsetHeight + 8) + "px";
  bar.style.right = Math.max(0, pageEl.clientWidth - el.offsetLeft - el.offsetWidth) + "px";
  bar.addEventListener("pointerdown", e => e.stopPropagation());
  $(".s", bar).onchange = e => { f.signer = e.target.value || null; f.manual = true; renderFields(); };
  $(".t", bar).onchange = e => { resizeForType(f, e.target.value); f.type = e.target.value; renderFields(); };
  const fs = d => { f.font_size = Math.max(6, Math.min(30, (f.font_size || 11) + d)); renderFields(); };
  if ($(".m", bar)) { $(".m", bar).onclick = () => fs(-1); $(".p", bar).onclick = () => fs(1); }
  if ($(".v", bar)) $(".v", bar).oninput = e => { f.value = e.target.value; const v = el.querySelector(".val"); if (v) { v.textContent = valueFor(f) || TYPES[f.type] + " – חסר"; } };
  if ($(".v", bar)) $(".v", bar).onchange = () => renderFields();
  $(".d", bar).onclick = () => {
    const h = f.rect[3] - f.rect[1];
    const n = { ...f, uid: Math.random().toString(36).slice(2), rect: [f.rect[0], f.rect[1] + h + 6, f.rect[2], f.rect[3] + h + 6], manual: true };
    const other = profiles.find(p => p.id !== f.signer)?.id;
    if (other) n.signer = other;
    doc.fields.push(n); selected = n.uid; renderFields();
  };
  $(".x", bar).onclick = () => { doc.fields = doc.fields.filter(x => x !== f); selected = null; renderFields(); };
  pageEl.appendChild(bar);
}

function resizeForType(f, t) {
  const [x0, , x1, y1] = f.rect;
  if (t === "signature") f.rect = [x1 - 140, y1 - 40, x1, y1];
  else if (t === "stamp") f.rect = [x1 - 72, y1 - 72, x1, y1];
  else if (IMG_TYPES.has(f.type)) f.rect = [x1 - 150, y1 - 17, x1, y1];
}

document.addEventListener("keydown", e => {
  if (e.key === "Escape") { placing = null; updPlacing(); select(null); }
  if ((e.key === "Delete" || e.key === "Backspace") && selected && !/INPUT|SELECT/.test(document.activeElement.tagName)) {
    doc.fields = doc.fields.filter(x => x.uid !== selected); selected = null; renderFields();
  }
});

/* ---------------------------------------------------------------- יצירת מסמך */
async function signDoc() {
  const active = doc.fields.filter(f => f.signer || FREE_TYPES.has(f.type));
  const missing = active.filter(f => IMG_TYPES.has(f.type) ? !(profById(f.signer) || {})[f.type] : !valueFor(f));
  if (!active.length) return alert("אין שדות לחתימה. בחרו מי חותם או הוסיפו פרטים ידנית.");
  if (missing.length && !confirm(`ל-${missing.length} שדות אין ערך (למשל ${TYPES[missing[0].type]}) והם יישארו ריקים. להמשיך?`)) return;
  busy(true, "חותם על המסמך…");
  try {
    const fields = active.map(f => {
      fitText(f);
      const p = profById(f.signer) || {};
      return { page: f.page, rect: f.rect, rtl: f.rtl !== false, font_size: f.font_size || 11,
        image: IMG_TYPES.has(f.type) ? p[f.type] || "" : "", value: IMG_TYPES.has(f.type) ? "" : valueFor(f) };
    }).filter(f => f.image || f.value);
    const out = await SignPdf.build(doc.bytes.slice(), fields, doc.viewports, $("input[name=color]:checked").value);
    const name = doc.name.replace(/\.pdf$/i, "") + " - חתום.pdf";
    const blob = new Blob([out], { type: "application/pdf" });
    const file = new File([blob], name, { type: "application/pdf" });
    const url = URL.createObjectURL(blob);
    const canShare = navigator.canShare && navigator.canShare({ files: [file] });
    modal(`<div class="done">
      <svg class="stampmark" viewBox="0 0 92 92"><circle cx="46" cy="46" r="42"/><path d="M28 47l12 12 24-26"/></svg>
      <h3>המסמך חתום</h3><p class="hint">${esc(name)}</p>
      <div class="share-row">
        ${canShare ? `<button class="primary" id="mShare">שיתוף או שמירה בקבצים</button>` : ""}
        <a href="${url}" download="${esc(name)}" id="mDl"><button class="${canShare ? "" : "primary"}" style="width:100%">הורדה / פתיחה</button></a>
        <button class="ghost" id="mClose">סגירה</button>
      </div></div>`);
    if (canShare) $("#mShare").onclick = () => navigator.share({ files: [file], title: name }).catch(() => {});
    $("#mClose").onclick = () => { closeModal(); setTimeout(() => URL.revokeObjectURL(url), 60000); };
  } catch (e) { console.error(e); alert("שגיאה ביצירת המסמך: " + (e.message || e)); }
  finally { busy(false); }
}
$("#btnSign").onclick = signDoc;
$("#btnSignTop").onclick = signDoc;
$("#sheetHandle").onclick = () => $("#sheet").classList.toggle("open");
$(".sheet-summary .doc-head").onclick = () => $("#sheet").classList.toggle("open");
$("#cancelPlace").onclick = () => { placing = null; updPlacing(); };

/* ---------------------------------------------------------------- העברת חותמים */
$("#importFile").onchange = async e => {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    const list = Array.isArray(data) ? data : data.profiles;
    const newOrg = !Array.isArray(data) && data.org ? { name: String(data.org.name || ""), number: String(data.org.number || "") } : null;
    if (!Array.isArray(list) || !list.every(p => p && typeof p === "object" && p.id)) throw new Error("קובץ לא תקין");
    const clean = list.map(p => ({ id: String(p.id), label: String(p.label || ""), first_name: String(p.first_name || ""),
      last_name: String(p.last_name || ""), full_name: String(p.full_name || ""), role: String(p.role || ""),
      id_number: String(p.id_number || ""),
      signature: /^data:image\/(png|jpeg);base64,/.test(p.signature || "") ? p.signature : "",
      stamp: /^data:image\/(png|jpeg);base64,/.test(p.stamp || "") ? p.stamp : "" }));
    if (!confirm(`לייבא ${clean.length} חותמים? הפרטים הקיימים בטלפון יוחלפו.`)) return;
    profiles = clean; await store.set("profiles", profiles); renderProfiles();
    if (newOrg) { org = newOrg; await store.set("org", org); renderOrg(); }
    alert("✓ החותמים יובאו");
  } catch (err) { alert("לא הצלחתי לקרוא את הקובץ: " + err.message); }
};
$("#exportProfiles").onclick = async () => {
  const blob = new Blob([JSON.stringify({ profiles, org })], { type: "application/json" });
  const file = new File([blob], "חותמים.json", { type: "application/json" });
  if (navigator.canShare && navigator.canShare({ files: [file] })) return navigator.share({ files: [file] }).catch(() => {});
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "חותמים.json"; a.click();
};


/* ---------------------------------------------------------------- פרטי הארגון */
function renderOrg() {
  $$("#orgCard input[data-o]").forEach(inp => {
    inp.value = org[inp.dataset.o] || "";
    inp.oninput = () => { org[inp.dataset.o] = inp.value; saveOrg(); };
  });
}
let orgTimer;
function saveOrg() {
  clearTimeout(orgTimer);
  orgTimer = setTimeout(async () => {
    await store.set("org", org);
    $("#saved").textContent = "✓ נשמר";
    setTimeout(() => $("#saved").textContent = "", 1500);
  }, 400);
}

/* ---------------------------------------------------------------- התחלה */
(async () => {
  profiles = (await store.get("profiles")) || DEFAULT_PROFILES();
  org = (await store.get("org")) || org;
  renderProfiles(); renderOrg();
  if (!profiles.some(p => p.first_name || p.full_name)) $$(".tab")[1].click();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if ("serviceWorker" in navigator && location.protocol !== "file:") navigator.serviceWorker.register("sw.js").catch(() => {});
})();
