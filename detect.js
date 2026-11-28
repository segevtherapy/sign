/* זיהוי שדות במסמך – רץ כולו על המכשיר (גרסת JavaScript של engine.py) */
"use strict";
(function (global) {
  const HEB_RE = /[֐-׿]/;
  const HB = "(?<![\\u0590-\\u05FFA-Za-z])";
  const HP = HB + "[והבל]?";
  const HE = "(?![\\u0590-\\u05FFA-Za-z])";
  const FILLER = new Set(["_", ".", "…", "‥", "-", "–", "—"]);

  const RAW = [
    ["org_name", HB + "שם\\s+(?:ה)?(?:עמותה|חברה|רשות|מוסד|ארגון|גוף|תאגיד|מציע|ספק|עסק|מלכ\"ר)(?:\\s*/\\s*(?:ה)?(?:עמותה|חברה|רשות|מוסד|ארגון|גוף|תאגיד))*" + HE],
    ["org_number", HB + "(?:מס(?:פר|['׳])?\\s*(?:ה)?(?:עמותה|חברה|רשות|מוסד|ארגון|גוף|תאגיד)(?:\\s*/\\s*(?:ה)?(?:עמותה|חברה|רשות|מוסד|ארגון|גוף|תאגיד))*|ח\\s?[.\"'״׳]\\s?פ\\.?|ע\\s?[.\"'״׳]\\s?ר\\.?|מספר\\s+רישום)" + HE],
    ["full_name", HB + "(?:שם|שמות)\\s+(?:ה)?(?:מורש(?:ה|י|ית|ות)|חותמים|חותם|חותמת)(?:\\s+(?:ה)?חתימה)?" + HE],
    ["signature", HP + "חתימ(?:ה|ת|ות)\\s+(?:ה)?(?:מורש(?:ה|י|ית|ות)|חותמים)(?:\\s+(?:ה)?חתימה)?" + HE],
    ["ignore", HB + "מורש(?:ה|י|ות)\\s+ה?חתימה" + HE],
    ["ignore", HB + "(?:זכויות|זכות|בעלי)\\s+(?:ה)?חתימה" + HE],
    ["ignore", HB + "שם\\s+ה(?:חברה|מציע|ספק|לקוח|עסק|תאגיד|פרויקט|מסמך|קובץ|בנק|סניף)" + HE],
    ["date", HP + "תאריך(?:\\s+ה?חתימה)?" + HE],
    ["date", "\\b(?:Date|DATE)\\b"],
    ["first_name", HB + "שם\\s+פרטי" + HE],
    ["first_name", "\\b[Ff]irst\\s*[Nn]ame\\b"],
    ["full_name", HB + "שם\\s+ו?שם\\s+משפחה" + HE],
    ["full_name", HB + "שם\\s+מלא" + HE],
    ["full_name", HB + "שם\\s+(?:ה)?(?:חותם|חותמת|מורשה(?:\\s+ה?חתימה)?|נציג|מצהיר|מצהירה|עובד|עובדת|מבקש|מבקשת|מתחייב|ממלא|ממלאת)" + HE],
    ["last_name", HB + "שם\\s+(?:ה)?משפחה" + HE],
    ["last_name", "\\b(?:[Ll]ast\\s*[Nn]ame|[Ss]urname|[Ff]amily\\s*[Nn]ame)\\b"],
    ["full_name", "\\b[Ff]ull\\s*[Nn]ame\\b"],
    ["full_name", HB + "שם(?=\\s*[:_.…]|\\s*$)"],
    ["full_name", "\\b(?:Name|NAME)(?=\\s*[:_.]|\\s*$)"],
    ["id", HB + "(?:מס(?:פר|['׳])?\\s*)?תעודת\\s+(?:ה)?זהות" + HE],
    ["id", HB + "מס(?:פר|['׳])?\\s*(?:ה)?זהות" + HE],
    ["id", HB + "(?:מס(?:פר|['׳])?\\s*)?ת\\s?[\"'״׳.]{1,2}\\s?ז\\.?(?![\\u0590-\\u05FF])"],
    ["id", "\\bI\\.?D\\.?(?:\\s*(?:No\\.?|Number|#))?(?![A-Za-z])"],
    ["role", HP + "תפקיד(?:ו|ה)?" + HE],
    ["role", "\\b(?:Title|TITLE|Position|POSITION|Role|ROLE)(?=\\s*[:_.]|\\s*$)"],
    ["stamp", HP + "חותמת(?:\\s+ה?(?:חברה|תאגיד))?" + HE],
    ["stamp", "\\b(?:[Ss]tamp|[Ss]eal|STAMP|SEAL)\\b"],
    ["signature", HP + "חתימ(?:ה|ת|ות)(?:\\s+(?:ה?חותם|ה?מורשה|ה?מצהיר|ה?עובד|ה?מבקש|ה?לקוח|ה?מציע))?" + HE],
    ["signature", "\\b[Ss]ignature\\b|\\bSIGNATURE\\b|\\b[Ss]igned\\b|\\b[Ss]ign\\s+here\\b"],
  ];
  const PATTERNS = RAW.map(([t, p]) => [t, new RegExp(p, "g")]);
  const TEXT_TYPES = new Set(["full_name", "first_name", "last_name", "role", "id", "date", "org_name", "org_number"]);
  const ORG_TYPES = new Set(["org_name", "org_number"]);

  /* ---------- מבנה גאומטרי ---------- */
  class R {
    constructor(x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity) { this.x0 = x0; this.y0 = y0; this.x1 = x1; this.y1 = y1; }
    get w() { return this.x1 - this.x0; } get h() { return this.y1 - this.y0; }
    get empty() { return !(this.x1 > this.x0 && this.y1 > this.y0); }
    union(o) { return new R(Math.min(this.x0, o.x0), Math.min(this.y0, o.y0), Math.max(this.x1, o.x1), Math.max(this.y1, o.y1)); }
    inter(o) { const r = new R(Math.max(this.x0, o.x0), Math.max(this.y0, o.y0), Math.min(this.x1, o.x1), Math.min(this.y1, o.y1)); return r; }
    intersects(o) { return !this.inter(o).empty; }
    contains(o) { return o.x0 >= this.x0 && o.x1 <= this.x1 && o.y0 >= this.y0 && o.y1 <= this.y1; }
    containsPt(x, y) { return x >= this.x0 && x <= this.x1 && y >= this.y0 && y <= this.y1; }
    area() { return this.empty ? 0 : this.w * this.h; }
    pad(a, b, c, d) { return new R(this.x0 + a, this.y0 + b, this.x1 + c, this.y1 + d); }
  }

  /* שורות טקסט ברמת תו (קירוב לפי רוחב הפריט) */
  async function pageLines(page, vp) {
    const tc = await page.getTextContent();
    const items = [];
    for (const it of tc.items) {
      if (!it.str || !it.str.trim() && it.str.length < 2) continue;
      const t = pdfjsLib.Util.transform(vp.transform, it.transform);
      const fh = Math.hypot(t[2], t[3]) || Math.abs(it.height) || 10;
      const x = t[4], base = t[5];
      const w = it.width * vp.scale;
      items.push({ str: it.str, x0: x, x1: x + w, base, fh, rtl: it.dir === "rtl" || (HEB_RE.test(it.str) && it.dir !== "ltr") });
    }
    // שורות לפי קו בסיס
    items.sort((a, b) => a.base - b.base || a.x0 - b.x0);
    const rows = [];
    for (const it of items) {
      const row = rows.find(r => Math.abs(r.base - it.base) < Math.max(2, it.fh * 0.35));
      if (row) row.items.push(it); else rows.push({ base: it.base, items: [it] });
    }
    const lines = [];
    for (const row of rows) {
      const rtl = row.items.some(i => HEB_RE.test(i.str));
      // פיצול לשורות לפי רווחים גדולים (עמודות נפרדות)
      const sorted = row.items.slice().sort((a, b) => rtl ? b.x1 - a.x1 : a.x0 - b.x0);
      let groups = [[sorted[0]]];
      for (let k = 1; k < sorted.length; k++) {
        const prev = groups[groups.length - 1][groups[groups.length - 1].length - 1], it = sorted[k];
        const gap = rtl ? prev.x0 - it.x1 : it.x0 - prev.x1;
        if (gap > Math.max(it.fh, prev.fh) * 4) groups.push([it]); else groups[groups.length - 1].push(it);
      }
      for (const g of groups) {
        let text = "", boxes = [], size = 0;
        g.forEach((it, idx) => {
          const n = it.str.length, cw = (it.x1 - it.x0) / Math.max(1, n);
          const y0 = it.base - it.fh * 0.82, y1 = it.base + it.fh * 0.22;
          if (idx > 0) {
            const prev = g[idx - 1];
            const gap = rtl ? prev.x0 - it.x1 : it.x0 - prev.x1;
            if (gap > it.fh * 0.15 && !text.endsWith(" ") && !it.str.startsWith(" ")) {
              text += " ";
              boxes.push(rtl ? new R(it.x1, y0, prev.x0, y1) : new R(prev.x1, y0, it.x0, y1));
            }
          }
          for (let c = 0; c < n; c++) {
            // בפריט RTL התו הראשון (לוגית) נמצא בצד ימין
            const bx = it.rtl ? new R(it.x1 - (c + 1) * cw, y0, it.x1 - c * cw, y1) : new R(it.x0 + c * cw, y0, it.x0 + (c + 1) * cw, y1);
            boxes.push(bx);
          }
          text += it.str;
          size = Math.max(size, it.fh);
        });
        if (text.trim()) lines.push({ text, boxes, size, baseline: row.base });
      }
    }
    return lines;
  }

  /* קווים מצוירים מתוך רשימת הפקודות של הדף */
  async function drawnLines(page, vp) {
    const res = [];
    try {
      const ol = await page.getOperatorList();
      const O = pdfjsLib.OPS, U = pdfjsLib.Util;
      let ctm = [1, 0, 0, 1, 0, 0]; const stack = [];
      const tp = p => U.applyTransform(p, U.transform(vp.transform, ctm));
      const seg = (a, b) => {
        const p = tp(a), q = tp(b);
        if (Math.abs(p[1] - q[1]) < 1.2 && Math.abs(p[0] - q[0]) > 25) res.push([Math.min(p[0], q[0]), Math.max(p[0], q[0]), (p[1] + q[1]) / 2]);
      };
      for (let i = 0; i < ol.fnArray.length; i++) {
        const fn = ol.fnArray[i], a = ol.argsArray[i];
        if (fn === O.save) stack.push(ctm.slice());
        else if (fn === O.restore) ctm = stack.pop() || ctm;
        else if (fn === O.transform) ctm = U.transform(ctm, a);
        else if (fn === O.constructPath) {
          const ops = a[0], co = a[1]; let ci = 0, cur = null;
          for (const op of ops) {
            if (op === O.moveTo) { cur = [co[ci], co[ci + 1]]; ci += 2; }
            else if (op === O.lineTo) { const p = [co[ci], co[ci + 1]]; ci += 2; if (cur) seg(cur, p); cur = p; }
            else if (op === O.rectangle) {
              const [x, y, w, h] = co.slice(ci, ci + 4); ci += 4;
              const p = tp([x, y]), q = tp([x + w, y + h]);
              const rx0 = Math.min(p[0], q[0]), rx1 = Math.max(p[0], q[0]), ry0 = Math.min(p[1], q[1]), ry1 = Math.max(p[1], q[1]);
              if (ry1 - ry0 < 2.5 && rx1 - rx0 > 25) res.push([rx0, rx1, (ry0 + ry1) / 2]);
            }
            else if (op === O.curveTo) ci += 6;
            else if (op === O.curveTo2 || op === O.curveTo3) ci += 4;
          }
        }
      }
    } catch (e) { console.warn("drawn lines", e); }
    return res;
  }

  function underlines(lines, drawn) {
    const pts = [];
    for (const ln of lines) for (let i = 0; i < ln.text.length; i++) if (FILLER.has(ln.text[i])) pts.push([ln.baseline, ln.boxes[i].x0, ln.boxes[i].x1]);
    pts.sort((a, b) => Math.round(a[0]) - Math.round(b[0]) || a[1] - b[1]);
    const res = []; let s = null;
    const flush = () => { if (s && s[3] >= 4 && s[2] - s[1] >= 18) res.push([s[1], s[2], s[0] + 1]); };
    for (const [base, x0, x1] of pts) {
      if (s && Math.abs(base - s[0]) < 1.6 && x0 - s[2] < 4 && x0 >= s[1] - 1) { s[2] = Math.max(s[2], x1); s[3]++; continue; }
      flush(); s = [base, x0, x1, 1];
    }
    flush();
    return res.concat(drawn);
  }

  function findLabels(lines) {
    const found = [];
    lines.forEach((ln, li) => {
      const text = ln.text;
      const variants = [[text, false]];
      if (HEB_RE.test(text)) variants.push([[...text].reverse().join(""), true]);
      for (const [vt, rev] of variants) {
        const taken = new Array(vt.length).fill(false), hits = [];
        for (const [t, rx] of PATTERNS) {
          rx.lastIndex = 0; let m;
          while ((m = rx.exec(vt))) {
            const s = m.index, e = s + m[0].length;
            if (e === s) { rx.lastIndex++; continue; }
            if (taken.slice(s, e).some(Boolean)) continue;
            for (let k = s; k < e; k++) taken[k] = true;
            if (t !== "ignore") hits.push([t, s, e]);
          }
        }
        if (!hits.length) continue;
        const n = vt.length, starts = hits.map(h => h[1]).sort((a, b) => a - b);
        const rest = [...vt].map((ch, k) => taken[k] ? " " : ch).join("");
        const restWords = rest.split(/[\s:：/|,.()\-–_]+/).filter(w => w.length >= 2).length;
        for (const [t, s, e] of hits) {
          const chained = starts.some(st => st >= e && ["", "ו", "/", "-", "+"].includes(vt.slice(e, st).trim()));
          let r = new R();
          for (let k = s; k < e; k++) {
            const idx = rev ? n - 1 - k : k;
            if (text[idx] && text[idx].trim()) r = r.union(ln.boxes[idx]);
          }
          if (r.empty) continue;
          const after = rev ? [...text.slice(0, n - e)].reverse().join("") : text.slice(e);
          const before = rev ? text.slice(n - s) : text.slice(0, s);
          found.push({ type: t, rect: r, line: li, rtl: HEB_RE.test(vt.slice(s, e)), after, before, chained, restWords, size: ln.size, baseline: ln.baseline });
        }
        break;
      }
    });
    return found;
  }

  function isFormLabel(lab) {
    const a = lab.after.trim(), b = lab.before.trim();
    if (lab.chained || lab.restWords <= 1) return true;
    if (a && (":：|/(".includes(a[0]) || FILLER.has(a[0]))) return true;
    if (!a) return !b || FILLER.has(b[b.length - 1]) || ":：|".includes(b[b.length - 1]);
    return false;
  }

  function obstaclesOf(lines) {
    const res = [];
    for (const ln of lines) for (let i = 0; i < ln.text.length; i++) {
      const c = ln.text[i];
      if (c.trim() && !FILLER.has(c) && c !== ":" && c !== "：") res.push(ln.boxes[i]);
    }
    return res;
  }

  function textIn(rect, obstacles, exclude) {
    for (const o of obstacles) {
      if (o.intersects(rect) && !(exclude && exclude.contains(o))) {
        const it = o.inter(rect);
        if (it.area() > 0.5 * o.area()) return true;
      }
    }
    return false;
  }

  function freeSpan(lab, obstacles, pw) {
    const B = lab.rect, m = 28;
    if (lab.rtl) {
      let lim = m;
      for (const o of obstacles) if (o.x1 <= B.x0 - 1 && o.y1 > B.y0 + 2 && o.y0 < B.y1 - 2) lim = Math.max(lim, o.x1);
      return [lim, B.x0 - 3];
    }
    let lim = pw - m;
    for (const o of obstacles) if (o.x0 >= B.x1 + 1 && o.y1 > B.y0 + 2 && o.y0 < B.y1 - 2) lim = Math.min(lim, o.x0);
    return [B.x1 + 3, lim];
  }

  function valueArea(lab, uls, obstacles, pw, labelRects) {
    const B = lab.rect, h = B.h, rtl = lab.rtl;
    const nonLabel = obstacles.filter(o => !labelRects.some(L => L.contains(o)));
    let best = null;
    for (const [x0, x1, y] of uls) {
      if (!(y >= B.y0 + h * 0.3 && y <= B.y1 + h * 0.9)) continue;
      let gap, between;
      if (rtl) { if (x1 > B.x0 + 4 || B.x0 - x1 > 260) continue; gap = B.x0 - x1; between = new R(x1 + 1, B.y0 + 2, B.x0 - 1, B.y1 - 2); }
      else { if (x0 < B.x1 - 4 || x0 - B.x1 > 260) continue; gap = x0 - B.x1; between = new R(B.x1 + 1, B.y0 + 2, x0 - 1, B.y1 - 2); }
      if (between.w > 3 && textIn(between, nonLabel, B)) continue;
      if (!best || gap < best[0]) best = [gap, x0, x1, y];
    }
    if (best) {
      const extras = []; let [, bx0, bx1, by] = best;
      while (extras.length < 3) {
        let nxt = null;
        for (const [x0, x1, y] of uls) {
          if (Math.abs(y - by) > 2) continue;
          const gap = rtl ? bx0 - x1 : x0 - bx1;
          if (gap > 2 && gap < 160) {
            const btw = rtl ? new R(x1, B.y0 + 2, bx0, B.y1 - 2) : new R(bx1, B.y0 + 2, x0, B.y1 - 2);
            if (!textIn(btw, obstacles) && (!nxt || gap < nxt[0])) nxt = [gap, x0, x1];
          }
        }
        if (!nxt) break;
        extras.push([nxt[1], nxt[2]]); bx0 = nxt[1]; bx1 = nxt[2];
      }
      lab.extras = extras;
      return [best[1], best[2], best[3], "line"];
    }
    for (const [x0, x1, y] of uls) {   // קו מעל התווית
      if (y >= B.y0 - 40 && y <= B.y0 + 1) {
        const ov = Math.min(x1, B.x1) - Math.max(x0, B.x0);
        if (ov > Math.min(B.w * 0.5, 10) || (x0 - 10 <= (B.x0 + B.x1) / 2 && (B.x0 + B.x1) / 2 <= x1 + 10)) return [x0, x1, y, "above"];
      }
    }
    let [fx0, fx1] = freeSpan(lab, obstacles, pw);
    if (fx1 - fx0 >= 40) {
      if (rtl) fx0 = Math.max(fx0 + 4, fx1 - 190); else fx1 = Math.min(fx1 - 4, fx0 + 190);
      return [fx0, fx1, lab.baseline + 1, "space"];
    }
    return [B.x0 - 30, B.x1 + 30, B.y1 + h + 4, "below"];
  }

  function textInside(lines, rect) {
    const out = [];
    for (const ln of lines) {
      let t = "";
      for (let i = 0; i < ln.text.length; i++) {
        const b = ln.boxes[i];
        if (rect.containsPt((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2)) t += ln.text[i];
      }
      t = t.replace(/^[\s_.…:]+|[\s_.…:]+$/g, "");
      if (t.length >= 2) out.push(t);
    }
    return out.join(" ");
  }

  function makeRect(t, x0, x1, yb, how, rtl, fs, obstacles, uls) {
    if (TEXT_TYPES.has(t)) return [x0, yb - fs * 1.45, x1, yb + 1];
    if (t === "signature") {
      const W = Math.min(150, Math.max(70, x1 - x0));
      let cx0 = rtl ? x1 - W : x0;
      if (how === "above" || how === "below" || x1 - x0 < 170) cx0 = (x0 + x1) / 2 - W / 2;
      const above = obstacles.filter(o => o.x1 > cx0 && o.x0 < cx0 + W && o.y1 < yb - fs * 0.9).map(o => o.y1)
        .concat(uls.filter(([ux0, ux1, y]) => ux1 > cx0 && ux0 < cx0 + W && y < yb - 4).map(u => u[2] + fs));
      const H = above.length ? Math.max(24, Math.min(42, yb + 6 - Math.max(...above) - 2)) : 42;
      return [cx0, yb - H + 6, cx0 + W, yb + 6];
    }
    const S = 72;
    const cx = (how === "above" || how === "below") ? (x0 + x1) / 2 : (rtl ? x1 - S / 2 - 10 : x0 + S / 2 + 10);
    return [cx - S / 2, yb - S * 0.7, cx + S / 2, yb + S * 0.3];
  }

  const norm = t => (t || "").replace(/["'״׳.,\-]/g, "").split(/\s+/).filter(Boolean);
  function matchProfile(text, profiles) {
    const words = new Set(norm(text));
    if (!words.size) return null;
    for (const p of profiles || []) {
      const f = norm(p.first_name), l = norm(p.last_name), full = norm(p.full_name);
      const inW = arr => arr.length && arr.every(w => words.has(w));
      if ((inW(f) && inW(l)) || inW(full)) return p.id;
    }
    return null;
  }

  function dedupe(fields) {
    const out = [];
    for (const f of fields) {
      const r = new R(...f.rect);
      const dup = out.some(g => g.page === f.page && g.type === f.type && r.inter(new R(...g.rect)).area() > 0.5 * Math.min(r.area(), new R(...g.rect).area()));
      if (!dup) out.push(f);
    }
    return out;
  }

  function separateSigStamp(fields) {
    for (const s of fields) {
      if (s.type !== "stamp") continue;
      for (const g of fields) {
        if (g.type === "signature" && g.page === s.page) {
          const sr = new R(...s.rect), gr = new R(...g.rect);
          if (sr.inter(gr).area() > 0.3 * gr.area()) {
            const dx = sr.w * 0.75 * (s.rtl ? -1 : 1);
            s.rect = [s.rect[0] + dx, s.rect[1], s.rect[2] + dx, s.rect[3]];
          }
        }
      }
    }
  }

  function assignBlocks(fields, pageWidths) {
    const blocks = []; let prevCols = null, cur = null;
    const newBlock = () => { blocks.push(new Set()); return blocks.length - 1; };
    const cx = f => (f.label_rect[0] + f.label_rect[2]) / 2;
    const pages = [...new Set(fields.map(f => f.page))].sort((a, b) => a - b);
    for (const pno of pages) {
      const pf = fields.filter(f => f.page === pno).sort((a, b) => a.label_rect[1] - b.label_rect[1]);
      const width = pageWidths[pno];
      const bands = [];
      for (const f of pf) {
        const last = bands[bands.length - 1];
        if (last && f.label_rect[1] - last[last.length - 1].label_rect[1] <= 70) last.push(f); else bands.push([f]);
      }
      for (const band of bands) {
        band.sort((a, b) => cx(b) - cx(a));
        let cols = [[band[0]]];
        for (const f of band.slice(1)) {
          const lc = cols[cols.length - 1];
          if (cx(lc[lc.length - 1]) - cx(f) > width * 0.22) cols.push([f]); else lc.push(f);
        }
        const nseg = Math.max(...band.map(f => f.seg || 0)) + 1;
        let real;
        if (nseg > 1) { cols = []; for (let k = 0; k < nseg; k++) cols.push(band.filter(f => (f.seg || 0) === k)); real = cols; }
        else real = cols.filter(c => c.filter(f => f.type !== "date").length >= 2);
        if (real.length >= 2) {
          const ids = prevCols && prevCols.length === cols.length ? prevCols : cols.map(() => newBlock());
          cols.forEach((c, k) => c.forEach(f => { f.block = ids[k]; blocks[ids[k]].add(f.type); }));
          prevCols = ids; cur = ids[ids.length - 1];
          continue;
        }
        prevCols = null;
        band.slice().sort((a, b) => Math.round(a.label_rect[1] / 6) - Math.round(b.label_rect[1] / 6) || b.label_rect[2] - a.label_rect[2])
          .forEach(f => {
            if (cur === null || (f.type !== "date" && blocks[cur].has(f.type))) cur = newBlock();
            f.block = cur; blocks[cur].add(f.type);
          });
      }
    }
  }

  async function detect(pdf, profiles, org) {
    let fields = [], hasText = false; const widths = [];
    for (let pno = 0; pno < pdf.numPages; pno++) {
      const page = await pdf.getPage(pno + 1);
      const vp = page.getViewport({ scale: 1 });
      widths.push(vp.width);
      const lines = await pageLines(page, vp);
      if (lines.length) hasText = true;
      const uls = underlines(lines, await drawnLines(page, vp));
      const obstacles = obstaclesOf(lines);
      let labels = findLabels(lines).filter(isFormLabel);
      const pageText = lines.map(l => l.text).join(" ");
      const orgNum = ((org && org.number) || "").replace(/\D/g, "");
      const orgWords = norm(org && org.name);
      const pageWords = new Set(norm(pageText));
      if (orgNum.length >= 5 && pageText.replace(/\D/g, "").includes(orgNum)) labels = labels.filter(l => l.type !== "org_number");
      if (orgWords.length && orgWords.every(w => pageWords.has(w))) labels = labels.filter(l => l.type !== "org_name");
      const labelRects = labels.map(l => l.rect.pad(-6, -1, 6, 1));
      for (const lab of labels) {
        const t = lab.type;
        if (t === "date" && /^\s*[:：]?\s*\d/.test(lab.after)) continue;   // תאריך כבר כתוב
        const [x0, x1, yb, how] = valueArea(lab, uls, obstacles, vp.width, labelRects);
        const fs = Math.max(9, Math.min(13, lab.size));
        const segs = [[x0, x1]].concat(lab.extras || []);
        segs.forEach(([sx0, sx1], k) => {
          const f = { page: pno, type: t, rtl: lab.rtl, font_size: Math.round(fs * 10) / 10,
            label_rect: [lab.rect.x0, lab.rect.y0, lab.rect.x1, lab.rect.y1], how, seg: k };
          if (TEXT_TYPES.has(t) && (how === "above" || how === "line")) {
            const probe = new R(sx0 + 1, yb - fs * 1.9, sx1 - 1, yb - 0.5);
            const existing = textInside(lines, probe);
            if (existing && !labelRects.some(L => L.intersects(probe) && L.inter(probe).area() > 0.3 * L.area())) { f.existing = existing; f.skip = true; }
          }
          let r = makeRect(t, sx0, sx1, yb, how, lab.rtl, fs, obstacles, uls);
          r = [Math.max(0, r[0]), Math.max(0, r[1]), Math.min(vp.width, r[2]), Math.min(vp.height, r[3])];
          f.rect = r;
          fields.push(f);
        });
      }
    }
    fields = dedupe(fields);
    separateSigStamp(fields.filter(f => !f.skip));
    assignBlocks(fields.filter(f => !ORG_TYPES.has(f.type)), widths);
    fields.forEach(f => { if (ORG_TYPES.has(f.type)) f.block = -1; });
    for (const f of fields) {
      if (!f.existing) continue;
      const pid = matchProfile(f.existing, profiles);
      if (pid) fields.forEach(g => { if (g.block === f.block) g.hint_signer = pid; });
    }
    fields = fields.filter(f => !f.skip);
    const order = [...new Set(fields.map(f => f.block).filter(b => b >= 0))].sort((a, b) => a - b);
    fields.forEach(f => { if (f.block >= 0) f.block = order.indexOf(f.block); });
    return { fields, hasText };
  }

  global.SignDetect = { detect };
})(window);
