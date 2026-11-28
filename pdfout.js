/* יצירת PDF חתום על המכשיר (pdf-lib) */
"use strict";
(function (global) {
  const HEB = /[֐-׿]/;
  const MIRROR = { "(": ")", ")": "(", "[": "]", "]": "[", "{": "}", "}": "{", "<": ">", ">": "<" };

  /* סדר חזותי לטקסט עברי (pdf-lib כותב משמאל לימין) */
  function visual(s) {
    if (!HEB.test(s)) return s;
    const ch = [...s];
    const type = c => HEB.test(c) ? "R" : /[A-Za-z0-9@]/.test(c) ? "L" : "N";
    const types = ch.map(type);
    // ניטרליים בין שני תווי L (למשל 12/05/2026 או a.b) נשארים L
    for (let i = 0; i < ch.length; i++) {
      if (types[i] !== "N") continue;
      let p = i - 1; while (p >= 0 && types[p] === "N") p--;
      let n = i + 1; while (n < ch.length && types[n] === "N") n++;
      types[i] = p >= 0 && n < ch.length && types[p] === "L" && types[n] === "L" ? "L" : "R";
    }
    const runs = [];
    ch.forEach((c, i) => {
      const last = runs[runs.length - 1];
      if (last && last.t === types[i]) last.s.push(c); else runs.push({ t: types[i], s: [c] });
    });
    return runs.reverse().map(r => r.t === "L" ? r.s.join("") : r.s.reverse().map(c => MIRROR[c] || c).join("")).join("");
  }

  function dataUrlBytes(url) {
    const b64 = url.split(",")[1], bin = atob(b64), out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function hexRgb(hex) {
    const n = parseInt(hex.replace("#", ""), 16);
    return PDFLib.rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
  }

  let fontBytes = null;
  async function loadFont() {
    if (!fontBytes) fontBytes = new Uint8Array(await (await fetch("fonts/Rubik-Regular.ttf")).arrayBuffer());
    return fontBytes;
  }

  /**
   * fields: [{page, type, rect:[x0,y0,x1,y1] (נק' מסך, y למטה), value, image, rtl, font_size}]
   * viewports: viewport בקנה מידה 1 לכל עמוד (pdf.js) – להמרת קואורדינטות
   */
  async function build(srcBytes, fields, viewports, color) {
    const doc = await PDFLib.PDFDocument.load(srcBytes, { ignoreEncryption: true });
    doc.registerFontkit(fontkit);
    const font = await doc.embedFont(await loadFont(), { subset: false });
    const pages = doc.getPages();
    const ink = hexRgb(color || "#000000");
    const imgCache = new Map();
    for (const f of fields) {
      const page = pages[f.page], vp = viewports[f.page];
      if (!page || !vp) continue;
      const [x0, y0, x1, y1] = f.rect;
      const [ax, ay] = vp.convertToPdfPoint(x0, y1);   // שמאל-תחתון
      const [bx, by] = vp.convertToPdfPoint(x1, y0);   // ימין-עליון
      const L = Math.min(ax, bx), B = Math.min(ay, by), W = Math.abs(bx - ax), H = Math.abs(by - ay);
      if (f.image) {
        let img = imgCache.get(f.image);
        if (!img) {
          img = f.image.startsWith("data:image/png") ? await doc.embedPng(dataUrlBytes(f.image)) : await doc.embedJpg(dataUrlBytes(f.image));
          imgCache.set(f.image, img);
        }
        const sc = Math.min(W / img.width, H / img.height);
        const w = img.width * sc, h = img.height * sc;
        page.drawImage(img, { x: L + (W - w) / 2, y: B + (H - h) / 2, width: w, height: h });
        continue;
      }
      const v = (f.value || "").trim();
      if (!v) continue;
      const fs = f.font_size || 11;
      // fontkit הופך בעצמו את סדר האותיות כשהכתב הראשון במחרוזת עברי – מקזזים על כך
      const firstScript = v.match(/[֐-׿A-Za-z]/);
      const vis = firstScript && HEB.test(firstScript[0]) ? [...visual(v)].reverse().join("") : visual(v);
      const tw = font.widthOfTextAtSize(vis, fs);
      const x = f.rtl !== false ? L + W - tw : L;          // עיגון לימין בעברית
      const yBase = B + fs * 0.28;                           // קו הבסיס מעט מעל תחתית התיבה
      page.drawText(vis, { x, y: yBase, size: fs, font, color: ink });
    }
    return await doc.save();
  }

  /* תמונה -> PDF (עמוד אחד, ברוחב A4) */
  async function imageToPdf(bytes, mime) {
    const doc = await PDFLib.PDFDocument.create();
    const img = mime.includes("png") ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
    const w = 595.28, h = w * img.height / img.width;
    const page = doc.addPage([w, h]);
    page.drawImage(img, { x: 0, y: 0, width: w, height: h });
    return await doc.save();
  }

  global.SignPdf = { build, imageToPdf, visual };
})(window);
