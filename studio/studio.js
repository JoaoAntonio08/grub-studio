// GRUB Studio: editor visual de temas do GRUB2 (gfxmenu), com simulador e gravação em vídeo.
// Tudo em um arquivo, sem dependências; funciona aberto direto (file://) ou pelo servidor.mjs.
"use strict";

const W = 1920, H = 1080;
const $ = (s) => document.querySelector(s);
const uid = () => Math.random().toString(36).slice(2, 9);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fmt = (n) => n.toFixed(1).replace(".", ",");

/* ===================== ZIP (store, sem compressão) ===================== */
const Zip = (() => {
  const TAB = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; TAB[n] = c >>> 0; }
  const crc32 = (u8) => { let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = TAB[(c ^ u8[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  function criar(arquivos) {
    const enc = new TextEncoder(), partes = [], central = [];
    let off = 0;
    const d = new Date();
    const hora = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const data = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    for (const a of arquivos) {
      const nome = enc.encode(a.caminho), dados = a.dados, crc = crc32(dados);
      const l = new DataView(new ArrayBuffer(30));
      l.setUint32(0, 0x04034b50, true); l.setUint16(4, 20, true); l.setUint16(6, 0x0800, true);
      l.setUint16(10, hora, true); l.setUint16(12, data, true); l.setUint32(14, crc, true);
      l.setUint32(18, dados.length, true); l.setUint32(22, dados.length, true); l.setUint16(26, nome.length, true);
      partes.push(new Uint8Array(l.buffer), nome, dados);
      const modo = (/\.sh$/.test(a.caminho) ? 0o100755 : 0o100644) >>> 0;
      const c = new DataView(new ArrayBuffer(46));
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, (3 << 8) | 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true);
      c.setUint16(12, hora, true); c.setUint16(14, data, true); c.setUint32(16, crc, true);
      c.setUint32(20, dados.length, true); c.setUint32(24, dados.length, true); c.setUint16(28, nome.length, true);
      c.setUint32(38, (modo << 16) >>> 0, true); c.setUint32(42, off, true);
      central.push(new Uint8Array(c.buffer), nome);
      off += 30 + nome.length + dados.length;
    }
    const tc = central.reduce((s, p) => s + p.length, 0);
    const f = new DataView(new ArrayBuffer(22));
    f.setUint32(0, 0x06054b50, true); f.setUint16(8, arquivos.length, true); f.setUint16(10, arquivos.length, true);
    f.setUint32(12, tc, true); f.setUint32(16, off, true);
    return new Blob([...partes, ...central, new Uint8Array(f.buffer)], { type: "application/zip" });
  }
  return { criar };
})();

/* ===================== Fontes ===================== */
const FONTES_GRUB = ["DejaVu Sans", "DejaVu Serif", "DejaVu Sans Mono", "Unifont"];
const FONTES_FUNDO = ["Segoe UI", "Verdana", "Georgia", "Consolas", "Impact", "Arial Black", "Trebuchet MS", "DejaVu Sans"];
function cssFonteGrub(f) {
  const pilha = {
    "DejaVu Sans": '"DejaVu Sans", Verdana, sans-serif',
    "DejaVu Serif": '"DejaVu Serif", Georgia, serif',
    "DejaVu Sans Mono": '"DejaVu Sans Mono", Consolas, monospace',
    "Unifont": 'Unifont, Consolas, monospace',
  }[f.familia] || `"${f.familia}", sans-serif`;
  const tam = f.familia === "Unifont" ? 16 : f.tamanho;
  return `${f.peso === "bold" ? "bold" : "normal"} ${tam}px ${pilha}`;
}
function nomeFonteGrub(f) {
  if (f.nome) return f.nome; // fonte .pf2 que veio com o tema: o nome é o de dentro do arquivo
  if (f.familia === "Unifont") return "Unifont Regular 16";
  return `${f.familia} ${f.peso === "bold" ? "Bold" : "Regular"} ${f.tamanho}`;
}
function lerNomeFonte(s) {
  const p = String(s || "").trim().split(/\s+/);
  const tamanho = parseInt(p.pop()) || 16;
  const estilo = (p.pop() || "Regular").toLowerCase();
  const familia = p.join(" ") || "DejaVu Sans";
  return { familia, peso: estilo.includes("bold") ? "bold" : "normal", tamanho };
}

/* ===================== Fontes .pf2 (bitmap do GRUB) ===================== */
// Formato: seções [nome 4 bytes][tamanho u32 BE][dados]; CHIX = índice (código u32, flags u8, offset u32);
// glifo no offset: largura u16, altura u16, xoff s16, yoff s16, avanço s16 e bits (MSB primeiro, sem padding de linha).
const cachePf2 = new Map();
function bytesDeDataURL(d) {
  const b = atob(d.slice(d.indexOf(",") + 1)), u = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
  return u;
}
function parsePf2(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const f = { idx: new Map(), asc: 0, desc: 0, nome: "", u8, dv };
  const str = (a, l) => { let s = ""; for (let k = a; k < a + l && u8[k]; k++) s += String.fromCharCode(u8[k]); return s; };
  let i = 0;
  while (i + 8 <= u8.length) {
    const nm = str(i, 4), len = dv.getUint32(i + 4), a = i + 8;
    if (nm === "DATA") break;
    if (nm === "NAME") f.nome = str(a, len);
    else if (nm === "ASCE") f.asc = dv.getUint16(a);
    else if (nm === "DESC") f.desc = dv.getUint16(a);
    else if (nm === "CHIX") for (let k = 0; k + 9 <= len; k += 9) f.idx.set(dv.getUint32(a + k), dv.getUint32(a + k + 5));
    i = a + len;
  }
  return f;
}
function glifo(f, cp) {
  let o = f.idx.get(cp); if (o === undefined) o = f.idx.get(63); if (o === undefined) return null;
  const d = f.dv;
  return { w: d.getUint16(o), h: d.getUint16(o + 2), xo: d.getInt16(o + 4), yo: d.getInt16(o + 6), dw: d.getInt16(o + 8), bits: o + 10 };
}
function pf2Carregada(asset) {
  if (!cachePf2.has(asset)) { try { cachePf2.set(asset, parsePf2(bytesDeDataURL(P.assets[asset]))); } catch { cachePf2.set(asset, null); } }
  return cachePf2.get(asset);
}
// Como o GRUB: nome exato; se não houver, a da mesma família com tamanho mais perto; se ainda não, a primeira carregada.
function pf2De(f) {
  if (!f || !P.fontes || !P.fontes.length) return null;
  const nome = nomeFonteGrub(f);
  let e = P.fontes.find((x) => x.nome === nome);
  if (!e && f.nome) {
    const a = lerNomeFonte(nome);
    e = P.fontes.map((x) => ({ x, n: lerNomeFonte(x.nome) })).filter((o) => o.n.familia === a.familia)
      .sort((p, q) => Math.abs(p.n.tamanho - a.tamanho) - Math.abs(q.n.tamanho - a.tamanho))[0]?.x || P.fontes[0];
  }
  return e ? pf2Carregada(e.asset) : null;
}
const cacheTxt = new Map();
function largPf2(p, txt) { let w = 0; for (const ch of txt) { const g = glifo(p, ch.codePointAt(0)); w += g ? g.dw : 0; } return w; }
function canvasPf2(p, txt, cor) {
  const chave = `${p.nome}|${cor}|${txt}`;
  if (cacheTxt.has(chave)) return cacheTxt.get(chave);
  const w = Math.max(1, largPf2(p, txt)), h = Math.max(1, p.asc + p.desc);
  const c = novoCanvas(w, h), g = c.getContext("2d"), im = g.createImageData(w, h);
  const n = parseInt(corHex(cor, "#ffffff").slice(1), 16), R = (n >> 16) & 255, G = (n >> 8) & 255, B = n & 255;
  let x = 0;
  for (const ch of txt) {
    const gl = glifo(p, ch.codePointAt(0)); if (!gl) continue;
    const ox = x + gl.xo, oy = p.asc - gl.yo - gl.h;
    let bit = 0;
    for (let yy = 0; yy < gl.h; yy++) for (let xx = 0; xx < gl.w; xx++, bit++) {
      if (!(p.u8[gl.bits + (bit >> 3)] & (0x80 >> (bit & 7)))) continue;
      const px = ox + xx, py = oy + yy; if (px < 0 || py < 0 || px >= w || py >= h) continue;
      const k = (py * w + px) * 4; im.data[k] = R; im.data[k + 1] = G; im.data[k + 2] = B; im.data[k + 3] = 255;
    }
    x += gl.dw;
  }
  g.putImageData(im, 0, 0);
  if (cacheTxt.size > 600) cacheTxt.clear();
  cacheTxt.set(chave, c);
  return c;
}
function metricas(f) {
  const p = pf2De(f); if (p) return { asc: p.asc, desc: p.desc };
  const t = f.familia === "Unifont" ? 16 : f.tamanho;
  return { asc: Math.round(t * 0.8), desc: Math.round(t * 0.22) };
}
function larguraTexto(g, f, txt) { const p = pf2De(f); if (p) return largPf2(p, txt); g.font = cssFonteGrub(f); return g.measureText(txt).width; }
function escrever(g, f, txt, x, base, cor) {
  const p = pf2De(f);
  if (p) { g.drawImage(canvasPf2(p, txt, cor), Math.round(x), Math.round(base - p.asc)); return; }
  g.font = cssFonteGrub(f); g.fillStyle = cor; g.textBaseline = "alphabetic"; g.textAlign = "left"; g.fillText(txt, x, base);
}

/* ===================== Estado ===================== */
function projetoPadrao() {
  return {
    versao: 1,
    nome: "horizonte",
    timeout: 10,
    padrao: 0,
    unidadesPx: false,
    corFundo: "#0a0e1a",
    camadas: [
      { id: uid(), tipo: "gradiente", nome: "Céu", visivel: true, opacidade: 100, mistura: "source-over", cor1: "#070a14", cor2: "#1a2147", angulo: 160 },
      { id: uid(), tipo: "brilho", nome: "Brilho violeta", visivel: true, opacidade: 55, mistura: "screen", cor: "#6d4cff", x: 1500, y: 160, raio: 760 },
      { id: uid(), tipo: "brilho", nome: "Brilho verde-água", visivel: true, opacidade: 30, mistura: "screen", cor: "#00c2a8", x: 260, y: 1000, raio: 700 },
      { id: uid(), tipo: "forma", nome: "Linha do horizonte", visivel: true, opacidade: 18, mistura: "screen", forma: "elipse", cor: "#9fb4ff", x: -200, y: 905, w: 2320, h: 420, raio: 0 },
      { id: uid(), tipo: "ruido", nome: "Granulado", visivel: true, opacidade: 6, mistura: "overlay" },
      { id: uid(), tipo: "vinheta", nome: "Vinheta", visivel: true, opacidade: 60, mistura: "source-over", intensidade: 70 },
    ],
    componentes: [
      { id: uid(), tipo: "label", nome: "Título", visivel: true, x: 0, y: 236, w: 1920, h: 44, texto: "Escolha o sistema", fonte: { familia: "DejaVu Sans", peso: "bold", tamanho: 30 }, cor: "#eef1ff", align: "center", timeout: false },
      {
        id: uid(), tipo: "boot_menu", nome: "Menu de boot", visivel: true, x: 560, y: 320, w: 800, h: 380,
        fonte: { familia: "DejaVu Sans", peso: "normal", tamanho: 22 }, fonteSel: { familia: "DejaVu Sans", peso: "bold", tamanho: 22 },
        cor: "#aab3d6", corSel: "#ffffff", iconeW: 40, iconeH: 40, iconeEsp: 18, itemH: 56, itemPad: 14, itemEsp: 14, maxItens: 0,
        sel: { modo: "gerado", cor: "#7aa2ff", opacidade: 22, raio: 12, borda: 1, corBorda: "#9fbaff", opBorda: 55 },
        painel: { ativo: true, modo: "gerado", cor: "#0d1226", opacidade: 72, raio: 22, borda: 1, corBorda: "#ffffff", opBorda: 10 },
      },
      { id: uid(), tipo: "label", nome: "Contagem", visivel: true, x: 0, y: 728, w: 1920, h: 28, texto: "Iniciando em %d s", fonte: { familia: "DejaVu Sans", peso: "normal", tamanho: 18 }, cor: "#8f99c2", align: "center", timeout: true },
      { id: uid(), tipo: "progress_bar", nome: "Barra da contagem", visivel: true, x: 810, y: 768, w: 300, h: 6, corFrente: "#7aa2ff", corFundo: "#1b2142", corBorda: "#1b2142", timeout: true },
      { id: uid(), tipo: "label", nome: "Dica de teclas", visivel: true, x: 0, y: 1020, w: 1920, h: 24, texto: "@KEYMAP_SHORT@", fonte: { familia: "DejaVu Sans", peso: "normal", tamanho: 14 }, cor: "#56608a", align: "center", timeout: false },
    ],
    entradas: [
      { titulo: "Zorin OS", classe: "zorin" },
      { titulo: "Opções avançadas para Zorin OS", classe: "" },
      { titulo: "Windows Boot Manager (em /dev/nvme0n1p1)", classe: "windows" },
      { titulo: "Configurações de firmware UEFI", classe: "efi" },
    ],
    icones: { cor: "#e8ecff", custom: {} },
    fontes: [],         // .pf2 que vieram de temas importados: { nome, arquivo, asset }
    extras: [],         // arquivos copiados como estão (terminal_box_*.png, LICENSE…): { caminho, asset }
    globaisExtras: {},  // terminal-font, terminal-box… de temas importados
    creditos: [],       // { nome, repo, licenca }
    roteiro: [{ t: 2.2, tecla: "baixo" }, { t: 3.0, tecla: "baixo" }, { t: 4.4, tecla: "cima" }, { t: 4.9, tecla: "cima" }, { t: 6.2, tecla: "enter" }],
    assets: {},
  };
}
const CLASSES = {
  zorin: ["zorin", "gnu-linux", "gnu", "os"],
  ubuntu: ["ubuntu", "gnu-linux", "gnu", "os"],
  "gnu-linux": ["gnu-linux", "gnu", "os"],
  windows: ["windows", "os"],
  efi: ["efi"],
  os: ["os"],
  "": [],
};
const ICONES_GERADOS = ["zorin", "ubuntu", "gnu-linux", "windows", "efi", "os", "recovery", "memtest"];

let P = projetoPadrao();
let selId = null;
let tempo = 3.2;          // cabeça de leitura (s)
let modo = "editor";      // editor | vivo | tocando
let pronto = false;

/* ===================== Assets (imagens) ===================== */
const imgCache = {};
function img(id) {
  if (!id || !P.assets[id]) return null;
  let e = imgCache[id];
  if (!e) {
    e = imgCache[id] = new Image();
    e.onload = () => { fundoSujo = true; desenhar(); };
    e.src = P.assets[id];
  }
  return e.complete && e.naturalWidth ? e : null;
}
// Garante que toda imagem do projeto já decodificou (exportar não pode depender do que apareceu na tela).
function precarregarImagens() {
  return Promise.all(Object.keys(P.assets).filter((id) => /^data:image\//.test(P.assets[id])).map((id) => new Promise((ok) => {
    const e = imgCache[id] || (imgCache[id] = new Image());
    if (e.complete && e.naturalWidth) return ok();
    e.onload = () => { fundoSujo = true; desenhar(); ok(); };
    e.onerror = () => ok();
    if (!e.src) e.src = P.assets[id];
  })));
}
function addAsset(dataURL) { const id = "a" + uid(); P.assets[id] = dataURL; return id; }
const lerArquivo = (f) => new Promise((ok, erro) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = erro; r.readAsDataURL(f); });
const carregarImg = (src) => new Promise((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = erro; i.src = src; });

/* ===================== Caixas 9-fatias (pixmap_style) ===================== */
const DIRS = ["nw", "n", "ne", "w", "c", "e", "sw", "s", "se"];
const cacheCaixa = new Map();
function hexA(hex, op) {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.replace(/./g, "$&$&") : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${op / 100})`;
}
function novoCanvas(w, h) { const c = document.createElement("canvas"); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; }
// Devolve { pecas: {nw: canvas|img, ...}, l, t, r, b } com os paddings que o GRUB vai usar.
function pecasCaixa(est) {
  if (!est) return null;
  if (est.modo === "importado") {
    const p = {};
    for (const d of DIRS) { const i = img(est.pecas && est.pecas[d]); if (i) p[d] = i; }
    const wOf = (k) => (p[k] ? p[k].width : 0), hOf = (k) => (p[k] ? p[k].height : 0);
    return { pecas: p, l: wOf("w") || wOf("nw"), r: wOf("e") || wOf("ne"), t: hOf("n") || hOf("nw"), b: hOf("s") || hOf("sw") };
  }
  const chave = JSON.stringify(est);
  if (cacheCaixa.has(chave)) return cacheCaixa.get(chave);
  const k = Math.max(est.raio | 0, est.borda | 0, 1), S = 2 * k + 1;
  const c = novoCanvas(S, S), g = c.getContext("2d");
  g.fillStyle = hexA(est.cor, est.opacidade);
  g.beginPath(); g.roundRect(0, 0, S, S, est.raio | 0); g.fill();
  if (est.borda > 0) {
    g.strokeStyle = hexA(est.corBorda, est.opBorda ?? 100); g.lineWidth = est.borda;
    const m = est.borda / 2; g.beginPath(); g.roundRect(m, m, S - est.borda, S - est.borda, Math.max(0, (est.raio | 0) - m)); g.stroke();
  }
  const ret = { nw: [0, 0, k, k], n: [k, 0, 1, k], ne: [k + 1, 0, k, k], w: [0, k, k, 1], c: [k, k, 1, 1], e: [k + 1, k, k, 1], sw: [0, k + 1, k, k], s: [k, k + 1, 1, k], se: [k + 1, k + 1, k, k] };
  const pecas = {};
  for (const d of DIRS) { const [x, y, w, h] = ret[d]; const p = novoCanvas(w, h); p.getContext("2d").drawImage(c, x, y, w, h, 0, 0, w, h); pecas[d] = p; }
  const r = { pecas, l: k, r: k, t: k, b: k };
  cacheCaixa.set(chave, r);
  return r;
}
// Desenha a caixa com o conteúdo em (x,y,w,h); as bordas ficam POR FORA, como no GRUB.
function desenharCaixa(g, cx, x, y, w, h) {
  if (!cx) return;
  const p = cx.pecas, L = cx.l, R = cx.r, T = cx.t, B = cx.b;
  const d = (k, dx, dy, dw, dh) => { if (p[k] && dw > 0 && dh > 0) g.drawImage(p[k], dx, dy, dw, dh); };
  d("nw", x - L, y - T, L, T); d("n", x, y - T, w, T); d("ne", x + w, y - T, R, T);
  d("w", x - L, y, L, h); d("c", x, y, w, h); d("e", x + w, y, R, h);
  d("sw", x - L, y + h, L, B); d("s", x, y + h, w, B); d("se", x + w, y + h, R, B);
}

/* ===================== Ícones gerados ===================== */
const cacheIcone = new Map();
function iconeClasse(classe, w, h) {
  const custom = P.icones.custom[classe];
  if (custom) return img(custom);
  if (!ICONES_GERADOS.includes(classe) || P.icones.gerados === false) return null;
  const chave = `${classe}|${w}|${h}|${P.icones.cor}`;
  if (cacheIcone.has(chave)) return cacheIcone.get(chave);
  const c = novoCanvas(w, h), g = c.getContext("2d");
  g.scale(w / 100, h / 100);
  g.fillStyle = g.strokeStyle = P.icones.cor;
  g.lineJoin = g.lineCap = "round";
  if (classe === "windows") {
    // quatro painéis (desenho genérico)
    g.beginPath(); g.roundRect(12, 12, 36, 36, 3); g.roundRect(52, 12, 36, 36, 3); g.roundRect(12, 52, 36, 36, 3); g.roundRect(52, 52, 36, 36, 3); g.fill();
  } else if (classe === "zorin") {
    // "Z" estilizado em três faixas
    g.beginPath(); g.roundRect(14, 14, 72, 16, 5); g.fill();
    g.beginPath(); g.roundRect(14, 70, 72, 16, 5); g.fill();
    g.beginPath(); g.moveTo(66, 30); g.lineTo(86, 30); g.lineTo(34, 70); g.lineTo(14, 70); g.closePath(); g.globalAlpha = 0.75; g.fill();
  } else if (classe === "ubuntu") {
    g.lineWidth = 9; g.beginPath(); g.arc(50, 50, 30, 0, Math.PI * 2); g.stroke();
    for (const a of [0, 2.094, 4.189]) { g.beginPath(); g.arc(50 + Math.cos(a) * 36, 50 + Math.sin(a) * 36, 10, 0, 7); g.fill(); }
  } else if (classe === "gnu-linux") {
    g.lineWidth = 7; g.beginPath(); g.roundRect(10, 16, 80, 68, 10); g.stroke();
    g.beginPath(); g.moveTo(26, 38); g.lineTo(40, 50); g.lineTo(26, 62); g.stroke();
    g.beginPath(); g.moveTo(48, 64); g.lineTo(72, 64); g.stroke();
  } else if (classe === "efi") {
    g.lineWidth = 8; g.beginPath(); g.arc(50, 50, 17, 0, 7); g.stroke();
    for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; g.save(); g.translate(50, 50); g.rotate(a); g.beginPath(); g.roundRect(-7, -42, 14, 16, 3); g.fill(); g.restore(); }
    g.beginPath(); g.arc(50, 50, 31, 0, 7); g.lineWidth = 9; g.stroke();
  } else if (classe === "recovery") {
    g.lineWidth = 8; g.beginPath(); g.arc(50, 52, 30, -2.4, 2.9); g.stroke();
    g.beginPath(); g.moveTo(14, 18); g.lineTo(28, 34); g.lineTo(10, 38); g.closePath(); g.fill();
  } else if (classe === "memtest") {
    g.lineWidth = 6; g.beginPath(); g.roundRect(18, 26, 64, 48, 6); g.stroke();
    for (let i = 0; i < 5; i++) { g.fillRect(24 + i * 12, 78, 6, 12); g.fillRect(24 + i * 12, 10, 6, 12); }
  } else {
    g.lineWidth = 7; g.beginPath(); g.roundRect(10, 14, 80, 54, 8); g.stroke();
    g.beginPath(); g.moveTo(36, 86); g.lineTo(64, 86); g.moveTo(50, 70); g.lineTo(50, 86); g.stroke();
  }
  cacheIcone.set(chave, c);
  return c;
}
function iconeEntrada(e, w, h) {
  for (const cl of CLASSES[e.classe] || [e.classe]) { const i = iconeClasse(cl, w, h); if (i) return i; }
  return null;
}

/* ===================== Fundo (camadas → background.png) ===================== */
const fundo = novoCanvas(W, H);
let fundoSujo = true;
let tileRuido = null;
function ruidoTile() {
  if (tileRuido) return tileRuido;
  const c = novoCanvas(256, 256), g = c.getContext("2d"), d = g.createImageData(256, 256);
  let s = 1234567;
  for (let i = 0; i < d.data.length; i += 4) { s = (s * 1103515245 + 12345) & 0x7fffffff; const v = s & 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
  g.putImageData(d, 0, 0);
  return (tileRuido = c);
}
function boundsCamada(c) {
  if (c.tipo === "brilho") return { x: c.x - 40, y: c.y - 40, w: 80, h: 80 };
  if (c.tipo === "imagem" || c.tipo === "forma") return { x: c.x, y: c.y, w: c.w, h: c.h };
  if (c.tipo === "texto") {
    const g = fundo.getContext("2d"); g.font = `${c.peso} ${c.tamanho}px "${c.familia}"`;
    const w = g.measureText(c.texto).width;
    const x = c.align === "center" ? c.x - w / 2 : c.align === "right" ? c.x - w : c.x;
    return { x, y: c.y, w, h: c.tamanho * 1.2 };
  }
  return null;
}
function desenharCamada(g, c) {
  g.save();
  g.globalAlpha = c.opacidade / 100;
  g.globalCompositeOperation = c.mistura || "source-over";
  switch (c.tipo) {
    case "solido": g.fillStyle = c.cor; g.fillRect(0, 0, W, H); break;
    case "gradiente": {
      const a = ((c.angulo - 90) * Math.PI) / 180, r = Math.abs(W * Math.cos(a)) / 2 + Math.abs(H * Math.sin(a)) / 2;
      const gr = g.createLinearGradient(W / 2 - Math.cos(a) * r, H / 2 - Math.sin(a) * r, W / 2 + Math.cos(a) * r, H / 2 + Math.sin(a) * r);
      gr.addColorStop(0, c.cor1); gr.addColorStop(1, c.cor2); g.fillStyle = gr; g.fillRect(0, 0, W, H); break;
    }
    case "brilho": {
      const gr = g.createRadialGradient(c.x, c.y, 0, c.x, c.y, c.raio);
      gr.addColorStop(0, c.cor); gr.addColorStop(1, hexA(c.cor, 0)); g.fillStyle = gr; g.fillRect(0, 0, W, H); break;
    }
    case "imagem": { const i = img(c.asset); if (i) g.drawImage(i, c.x, c.y, c.w, c.h); break; }
    case "texto":
      g.fillStyle = c.cor; g.font = `${c.peso} ${c.tamanho}px "${c.familia}"`; g.textAlign = c.align; g.textBaseline = "top";
      if (c.sombra) { g.shadowColor = "rgba(0,0,0,.55)"; g.shadowBlur = c.tamanho / 4; g.shadowOffsetY = c.tamanho / 14; }
      g.fillText(c.texto, c.x, c.y); break;
    case "forma":
      g.fillStyle = c.cor; g.beginPath();
      if (c.forma === "elipse") g.ellipse(c.x + c.w / 2, c.y + c.h / 2, Math.abs(c.w / 2), Math.abs(c.h / 2), 0, 0, 7);
      else g.roundRect(c.x, c.y, c.w, c.h, c.raio || 0);
      g.fill(); break;
    case "desfoque": {
      const tmp = novoCanvas(W, H); tmp.getContext("2d").drawImage(g.canvas, 0, 0);
      g.globalCompositeOperation = "source-over"; g.filter = `blur(${c.raio}px)`; g.drawImage(tmp, 0, 0); break;
    }
    case "ruido": g.fillStyle = g.createPattern(ruidoTile(), "repeat"); g.fillRect(0, 0, W, H); break;
    case "vinheta": {
      const gr = g.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.75);
      gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(1, `rgba(0,0,0,${c.intensidade / 100})`);
      g.fillStyle = gr; g.fillRect(0, 0, W, H); break;
    }
  }
  g.restore();
}
function renderFundo() {
  if (!fundoSujo) return fundo;
  const g = fundo.getContext("2d");
  g.save(); g.globalCompositeOperation = "source-over"; g.globalAlpha = 1;
  g.fillStyle = P.corFundo; g.fillRect(0, 0, W, H); g.restore();
  for (const c of P.camadas) if (c.visivel) desenharCamada(g, c);
  fundoSujo = false;
  return fundo;
}

/* ===================== Geometria do boot_menu (modelo do gui_list.c) ===================== */
function geoMenu(c) {
  const zero = { l: 0, r: 0, t: 0, b: 0 };
  const pn = c.painel && c.painel.ativo ? pecasCaixa(c.painel) : null;
  const bs = pecasCaixa(c.sel), bi = pecasCaixa(c.item);
  const a = bs || zero, b = bi || zero;
  const sl = { l: Math.max(a.l, b.l), r: Math.max(a.r, b.r), t: Math.max(a.t, b.t), b: Math.max(a.b, b.b), caixaSel: bs, caixaItem: bi };
  const pl = pn ? pn.l : 0, pr = pn ? pn.r : 0, pt = pn ? pn.t : 0, pb = pn ? pn.b : 0;
  const pad = c.itemPad;
  const vx = c.x + pl + pad, vy = c.y + pt + pad, vw = c.w - pl - pr - 2 * pad;
  const cabem = Math.max(1, Math.floor((c.h + c.itemEsp - 2 * pad - sl.t - sl.b - pt - pb) / (c.itemH + c.itemEsp)));
  const max = c.maxItens > 0 ? Math.min(c.maxItens, cabem) : cabem;
  return { pn, sl, vx, vy, vw, max, pl, pr, pt, pb };
}

/* ===================== Simulação (roteiro → estado no tempo t) ===================== */
function eventosOrdenados() { return [...P.roteiro].sort((a, b) => a.t - b.t); }
function estadoEm(t) {
  const n = P.entradas.length;
  let sel = clamp(P.padrao, 0, Math.max(0, n - 1)), contando = true, boot = null;
  for (const ev of eventosOrdenados()) {
    if (ev.t > t) break;
    if (contando && ev.t >= P.timeout) break; // o tempo acabou antes da tecla
    if (ev.tecla === "enter") { boot = { t0: ev.t, idx: sel }; break; }
    contando = false;
    if (ev.tecla === "baixo") sel = Math.min(n - 1, sel + 1);
    if (ev.tecla === "cima") sel = Math.max(0, sel - 1);
  }
  if (!boot && contando && t >= P.timeout) boot = { t0: P.timeout, idx: sel };
  const seg = Math.floor(Math.min(t, P.timeout));
  return { sel, contando: contando && !boot, restante: Math.max(1, P.timeout - seg), frac: seg / P.timeout, boot };
}
function duracaoRoteiro() {
  const s = estadoEm(9999); // sem Enter e com tecla apertada, o GRUB espera para sempre
  return (s.boot ? s.boot.t0 : Math.max(P.timeout, ...P.roteiro.map((e) => e.t))) + 2.5;
}

/* ===================== Render da tela ===================== */
const tela = $("#tela"), ctx = tela.getContext("2d");
const TEXTO_TECLAS = "Use as teclas ↑ e ↓ para escolher. Enter inicia, 'e' edita os comandos e 'c' abre a linha de comando.";
function textoLabel(c, est) {
  if (c.timeout) return est.contando ? c.texto.replace("%d", est.restante) : "";
  if (c.texto === "@KEYMAP_SHORT@") return "Enter: iniciar, 'e': opções, 'c': linha de comando";
  if (c.texto === "@KEYMAP_MIDDLE@" || c.texto === "@KEYMAP_LONG@") return TEXTO_TECLAS;
  return c.texto;
}
function desenharComponente(g, c, est) {
  if (!c.visivel) return;
  if (c.tipo === "label") {
    const txt = textoLabel(c, est); if (!txt) return;
    const lw = larguraTexto(g, c.fonte, txt), m = metricas(c.fonte);
    const x = c.align === "center" ? c.x + (c.w - lw) / 2 : c.align === "right" ? c.x + c.w - lw : c.x;
    g.save(); g.beginPath(); g.rect(c.x, c.y, c.w, Math.max(c.h, m.asc + m.desc)); g.clip();
    escrever(g, c.fonte, txt, x, c.y + m.asc, c.cor); g.restore();
  } else if (c.tipo === "progress_bar") {
    if (c.timeout && !est.contando) return;
    g.fillStyle = c.corBorda; g.fillRect(c.x, c.y, c.w, c.h);
    g.fillStyle = c.corFundo; g.fillRect(c.x + 1, c.y + 1, c.w - 2, c.h - 2);
    g.fillStyle = c.corFrente; g.fillRect(c.x + 1, c.y + 1, Math.round((c.w - 2) * est.frac), c.h - 2);
  } else if (c.tipo === "image") {
    const i = img(c.asset); if (i) g.drawImage(i, c.x, c.y, c.w, c.h);
  } else if (c.tipo === "boot_menu") {
    const G = geoMenu(c);
    if (G.pn) desenharCaixa(g, G.pn, c.x + G.pl, c.y + G.pt, c.w - G.pl - G.pr, c.h - G.pt - G.pb);
    const n = P.entradas.length;
    let primeiro = 0;
    if (est.sel >= G.max) primeiro = est.sel - G.max + 1;
    g.save(); g.beginPath(); g.rect(c.x, c.y, c.w, c.h); g.clip();
    for (let v = 0; v < G.max && primeiro + v < n; v++) {
      const i = primeiro + v, e = P.entradas[i], selecionado = i === est.sel;
      const topo = G.vy + G.sl.t + v * (c.itemH + c.itemEsp);
      const caixa = selecionado ? G.sl.caixaSel : G.sl.caixaItem;
      if (caixa) desenharCaixa(g, caixa, G.vx + caixa.l, topo, G.vw - caixa.l - caixa.r, c.itemH);
      const ix = G.vx + G.sl.l;
      const ic = iconeEntrada(e, c.iconeW, c.iconeH);
      if (ic) g.drawImage(ic, ix, topo + (c.itemH - c.iconeH) / 2, c.iconeW, c.iconeH);
      const f = (selecionado ? c.fonteSel : null) || c.fonte, m = metricas(f);
      escrever(g, f, e.titulo, ix + c.iconeW + c.iconeEsp, topo + (c.itemH - (m.asc + m.desc)) / 2 + m.asc, (selecionado ? c.corSel : null) || c.cor);
    }
    g.restore();
  }
}
function desenharBoot(g, est, t) {
  g.fillStyle = "#000"; g.fillRect(0, 0, W, H);
  const dt = t - est.boot.t0;
  if (dt > 0.5) {
    const e = P.entradas[est.boot.idx];
    g.globalAlpha = clamp((dt - 0.5) * 2, 0, 1);
    g.fillStyle = "#777"; g.font = '22px Consolas, monospace'; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(`O GRUB entregou o controle para: ${e ? e.titulo : "?"}`, W / 2, H / 2);
    g.globalAlpha = 1;
  }
}
let guiaX = false, guiaY = false;
function desenhar() {
  if (!pronto) return;
  const emJogo = modo !== "editor";
  let t = tempo;
  let est = estadoEm(t);
  if (!emJogo && est.boot) est = estadoEm(Math.max(0, est.boot.t0 - 0.001)), (est.boot = null);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
  if (est.boot) { desenharBoot(ctx, est, t); return; }
  ctx.drawImage(renderFundo(), 0, 0);
  for (const c of P.componentes) desenharComponente(ctx, c, est);
  if (!emJogo) desenharSobreposicao();
}
function desenharSobreposicao() {
  ctx.save();
  ctx.lineWidth = 2;
  for (const c of P.componentes) {
    if (!c.visivel) continue;
    ctx.setLineDash([8, 6]); ctx.strokeStyle = "rgba(122,162,255,.25)"; ctx.strokeRect(c.x, c.y, c.w, c.h);
  }
  const s = acharItem(selId);
  if (s) {
    const b = s.grupo === "comp" ? s.obj : boundsCamada(s.obj);
    if (b) {
      ctx.setLineDash([]); ctx.strokeStyle = "#7aa2ff"; ctx.lineWidth = 3; ctx.strokeRect(b.x, b.y, b.w, b.h);
      if (temTamanho(s)) { ctx.fillStyle = "#7aa2ff"; ctx.fillRect(b.x + b.w - 12, b.y + b.h - 12, 24, 24); }
    }
  }
  ctx.setLineDash([10, 8]); ctx.strokeStyle = "#ff5fa2"; ctx.lineWidth = 2;
  if (guiaX) { ctx.beginPath(); ctx.moveTo(W / 2, 0); ctx.lineTo(W / 2, H); ctx.stroke(); }
  if (guiaY) { ctx.beginPath(); ctx.moveTo(0, H / 2); ctx.lineTo(W, H / 2); ctx.stroke(); }
  ctx.restore();
}

/* ===================== theme.txt ===================== */
function pos(px, total) {
  px = Math.round(px);
  if (P.unidadesPx) return String(px);
  const pct = Math.floor((px * 100) / total);
  const resto = px - Math.floor((pct * total) / 100);
  return resto ? `${pct}%+${resto}` : `${pct}%`;
}
function nomesArquivos() {
  // decide prefixos dos pixmaps e arquivos de imagem de cada componente
  const m = {};
  let nMenu = 0, nImg = 0;
  for (const c of P.componentes) {
    if (c.tipo === "boot_menu") {
      const suf = nMenu++ ? String(nMenu) : "";
      m[c.id] = { sel: `select${suf}_`, painel: `menu${suf}_`, item: `item${suf}_` };
    } else if (c.tipo === "image") m[c.id] = { arquivo: `images/imagem${++nImg}.png` };
  }
  return m;
}
const q = (s) => `"${String(s).replace(/"/g, "'")}"`;
function gerarThemeTxt() {
  const N = nomesArquivos();
  const L = [];
  L.push(`# Tema "${P.nome}", feito no GRUB Studio`);
  L.push(`# Pensado para ${W}x${H}. As posições usam % + px para continuarem certas se a resolução mudar.`);
  L.push(``);
  L.push(`title-text: ""`);
  L.push(`desktop-image: "background.png"`);
  L.push(`desktop-image-scale-method: "stretch"`);
  L.push(`desktop-color: ${q(P.corFundo)}`);
  const ge = P.globaisExtras || {};
  const term = { "terminal-font": "Unifont Regular 16", "terminal-left": "0", "terminal-top": "0", "terminal-width": "100%", "terminal-height": "100%", "terminal-border": "0", ...ge };
  for (const [k, v] of Object.entries(term)) L.push(`${k}: ${q(v)}`);
  for (const c of P.componentes) {
    if (!c.visivel) continue;
    L.push(``);
    const bloco = (tipo, props) => {
      L.push(`+ ${tipo} {`);
      for (const [k, v] of props) if (v !== undefined && v !== null) L.push(`  ${k} = ${v}`);
      L.push(`}`);
    };
    const geo = [["left", pos(c.x, W)], ["top", pos(c.y, H)], ["width", pos(c.w, W)], ["height", pos(c.h, H)]];
    if (c.tipo === "boot_menu") {
      L.push(`# ${c.nome}`);
      bloco("boot_menu", [
        ...geo,
        ["item_font", q(nomeFonteGrub(c.fonte))], ["selected_item_font", c.fonteSel ? q(nomeFonteGrub(c.fonteSel)) : undefined],
        ["item_color", q(c.cor)], ["selected_item_color", c.corSel ? q(c.corSel) : undefined],
        ["icon_width", c.iconeW], ["icon_height", c.iconeH], ["item_icon_space", c.iconeEsp],
        ["item_height", c.itemH], ["item_padding", c.itemPad], ["item_spacing", c.itemEsp],
        ["item_pixmap_style", c.item ? q(N[c.id].item + "*.png") : undefined],
        ["selected_item_pixmap_style", c.sel ? q(N[c.id].sel + "*.png") : undefined],
        ["menu_pixmap_style", c.painel && c.painel.ativo ? q(N[c.id].painel + "*.png") : undefined],
        ["max_items_shown", c.maxItens > 0 ? c.maxItens : undefined],
        ["scrollbar", "false"],
      ]);
    } else if (c.tipo === "label") {
      L.push(`# ${c.nome}`);
      bloco("label", [...geo, ["id", c.timeout ? q("__timeout__") : undefined], ["text", q(c.texto)],
        ["font", q(nomeFonteGrub(c.fonte))], ["color", q(c.cor)], ["align", q(c.align)]]);
    } else if (c.tipo === "progress_bar") {
      L.push(`# ${c.nome}`);
      bloco("progress_bar", [...geo, ["id", c.timeout ? q("__timeout__") : undefined],
        ["fg_color", q(c.corFrente)], ["bg_color", q(c.corFundo)], ["border_color", q(c.corBorda)], ["show_text", "false"]]);
    } else if (c.tipo === "image") {
      L.push(`# ${c.nome}`);
      bloco("image", [...geo, ["file", q(N[c.id].arquivo)]]);
    }
  }
  return L.join("\n") + "\n";
}
function fontesUsadas() {
  const m = new Map();
  for (const c of P.componentes) {
    if (!c.visivel) continue;
    for (const f of [c.fonte, c.fonteSel]) {
      if (!f || f.familia === "Unifont" || f.nome) continue; // .pf2 importada já vai junto
      if ((P.fontes || []).some((x) => x.nome === nomeFonteGrub(f))) continue;
      m.set(nomeFonteGrub(f), f);
    }
  }
  return [...m.values()];
}

/* ===================== install.sh / teste ===================== */
function scriptFontes() {
  const linhas = fontesUsadas().map((f) => {
    const arq = `${f.familia.toLowerCase().replace(/\s+/g, "_")}_${f.peso === "bold" ? "bold" : "regular"}_${f.tamanho}.pf2`;
    return `  gerar_fonte "$1" ${q(arq)} ${q(f.familia)} ${f.peso === "bold" ? "Bold" : "Regular"} ${f.tamanho}`;
  });
  return `# Converte as fontes do tema para .pf2 (o formato do GRUB) dentro da pasta do tema.
# O 00_header do grub-mkconfig carrega sozinho todo *.pf2 que estiver na pasta do tema.
gerar_fonte() { # pasta arquivo familia estilo tamanho
  local pasta="$1" saida="$2" fam="$3" est="$4" tam="$5" ttf mk
  mk="$(command -v grub-mkfont || command -v grub2-mkfont || true)"
  if [ -z "$mk" ]; then echo "  ! grub-mkfont não encontrado: o GRUB vai usar a fonte padrão."; return 0; fi
  ttf="$(fc-match -f '%{file}' "$fam:style=$est" 2>/dev/null || true)"
  if [ -z "$ttf" ] || [ ! -f "$ttf" ]; then echo "  ! fonte $fam $est não encontrada: o GRUB vai usar a padrão."; return 0; fi
  "$mk" -s "$tam" -n "$fam" -o "$pasta/$saida" "$ttf" && echo "  fonte: $fam $est $tam"
}
gerar_fontes() {
${linhas.join("\n") || "  :"}
}`;
}
function gerarInstallSh() {
  return `#!/usr/bin/env bash
# Instalador do tema de GRUB "${P.nome}" (feito no GRUB Studio)
#
#   sudo ./install.sh            copia o tema para /boot/grub/themes/${P.nome} e ativa
#   sudo ./install.sh --remover  apaga o tema e devolve o /etc/default/grub de antes
#
# Testado para Zorin/Ubuntu/Debian (update-grub) e também cobre Fedora/Arch (grub2-mkconfig/grub-mkconfig).
set -euo pipefail

TEMA=${q(P.nome)}
RESOLUCAO="${W}x${H}"
TIMEOUT="${P.timeout}"
AQUI="$(cd "$(dirname "\${BASH_SOURCE[0]}")" && pwd)"
ORIGEM="$AQUI/$TEMA"
CFG=/etc/default/grub
BACKUP="/etc/default/grub.antes-do-tema-$TEMA"

if [ "$(id -u)" -ne 0 ]; then echo "Rode com sudo: sudo $0 $*"; exit 1; fi

if [ -d /boot/grub ]; then GRUB_DIR=/boot/grub
elif [ -d /boot/grub2 ]; then GRUB_DIR=/boot/grub2
else echo "Não encontrei /boot/grub nem /boot/grub2."; exit 1; fi
DESTINO="$GRUB_DIR/themes/$TEMA"

atualizar_grub() {
  if command -v update-grub >/dev/null 2>&1; then update-grub
  elif command -v grub-mkconfig >/dev/null 2>&1; then grub-mkconfig -o "$GRUB_DIR/grub.cfg"
  elif command -v grub2-mkconfig >/dev/null 2>&1; then grub2-mkconfig -o "$GRUB_DIR/grub.cfg"
  else echo "Não achei update-grub nem grub-mkconfig. Gere o grub.cfg manualmente."; fi
}

# definir CHAVE VALOR: troca a linha (comentada ou não) ou acrescenta no fim
definir() {
  local k="$1" v="$2"
  if grep -qE "^#?[[:space:]]*$k=" "$CFG"; then
    sed -i -E "s|^#?[[:space:]]*$k=.*|$k=$v|" "$CFG"
  else
    echo "$k=$v" >> "$CFG"
  fi
}
# comenta uma chave se ela estiver ativa com o valor "console" (impede o modo gráfico)
desligar_console() { sed -i -E "s|^([[:space:]]*$1=\\"?console\\"?.*)|#\\1|" "$CFG"; }

${scriptFontes()}

if [ "\${1:-}" = "--remover" ]; then
  rm -rf "$DESTINO"
  if [ -f "$BACKUP" ]; then cp "$BACKUP" "$CFG"; echo "Restaurei $CFG a partir de $BACKUP."
  else sed -i -E "s|^GRUB_THEME=.*|#GRUB_THEME=|" "$CFG"; fi
  atualizar_grub
  echo "Tema $TEMA removido."
  exit 0
fi

if [ ! -f "$ORIGEM/theme.txt" ]; then echo "Não achei $ORIGEM/theme.txt (rode o script da pasta onde ele está)."; exit 1; fi

echo "> Copiando o tema para $DESTINO"
rm -rf "$DESTINO"
mkdir -p "$DESTINO"
cp -r "$ORIGEM/." "$DESTINO/"

echo "> Gerando as fontes"
gerar_fontes "$DESTINO"

echo "> Ajustando $CFG (cópia de segurança em $BACKUP)"
[ -f "$BACKUP" ] || cp "$CFG" "$BACKUP"
definir GRUB_THEME "\\"$DESTINO/theme.txt\\""
definir GRUB_GFXMODE "$RESOLUCAO,auto"
definir GRUB_TIMEOUT_STYLE menu
definir GRUB_TIMEOUT "$TIMEOUT"
definir GRUB_DISABLE_OS_PROBER false     # para o Windows aparecer no menu
desligar_console GRUB_TERMINAL
desligar_console GRUB_TERMINAL_OUTPUT

echo "> Atualizando o GRUB"
atualizar_grub
echo
echo "Pronto! Reinicie para ver o tema \\"$TEMA\\"."
echo "Para desfazer: sudo $0 --remover"
`;
}
function gerarPreviewCfg() {
  const L = [`# Menu falso só para o grub2-theme-preview (não instale isto)`, `set timeout=${P.timeout}`, `set default=${P.padrao}`, ``];
  for (const e of P.entradas) {
    const cl = (CLASSES[e.classe] || [e.classe]).filter(Boolean).map((c) => `--class ${c}`).join(" ");
    L.push(`menuentry ${q(e.titulo)} ${cl} {`, `  echo ${q("Simulando: " + e.titulo)}`, `  sleep 3`, `}`);
  }
  return L.join("\n") + "\n";
}
function gerarTestarSh() {
  return `#!/usr/bin/env bash
# Abre o tema numa máquina virtual (QEMU) com o grub2-theme-preview, sem mexer no seu GRUB.
# Funciona em Linux e no WSL2 do Windows (a janela abre pelo WSLg).
#
# Antes, uma vez só (Ubuntu/Zorin/WSL):
#   sudo apt install -y python3-pip pipx grub-common grub-pc-bin grub-efi-amd64-bin qemu-system-x86 ovmf mtools xorriso fontconfig fonts-dejavu-core
#   pipx install grub2-theme-preview   # ou: pip3 install --user grub2-theme-preview
set -euo pipefail
AQUI="$(cd "$(dirname "\${BASH_SOURCE[0]}")" && pwd)"
TMP="$(mktemp -d)"
cp -r "$AQUI/${P.nome}" "$TMP/"
${scriptFontes()}
gerar_fontes "$TMP/${P.nome}"
# --no-kvm deixa rodar mesmo sem /dev/kvm (mais lento); tire se o seu Linux tiver KVM.
KVM="--no-kvm"; [ -w /dev/kvm ] && KVM=""
grub2-theme-preview $KVM --resolution ${W}x${H} --timeout ${P.timeout} --grub-cfg "$AQUI/preview.cfg" "$TMP/${P.nome}"
`;
}
function gerarLeiaMe() {
  return `TEMA DE GRUB "${P.nome}" (feito no GRUB Studio)
================================================

Conteúdo
  ${P.nome}/        a pasta do tema (theme.txt + imagens)
  install.sh        instala e ativa:   sudo ./install.sh
                    desfaz:            sudo ./install.sh --remover
  testar.sh         abre o tema numa VM com o grub2-theme-preview, sem tocar no GRUB de verdade
  preview.cfg       menu falso (${P.entradas.map((e) => e.titulo).join(", ")}) usado pelo testar.sh

Instalar no Zorin
  1. Copie esta pasta para o Zorin e abra um terminal dentro dela.
  2. chmod +x install.sh testar.sh
  3. sudo ./install.sh
  4. Reinicie.

O que o install.sh mexe em /etc/default/grub (e guarda uma cópia antes):
  GRUB_THEME="/boot/grub/themes/${P.nome}/theme.txt"
  GRUB_GFXMODE=${W}x${H},auto
  GRUB_TIMEOUT_STYLE=menu  e  GRUB_TIMEOUT=${P.timeout}
  GRUB_DISABLE_OS_PROBER=false   (para o Windows aparecer)
  comenta GRUB_TERMINAL=console, se existir
${(P.creditos || []).length ? `
Créditos
  Este tema usa partes de:
${P.creditos.map((c) => `  - ${c.nome}: https://github.com/${c.repo} (licença ${c.licenca}; o texto vai na pasta como ${c.arquivoLicenca || "LICENSE"})`).join("\n")}
  ${P.creditos.some((c) => /GPL/.test(c.licenca)) ? "Atenção: partes GPL-3.0 fazem do tema inteiro uma obra derivada GPL. Se for publicar, publique como GPL-3.0 e cite os autores." : "Se for publicar, mantenha os avisos de licença e cite os autores."}
` : ""}`;
}

/* ===================== Exportação ===================== */
const canvasParaBytes = (c) => new Promise((ok) => c.toBlob(async (b) => ok(new Uint8Array(await b.arrayBuffer())), "image/png"));
const texto = (s) => new TextEncoder().encode(s);
async function arquivosDoTema() {
  const N = nomesArquivos(), nome = P.nome, out = [];
  await precarregarImagens();
  fundoSujo = true;
  out.push({ caminho: `${nome}/theme.txt`, dados: texto(gerarThemeTxt()) });
  out.push({ caminho: `${nome}/background.png`, dados: await canvasParaBytes(renderFundo()) });
  const iconesFeitos = new Set();
  for (const c of P.componentes) {
    if (c.tipo === "boot_menu") {
      const salvarCaixa = async (est, prefixo) => {
        const cx = pecasCaixa(est); if (!cx) return;
        for (const d of DIRS) {
          const p = cx.pecas[d]; if (!p) continue;
          const cv = novoCanvas(p.width, p.height); cv.getContext("2d").drawImage(p, 0, 0);
          out.push({ caminho: `${nome}/${prefixo}${d}.png`, dados: await canvasParaBytes(cv) });
        }
      };
      if (c.sel) await salvarCaixa(c.sel, N[c.id].sel);
      if (c.item) await salvarCaixa(c.item, N[c.id].item);
      if (c.painel && c.painel.ativo) await salvarCaixa(c.painel, N[c.id].painel);
      if (!iconesFeitos.size) {
        const classes = new Set([...ICONES_GERADOS, ...Object.keys(P.icones.custom)]);
        for (const cl of classes) {
          const ic = iconeClasse(cl, c.iconeW, c.iconeH); if (!ic) continue;
          const cv = novoCanvas(c.iconeW, c.iconeH); cv.getContext("2d").drawImage(ic, 0, 0, c.iconeW, c.iconeH);
          out.push({ caminho: `${nome}/icons/${cl}.png`, dados: await canvasParaBytes(cv) });
          iconesFeitos.add(cl);
        }
      }
    } else if (c.tipo === "image") {
      const i = img(c.asset); if (!i) continue;
      const cv = novoCanvas(i.naturalWidth, i.naturalHeight); cv.getContext("2d").drawImage(i, 0, 0);
      out.push({ caminho: `${nome}/${N[c.id].arquivo}`, dados: await canvasParaBytes(cv) });
    }
  }
  for (const f of P.fontes || []) if (P.assets[f.asset]) out.push({ caminho: `${nome}/${f.arquivo}`, dados: bytesDeDataURL(P.assets[f.asset]) });
  for (const x of P.extras || []) if (P.assets[x.asset]) out.push({ caminho: `${nome}/${x.caminho}`, dados: bytesDeDataURL(P.assets[x.asset]) });
  out.push({ caminho: "install.sh", dados: texto(gerarInstallSh()) });
  out.push({ caminho: "testar.sh", dados: texto(gerarTestarSh()) });
  out.push({ caminho: "preview.cfg", dados: texto(gerarPreviewCfg()) });
  out.push({ caminho: "LEIA-ME.txt", dados: texto(gerarLeiaMe()) });
  return out;
}
function baixar(blob, nome) {
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = nome;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
async function exportarZip() {
  const arqs = await arquivosDoTema();
  baixar(Zip.criar(arqs.map((a) => ({ ...a, caminho: `grub-tema-${P.nome}/${a.caminho}` }))), `grub-tema-${P.nome}.zip`);
  aviso(`Exportado: ${arqs.length} arquivos`);
}
let servidorOk = false;
async function salvarNoServidor() {
  const arqs = await arquivosDoTema();
  const b64 = (u8) => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  const r = await postar("/api/salvar", { pasta: `grub-tema-${P.nome}`, arquivos: arqs.map((a) => ({ caminho: a.caminho, base64: b64(a.dados) })) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { aviso(`Erro ao salvar: ${j.erro || r.status}`); throw new Error(j.erro || r.status); }
  return j;
}
const postar = (url, corpo) => fetch(url, { method: "POST", headers: { "content-type": "application/json", "x-grubstudio": "1" }, body: JSON.stringify(corpo || {}) });
async function salvarTema() {
  const j = await salvarNoServidor();
  aviso(`Tema salvo em ${j.destino}. Para instalar no Zorin, copie a pasta e rode: sudo ./install.sh`, ["Abrir pasta", () => postar("/api/abrir-pasta", { pasta: j.pasta })], 9000);
}
async function testarNoGrub() {
  const b = $("#bTestarGrub"), rot = b.textContent;
  b.disabled = true; b.textContent = "Preparando…";
  try {
    const j = await salvarNoServidor();
    const r = await postar("/api/testar", { pasta: j.pasta });
    const e = await r.json().catch(() => ({}));
    if (e.erro === "sem-wsl") return aviso("Para testar num GRUB de verdade o Windows precisa do WSL (Ubuntu). Instale com  wsl --install  num terminal como administrador e reinicie o PC.", null, 15000);
    if (e.erro === "sem-ferramentas") return aviso("Falta instalar o QEMU e o grub2-theme-preview no WSL (uma vez só, sem senha).", ["Instalar agora", () => postar("/api/preparar-teste").then(() => aviso("Abri uma janela instalando. Quando ela disser Pronto, clique em Testar no GRUB de novo.", null, 9000))], 15000);
    if (!r.ok) return aviso("Não deu para testar: " + (e.erro || r.status));
    aviso("Abrindo a máquina virtual… a janela do QEMU aparece em alguns segundos. Use ↑ ↓ e Enter nela.", null, 9000);
    // acompanha: se o QEMU fechar com erro logo de cara, avisa
    for (let i = 0; i < 30; i++) {
      await new Promise((ok) => setTimeout(ok, 3000));
      const s = await (await fetch("/api/testar/estado")).json();
      if (!s.rodando) { if (s.codigo) aviso("O teste fechou com erro: " + s.saida.trim().split("\n").slice(-2).join(" "), ["Tentar de novo", testarNoGrub], 15000); break; }
    }
  } catch (e) { aviso("Não deu para testar: " + e.message); }
  finally { b.disabled = false; b.textContent = rot; }
}

/* ===================== Importar pasta de tema ===================== */
function tokenizar(txt) {
  const t = [];
  let i = 0;
  while (i < txt.length) {
    const ch = txt[i];
    if (ch === "\n") { t.push({ k: "nl" }); i++; continue; }
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === "#") { // comentário: no começo da linha, ou "  # texto" no fim (cor "#fff" solta não é comentário)
      const ini = txt.lastIndexOf("\n", i - 1) + 1;
      if (/^\s*$/.test(txt.slice(ini, i)) || (/\s/.test(txt[i - 1]) && !/[0-9a-fA-F]/.test(txt[i + 1] || ""))) { while (i < txt.length && txt[i] !== "\n") i++; continue; }
    }
    if (ch === '"') { let j = i + 1; while (j < txt.length && txt[j] !== '"') j++; t.push({ k: "str", v: txt.slice(i + 1, j) }); i = j + 1; continue; }
    if ("{}=:+".includes(ch) && !(ch === "+" && /[\d%]/.test(txt[i - 1] || ""))) { t.push({ k: ch }); i++; continue; }
    let j = i; while (j < txt.length && !/[\s{}="]/.test(txt[j]) && !(txt[j] === ":" )) j++;
    if (j === i) j++;
    t.push({ k: "pal", v: txt.slice(i, j) }); i = j;
  }
  return t;
}
function parseThemeTxt(txt) {
  const tk = tokenizar(txt.replace(/\r/g, ""));
  let p = 0;
  const globais = {}, comps = [];
  const val = () => { const x = tk[p++]; return x ? x.v ?? x.k : ""; };
  function bloco() {
    const tipo = val(); const props = {}, filhos = [];
    while (tk[p] && tk[p].k !== "{") p++;
    p++;
    while (p < tk.length && tk[p].k !== "}") {
      const x = tk[p];
      if (x.k === "nl") { p++; continue; }
      if (x.k === "+") { p++; filhos.push(bloco()); continue; }
      if (x.k === "pal" && tk[p + 1] && tk[p + 1].k === "=") { p += 2; props[x.v] = val(); continue; }
      p++;
    }
    p++;
    return { tipo, props, filhos };
  }
  while (p < tk.length) {
    const x = tk[p];
    if (x.k === "+") { p++; const b = bloco(); comps.push(b, ...achatar(b.filhos)); continue; }
    if (x.k === "pal" && tk[p + 1] && tk[p + 1].k === ":") {
      p += 2; const partes = [];
      while (p < tk.length && tk[p].k !== "nl") partes.push(val());
      globais[x.v] = partes.join(" "); continue;
    }
    p++;
  }
  return { globais, comps };
}
function achatar(fs) { return fs.flatMap((f) => [f, ...achatar(f.filhos)]); }
function lerPos(s, total, padrao) {
  if (s === undefined || s === "") return padrao;
  let soma = 0, ok = false;
  for (const m of String(s).matchAll(/([+-]?)\s*(\d+(?:\.\d+)?)\s*(%?)/g)) {
    ok = true; let v = parseFloat(m[2]); if (m[3]) v = (v * total) / 100; soma += m[1] === "-" ? -v : v;
  }
  return ok ? Math.round(soma) : padrao;
}
function corHex(v, padrao) {
  if (!v) return padrao;
  const g = novoCanvas(1, 1).getContext("2d"); g.fillStyle = "#010203"; g.fillStyle = v;
  return g.fillStyle === "#010203" && !/010203/.test(v) ? padrao : g.fillStyle.startsWith("#") ? g.fillStyle : padrao;
}
// Uma "fonte de arquivos" é um mapa caminho-em-minúsculas -> { nome, texto(), dataURL() },
// venha de uma pasta do PC ou da galeria. Assim o mesmo importador serve para os dois.
const MIME = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", tga: "image/x-tga" };
function mapaDePasta(files) {
  const tt = files.filter((f) => /(^|\/)theme\.txt$/i.test(f.webkitRelativePath || f.name)).sort((a, b) => (a.webkitRelativePath || "").length - (b.webkitRelativePath || "").length)[0];
  if (!tt) return null;
  const base = (tt.webkitRelativePath || "").replace(/theme\.txt$/i, "");
  const mapa = {};
  for (const f of files) {
    const r = f.webkitRelativePath || f.name; if (!r.startsWith(base)) continue;
    mapa[r.slice(base.length).toLowerCase()] = { nome: r.slice(base.length), texto: () => f.text(), dataURL: () => lerArquivo(f) };
  }
  return { mapa, nome: base.split("/").filter(Boolean).pop() || "importado" };
}
function mapaDeGaleria(arquivos) {
  const mapa = {};
  for (const a of arquivos) {
    const ext = (a.caminho.split(".").pop() || "").toLowerCase();
    mapa[a.caminho.toLowerCase()] = {
      nome: a.caminho,
      texto: async () => new TextDecoder().decode(bytesDeDataURL("x," + a.base64)),
      dataURL: async () => `data:${MIME[ext] || "application/octet-stream"};base64,${a.base64}`,
    };
  }
  return mapa;
}
async function importarPasta(lista) {
  const r = mapaDePasta([...lista]);
  if (!r) return aviso("Essa pasta não tem theme.txt");
  await importarMapa(r.mapa, { nome: r.nome });
}
// opcoes: { nome, mesclar (pega as peças para o projeto atual), credito: { nome, repo, licenca } }
async function importarMapa(mapa, opcoes) {
  const mesclar = !!opcoes.mesclar;
  const asset = async (rel, so) => {
    const f = mapa[String(rel || "").toLowerCase()];
    if (!f) return null;
    if (so !== "qualquer" && !/\.(png|jpe?g|tga|gif|webp)$/i.test(f.nome)) return null;
    return addAsset(await f.dataURL());
  };
  const estiloImportado = async (padrao) => {
    if (!padrao) return null;
    const pecas = {}; let algum = false;
    for (const d of DIRS) { const id = await asset(padrao.replace("*", d)); if (id) { pecas[d] = id; algum = true; } }
    return algum ? { modo: "importado", pecas } : null;
  };
  const tamanhoNatural = async (id) => { try { const i = await carregarImg(P.assets[id]); return { w: i.naturalWidth, h: i.naturalHeight }; } catch { return { w: 100, h: 100 }; } };
  const { globais, comps } = parseThemeTxt(await mapa["theme.txt"].texto());
  const nomeTema = opcoes.nome.toLowerCase().replace(/[^a-z0-9_-]+/g, "-");
  const rotulo = opcoes.credito ? opcoes.credito.nome : nomeTema;

  let alvo = P;
  if (!mesclar) {
    alvo = projetoPadrao();
    alvo.nome = nomeTema; alvo.camadas = []; alvo.componentes = [];
    alvo.roteiro = P.roteiro; alvo.entradas = P.entradas; alvo.timeout = P.timeout; alvo.padrao = P.padrao;
    alvo.assets = P.assets; // os assets novos já entram aqui
    alvo.icones = { cor: "#e8ecff", custom: {}, gerados: false }; // como no GRUB: só os ícones que o tema tem
    P = alvo;
  }
  for (const k of ["fontes", "extras", "creditos"]) alvo[k] = alvo[k] || [];

  // fontes .pf2 (qualquer pasta do tema)
  const fontesNovas = [];
  for (const [k, f] of Object.entries(mapa)) {
    if (!k.endsWith(".pf2")) continue;
    const id = await asset(k, "qualquer");
    const p = pf2Carregada(id);
    if (!p || !p.nome) continue;
    if (alvo.fontes.some((x) => x.nome === p.nome)) continue;
    let arquivo = f.nome.split("/").pop();
    while (alvo.fontes.some((x) => x.arquivo === arquivo)) arquivo = "_" + arquivo;
    alvo.fontes.push({ nome: p.nome, arquivo, asset: id });
    fontesNovas.push(p.nome);
  }
  const fonteDe = (nome) => {
    if (!nome || nome === "inherit") return null;
    const f = lerNomeFonte(nome);
    return FONTES_GRUB.includes(f.familia) && !alvo.fontes.some((x) => x.nome === nome) ? f : { ...f, nome };
  };
  const FONTE_PADRAO = { familia: "Unifont", peso: "normal", tamanho: 16, nome: "Unifont Regular 16" };

  // terminal (caixa do console 'c') e outros globais que não editamos, só levamos junto
  if (!mesclar) {
    alvo.corFundo = corHex(globais["desktop-color"], "#000000");
    alvo.globaisExtras = {};
    for (const k of ["terminal-font", "terminal-box", "terminal-left", "terminal-top", "terminal-width", "terminal-height", "terminal-border"])
      if (globais[k] !== undefined) alvo.globaisExtras[k] = globais[k];
    if (globais["terminal-box"]) {
      for (const d of DIRS) {
        const rel = globais["terminal-box"].replace("*", d); const id = await asset(rel);
        if (id) alvo.extras.push({ caminho: rel, asset: id });
      }
    }
  }
  if (globais["desktop-image"]) {
    const id = await asset(globais["desktop-image"]);
    if (id) alvo.camadas.push({ id: uid(), tipo: "imagem", nome: mesclar ? `Fundo de ${rotulo}` : "Fundo original", visivel: !mesclar, opacidade: 100, mistura: "source-over", asset: id, x: 0, y: 0, w: W, h: H });
  }
  if (globais["title-text"]) alvo.componentes.push(novoComp("label", { nome: "title-text", texto: globais["title-text"], x: 0, y: 40, w: W }));

  let ignorados = 0;
  const prefixo = mesclar ? `${rotulo}: ` : "";
  for (const b of comps) {
    const pr = b.props;
    const x = lerPos(pr.left, W, 0), y = lerPos(pr.top, H, 0);
    const geo = { x, y, w: lerPos(pr.width, W, null), h: lerPos(pr.height, H, null) };
    if (b.tipo === "boot_menu") {
      // valores padrão do gui_list.c do GRUB
      const fonte = fonteDe(pr.item_font) || FONTE_PADRAO;
      const c = novoComp("boot_menu", {
        x, y, w: geo.w ?? 400, h: geo.h ?? 300, nome: prefixo + "Menu de boot",
        fonte, fonteSel: fonteDe(pr.selected_item_font), cor: corHex(pr.item_color, "#000000"),
        corSel: pr.selected_item_color && pr.selected_item_color !== "inherit" ? corHex(pr.selected_item_color, null) : null,
        iconeW: 32, iconeH: 32, iconeEsp: 4, itemH: 42, itemPad: 14, itemEsp: 16, maxItens: 0,
      });
      for (const [k, gk] of [["iconeW", "icon_width"], ["iconeH", "icon_height"], ["iconeEsp", "item_icon_space"], ["itemH", "item_height"], ["itemPad", "item_padding"], ["itemEsp", "item_spacing"], ["maxItens", "max_items_shown"]])
        if (pr[gk] !== undefined) c[k] = parseInt(pr[gk]) || 0;
      c.sel = await estiloImportado(pr.selected_item_pixmap_style);
      c.item = await estiloImportado(pr.item_pixmap_style);
      const pn = await estiloImportado(pr.menu_pixmap_style);
      c.painel = pn ? { ...pn, ativo: true } : { ...c.painel, ativo: false };
      alvo.componentes.push(c);
    } else if (b.tipo === "label") {
      const fonte = fonteDe(pr.font) || FONTE_PADRAO, m = metricas(fonte);
      alvo.componentes.push(novoComp(pr.id === "__timeout__" ? "label_timeout" : "label", {
        x, y, w: geo.w ?? Math.max(100, W - x), h: geo.h ?? m.asc + m.desc + 4,
        texto: pr.text ?? "", fonte, cor: corHex(pr.color, "#000000"), align: pr.align || "left",
        nome: prefixo + (pr.id === "__timeout__" ? "Contagem" : (pr.text || "Texto").slice(0, 24)),
      }));
    } else if (b.tipo === "progress_bar") {
      alvo.componentes.push(novoComp("progress_bar", { x, y, w: geo.w ?? 400, h: geo.h ?? 10, nome: prefixo + "Barra", corFrente: corHex(pr.fg_color, "#7aa2ff"), corFundo: corHex(pr.bg_color, "#222222"), corBorda: corHex(pr.border_color, corHex(pr.bg_color, "#222222")), timeout: pr.id === "__timeout__" }));
    } else if (b.tipo === "image") {
      const id = await asset(pr.file);
      if (!id) { ignorados++; continue; }
      const nat = await tamanhoNatural(id);
      alvo.componentes.push(novoComp("image", { x, y, w: geo.w ?? nat.w, h: geo.h ?? nat.h, asset: id, nome: prefixo + pr.file }));
    } else if (!["vbox", "hbox", "canvas"].includes(b.tipo)) ignorados++;
  }
  for (const k of Object.keys(mapa)) {
    const m = k.match(/^icons\/([^/]+)\.png$/);
    if (m && !(mesclar && alvo.icones.custom[m[1]])) alvo.icones.custom[m[1]] = await asset(k);
  }
  if (mapa["license"] || mapa["license.txt"]) {
    const id = await asset(mapa["license"] ? "license" : "license.txt", "qualquer");
    const caminho = `LICENSE-${(opcoes.credito ? opcoes.credito.repo.split("/")[1] : nomeTema)}`;
    if (!alvo.extras.some((x) => x.caminho === caminho)) alvo.extras.push({ caminho, asset: id });
    if (opcoes.credito && !alvo.creditos.some((c) => c.repo === opcoes.credito.repo)) alvo.creditos.push({ ...opcoes.credito, arquivoLicenca: caminho });
  }
  if (!alvo.camadas.length) alvo.camadas.push({ id: uid(), tipo: "solido", nome: "Cor", visivel: true, opacidade: 100, mistura: "source-over", cor: alvo.corFundo });
  selId = null; fundoSujo = true; cacheIcone.clear(); cacheCaixa.clear();
  await precarregarImagens();
  historico(); tudo();
  aviso((mesclar ? `Peças de "${rotulo}" adicionadas` : `Tema "${rotulo}" aberto`) + (fontesNovas.length ? ` · ${fontesNovas.length} fonte(s) .pf2` : "") + (ignorados ? ` · ${ignorados} item(ns) sem suporte ficaram de fora` : ""));
}

/* ===================== Fábrica de itens ===================== */
function novoComp(tipo, extra = {}) {
  const base = { id: uid(), visivel: true };
  const fonte = { familia: "DejaVu Sans", peso: "normal", tamanho: 18 };
  let c;
  if (tipo === "boot_menu") c = { ...projetoPadrao().componentes[1], id: uid(), nome: "Menu de boot" };
  else if (tipo === "label") c = { ...base, tipo: "label", nome: "Texto", x: 760, y: 200, w: 400, h: 32, texto: "Texto", fonte, cor: "#ffffff", align: "center", timeout: false };
  else if (tipo === "label_timeout") c = { ...base, tipo: "label", nome: "Contagem", x: 0, y: 760, w: 1920, h: 28, texto: "Iniciando em %d s", fonte, cor: "#c8cfe8", align: "center", timeout: true };
  else if (tipo === "label_teclas") c = { ...base, tipo: "label", nome: "Dica de teclas", x: 0, y: 1020, w: 1920, h: 24, texto: "@KEYMAP_SHORT@", fonte: { ...fonte, tamanho: 14 }, cor: "#7d86a8", align: "center", timeout: false };
  else if (tipo === "progress_bar") c = { ...base, tipo: "progress_bar", nome: "Barra da contagem", x: 760, y: 800, w: 400, h: 8, corFrente: "#7aa2ff", corFundo: "#1b2142", corBorda: "#1b2142", timeout: true };
  else if (tipo === "image") c = { ...base, tipo: "image", nome: "Imagem", x: 860, y: 100, w: 200, h: 200, asset: null };
  for (const [k, v] of Object.entries(extra)) if (v !== undefined) c[k] = v;
  return c;
}
function novaCamada(tipo) {
  const b = { id: uid(), tipo, visivel: true, opacidade: 100, mistura: "source-over" };
  const t = {
    solido: { nome: "Cor sólida", cor: "#203060" },
    gradiente: { nome: "Degradê", cor1: "#1d2b64", cor2: "#f8cdda", angulo: 135 },
    brilho: { nome: "Brilho", cor: "#ff7ad9", x: 960, y: 540, raio: 500, mistura: "screen", opacidade: 60 },
    imagem: { nome: "Imagem", asset: null, x: 0, y: 0, w: W, h: H },
    texto: { nome: "Texto", texto: "Olá", familia: "Segoe UI", peso: "bold", tamanho: 96, cor: "#ffffff", x: 960, y: 120, align: "center", sombra: true },
    forma: { nome: "Forma", forma: "ret", cor: "#ffffff", x: 760, y: 340, w: 400, h: 400, raio: 32, opacidade: 12 },
    desfoque: { nome: "Desfoque", raio: 12 },
    ruido: { nome: "Granulado", opacidade: 8, mistura: "overlay" },
    vinheta: { nome: "Vinheta", intensidade: 70 },
  }[tipo];
  return { ...b, ...t };
}

/* ===================== Seleção e histórico ===================== */
function acharItem(id) {
  if (!id) return null;
  let o = P.componentes.find((c) => c.id === id); if (o) return { grupo: "comp", obj: o, lista: P.componentes };
  o = P.camadas.find((c) => c.id === id); if (o) return { grupo: "cam", obj: o, lista: P.camadas };
  return null;
}
const temTamanho = (s) => s.grupo === "comp" || ["imagem", "forma"].includes(s.obj.tipo);
let pilha = [], refazer = [], ultimoSnap = "";
function snap() { const { assets, ...r } = P; return JSON.stringify(r); }
function historico() {
  const s = snap(); if (s === ultimoSnap) return;
  if (ultimoSnap) pilha.push(ultimoSnap);
  if (pilha.length > 120) pilha.shift();
  ultimoSnap = s; refazer = []; autosalvar();
}
function restaurar(s) { const assets = P.assets; P = { ...JSON.parse(s), assets }; ultimoSnap = s; fundoSujo = true; cacheIcone.clear(); tudo(); autosalvar(); }
function desfazer() { if (!pilha.length) return; refazer.push(ultimoSnap); restaurar(pilha.pop()); }
function refazerF() { if (!refazer.length) return; pilha.push(ultimoSnap); restaurar(refazer.pop()); }
let tAuto = 0, avisouCheio = false;
function autosalvar() {
  clearTimeout(tAuto);
  tAuto = setTimeout(() => {
    try { localStorage.setItem("grubstudio", JSON.stringify(P)); }
    catch { if (!avisouCheio) { avisouCheio = true; aviso("Projeto grande demais para o salvamento automático: use “Salvar projeto”."); } }
  }, 400);
}

/* ===================== UI: listas ===================== */
const NOMES_TIPO = { boot_menu: "menu", label: "texto", progress_bar: "barra", image: "imagem", solido: "cor", gradiente: "degradê", brilho: "brilho", imagem: "imagem", texto: "texto", forma: "forma", desfoque: "desfoque", ruido: "granulado", vinheta: "vinheta" };
function renderListas() {
  const fazer = (el, lista, grupo) => {
    el.innerHTML = "";
    // camadas: a de cima da lista é a que fica por cima (como no Photoshop)
    const ordem = grupo === "cam" ? [...lista].reverse() : [...lista].reverse();
    for (const c of ordem) {
      const d = document.createElement("div");
      d.className = "item" + (c.id === selId ? " sel" : "");
      d.innerHTML = `<span class="olho ${c.visivel ? "" : "off"}" title="Mostrar/ocultar">👁</span><span class="nome"></span><span class="tag">${NOMES_TIPO[c.tipo] || c.tipo}${c.timeout ? " ⏱" : ""}</span>
        <span class="acoes"><button data-a="cima" title="Para frente">▲</button><button data-a="baixo" title="Para trás">▼</button><button data-a="dup" title="Duplicar">⧉</button><button data-a="del" title="Apagar">✕</button></span>`;
      d.querySelector(".nome").textContent = c.nome;
      d.onclick = (e) => {
        const a = e.target.dataset.a, i = lista.indexOf(c);
        if (e.target.classList.contains("olho")) { c.visivel = !c.visivel; }
        else if (a === "cima" && i < lista.length - 1) { lista.splice(i, 1); lista.splice(i + 1, 0, c); }
        else if (a === "baixo" && i > 0) { lista.splice(i, 1); lista.splice(i - 1, 0, c); }
        else if (a === "dup") { const n = JSON.parse(JSON.stringify(c)); n.id = uid(); n.nome += " (cópia)"; lista.splice(i + 1, 0, n); selId = n.id; }
        else if (a === "del") { lista.splice(i, 1); if (selId === c.id) selId = null; }
        else selId = c.id;
        if (grupo === "cam") fundoSujo = true;
        historico(); tudo();
      };
      el.appendChild(d);
    }
    if (!lista.length) el.innerHTML = `<div class="vazio">vazio</div>`;
  };
  fazer($("#listaComp"), P.componentes, "comp");
  fazer($("#listaCam"), P.camadas, "cam");
}
function renderEntradas() {
  const el = $("#entradas"); el.innerHTML = "";
  P.entradas.forEach((e, i) => {
    const d = document.createElement("div"); d.className = "entr";
    d.innerHTML = `<input type="text"><select>${Object.keys(CLASSES).map((k) => `<option value="${k}">${k || "(sem ícone)"}</option>`).join("")}</select><button class="mini" title="Apagar">✕</button>`;
    const [inp, sel, del] = d.children;
    inp.value = e.titulo; sel.value = e.classe;
    inp.oninput = () => { e.titulo = inp.value; desenhar(); };
    inp.onchange = () => { historico(); renderPadrao(); };
    sel.onchange = () => { e.classe = sel.value; historico(); desenhar(); };
    del.onclick = () => { P.entradas.splice(i, 1); P.padrao = clamp(P.padrao, 0, P.entradas.length - 1); historico(); tudo(); };
    el.appendChild(d);
  });
  const n = document.createElement("div"); n.className = "nota"; n.style.marginTop = "6px";
  n.innerHTML = `<label><input type="checkbox" id="chkGerados" ${P.icones.gerados !== false ? "checked" : ""}> gerar os ícones que faltarem</label><br>
    cor <input type="color" id="corIcones" value="${P.icones.cor}" style="vertical-align:middle"> · <button class="mini" id="bIconeCustom">ícone próprio…</button>`;
  el.appendChild(n);
  $("#chkGerados").onchange = (e) => { P.icones.gerados = e.target.checked; cacheIcone.clear(); historico(); desenhar(); };
  $("#corIcones").oninput = (e) => { P.icones.cor = e.target.value; cacheIcone.clear(); desenhar(); };
  $("#corIcones").onchange = () => historico();
  $("#bIconeCustom").onclick = () => {
    const cl = prompt("Para qual classe? (ex.: zorin, windows, efi, os)", "windows"); if (!cl) return;
    pedirImagem((id) => { P.icones.custom[cl.trim()] = id; historico(); desenhar(); });
  };
}
function renderPadrao() {
  const s = $("#sPadrao"); s.innerHTML = P.entradas.map((e, i) => `<option value="${i}">${e.titulo.replace(/</g, "&lt;")}</option>`).join("");
  s.value = P.padrao; $("#nTimeout").value = P.timeout;
}

/* ===================== UI: propriedades ===================== */
const MISTURAS = [["source-over", "normal"], ["screen", "tela"], ["multiply", "multiplicar"], ["overlay", "sobrepor"], ["soft-light", "luz suave"], ["lighter", "somar"], ["color-dodge", "subexposição"]];
function esquema(o) {
  const geo = [["x", "num", "Esquerda (px)"], ["y", "num", "Topo (px)"], ["w", "num", "Largura"], ["h", "num", "Altura"]];
  const comum = [["nome", "txt", "Nome"]];
  const NOVA_CAIXA = { modo: "gerado", cor: "#7aa2ff", opacidade: 22, raio: 12, borda: 1, corBorda: "#9fbaff", opBorda: 55 };
  const caixa = (k, t) => {
    if (o[k] == null && k !== "painel") return [["#" + t], ["!", "acao", "Criar " + t.toLowerCase(), (o) => { o[k] = { ...NOVA_CAIXA }; }]];
    const campos = [[k + ".modo", "info", "Origem"], [k + ".cor", "cor", "Cor"], [k + ".opacidade", "faixa", "Opacidade", 0, 100], [k + ".raio", "num", "Arredondado"], [k + ".borda", "num", "Borda (px)"], [k + ".corBorda", "cor", "Cor da borda"], [k + ".opBorda", "faixa", "Opac. borda", 0, 100]];
    return k === "painel" ? [["#"], ...campos] : [["#" + t], ...campos, ["!", "acao", "Remover " + t.toLowerCase(), (o) => { o[k] = null; }]];
  };
  switch (o.tipo) {
    case "boot_menu": return [...comum, ...geo, ["#Texto"], ["fonte", "fonte", "Fonte"], ["cor", "cor", "Cor"], ["fonteSel", "fonte", "Fonte (selec.)"], ["corSel", "cor", "Cor (selec.)"],
      ["#Itens"], ["itemH", "num", "Altura do item"], ["itemEsp", "num", "Espaço entre"], ["itemPad", "num", "Margem interna"], ["iconeW", "num", "Ícone largura"], ["iconeH", "num", "Ícone altura"], ["iconeEsp", "num", "Ícone ↔ texto"], ["maxItens", "num", "Máx. itens (0=auto)"],
      ...caixa("sel", "Destaque da seleção"), ...caixa("item", "Fundo dos outros itens"), ["#Painel do menu"], ["painel.ativo", "chk", "Usar painel"], ...caixa("painel", "").slice(1)];
    case "label": return [...comum, ...geo, ["texto", "txt", "Texto"], ["timeout", "chk", "É a contagem (%d)"], ["fonte", "fonte", "Fonte"], ["cor", "cor", "Cor"], ["align", "sel", "Alinhamento", [["left", "esquerda"], ["center", "centro"], ["right", "direita"]]],
      ["!", "nota", "Dicas: com “É a contagem” ligado, o %d vira os segundos (id __timeout__). @KEYMAP_SHORT@ mostra as teclas no idioma do GRUB."]];
    case "progress_bar": return [...comum, ...geo, ["timeout", "chk", "Segue a contagem"], ["corFrente", "cor", "Preenchimento"], ["corFundo", "cor", "Fundo"], ["corBorda", "cor", "Borda (1px)"],
      ["!", "nota", "A barra enche segundo a segundo até a contagem acabar. Use cores opacas: o GRUB não mistura transparência em retângulos."]];
    case "image": return [...comum, ...geo, ["asset", "img", "Arquivo"]];
  }
  const cam = [...comum, ["opacidade", "faixa", "Opacidade", 0, 100], ["mistura", "sel", "Mistura", MISTURAS]];
  switch (o.tipo) {
    case "solido": return [...cam, ["cor", "cor", "Cor"]];
    case "gradiente": return [...cam, ["cor1", "cor", "Cor inicial"], ["cor2", "cor", "Cor final"], ["angulo", "faixa", "Ângulo", 0, 360]];
    case "brilho": return [...cam, ["cor", "cor", "Cor"], ["x", "num", "Centro X"], ["y", "num", "Centro Y"], ["raio", "faixa", "Raio", 20, 2000]];
    case "imagem": return [...cam, ["asset", "img", "Arquivo"], ...geo, ["!", "acao", "Preencher a tela", (o) => { Object.assign(o, cobrir(img(o.asset))); }]];
    case "texto": return [...cam, ["texto", "txt", "Texto"], ["familia", "sel", "Fonte", FONTES_FUNDO.map((f) => [f, f])], ["peso", "sel", "Peso", [["normal", "normal"], ["bold", "negrito"], ["300", "fino"], ["900", "black"]]], ["tamanho", "num", "Tamanho"], ["cor", "cor", "Cor"], ["sombra", "chk", "Sombra"], ["x", "num", "X"], ["y", "num", "Y"], ["align", "sel", "Âncora", [["left", "esquerda"], ["center", "centro"], ["right", "direita"]]],
      ["!", "nota", "Texto do fundo vira pixel no background.png e aceita qualquer fonte do seu PC."]];
    case "forma": return [...cam, ["forma", "sel", "Forma", [["ret", "retângulo"], ["elipse", "elipse"]]], ["cor", "cor", "Cor"], ["raio", "num", "Arredondado"], ...geo];
    case "desfoque": return [...cam.slice(0, 2), ["raio", "faixa", "Raio", 0, 80]];
    case "ruido": return cam;
    case "vinheta": return [...cam, ["intensidade", "faixa", "Intensidade", 0, 100]];
  }
  return comum;
}
function cobrir(i) {
  if (!i) return { x: 0, y: 0, w: W, h: H };
  const s = Math.max(W / i.naturalWidth, H / i.naturalHeight), w = Math.round(i.naturalWidth * s), h = Math.round(i.naturalHeight * s);
  return { x: Math.round((W - w) / 2), y: Math.round((H - h) / 2), w, h };
}
const ler = (o, k) => k.split(".").reduce((a, p) => (a == null ? a : a[p]), o);
const gravar = (o, k, v) => { const ps = k.split("."), u = ps.pop(); ps.reduce((a, p) => a[p], o)[u] = v; };
function renderProps() {
  const el = $("#props"); el.innerHTML = "";
  const s = acharItem(selId);
  if (!s) {
    $("#tituloProps").textContent = "Propriedades";
    el.innerHTML = `<div class="vazio">Clique em algo na tela ou nas listas.<br><br>
      <b>Componentes do GRUB</b> são o que o GRUB desenha na hora: o menu, os textos, a barra e as imagens.<br><br>
      <b>Fundo</b> funciona como no Photoshop: as camadas são achatadas em um único <i>background.png</i> de 1920×1080.<br><br>
      Arraste para mover, use o quadrado azul para redimensionar e as setas (com Shift) para ajuste fino.</div>`;
    return;
  }
  const o = s.obj;
  $("#tituloProps").textContent = `Propriedades · ${NOMES_TIPO[o.tipo] || o.tipo}`;
  const box = document.createElement("div"); box.className = "props";
  const mudou = (final) => { if (s.grupo === "cam") fundoSujo = true; desenhar(); atualizarCodigo(); if (final) { historico(); renderListas(); } };
  for (const [k, tipo, rot, a, b] of esquema(o)) {
    if (k.startsWith("#")) { if (k.length > 1) { const g = document.createElement("div"); g.className = "grupo"; g.textContent = k.slice(1); box.appendChild(g); } continue; }
    if (k.includes(".") && ler(o, k.split(".")[0]) == null) continue;
    if (k.endsWith(".modo")) {
      if (ler(o, k) !== "importado") continue;
      const n = document.createElement("div"); n.className = "nota"; n.innerHTML = `Usando as imagens importadas do tema. <button class="mini">trocar por gerado</button>`;
      n.querySelector("button").onclick = () => { const base = k.split(".")[0], pp = projetoPadrao().componentes[1]; o[base] = base === "painel" ? { ...pp.painel, ativo: true } : { ...pp.sel }; mudou(true); renderProps(); };
      box.appendChild(n); continue;
    }
    if (ler(o, k.replace(/\.[^.]+$/, ".modo")) === "importado" && k.includes(".") && !k.endsWith("ativo")) continue;
    if (tipo === "nota") { const n = document.createElement("div"); n.className = "nota"; n.style.margin = "10px 0"; n.textContent = rot; box.appendChild(n); continue; }
    if (tipo === "acao") { const bt = document.createElement("button"); bt.textContent = rot; bt.style.margin = "6px 0"; bt.onclick = () => { a(o); mudou(true); renderProps(); }; box.appendChild(bt); continue; }
    const linha = document.createElement("div"); linha.className = "campo";
    const lb = document.createElement("label"); lb.textContent = rot; linha.appendChild(lb);
    const ct = document.createElement("div"); ct.className = "linha"; linha.appendChild(ct);
    const v = ler(o, k);
    if (tipo === "num" || tipo === "txt") {
      const i = document.createElement("input"); i.type = tipo === "num" ? "number" : "text"; i.value = v ?? "";
      i.oninput = () => { gravar(o, k, tipo === "num" ? Number(i.value) || 0 : i.value); mudou(false); };
      i.onchange = () => mudou(true); ct.appendChild(i);
    } else if (tipo === "cor") {
      const i = document.createElement("input"); i.type = "color"; i.value = v || "#000000";
      const t = document.createElement("input"); t.type = "text"; t.value = v || ""; t.style.width = "90px";
      i.oninput = () => { gravar(o, k, i.value); t.value = i.value; mudou(false); }; i.onchange = () => mudou(true);
      t.onchange = () => { const c = corHex(t.value, v); gravar(o, k, c); i.value = c; t.value = c; mudou(true); };
      ct.append(i, t);
    } else if (tipo === "faixa") {
      const i = document.createElement("input"); i.type = "range"; i.min = a; i.max = b; i.value = v;
      const n = document.createElement("span"); n.className = "nota"; n.style.width = "34px"; n.textContent = v;
      i.oninput = () => { gravar(o, k, Number(i.value)); n.textContent = i.value; mudou(false); }; i.onchange = () => mudou(true);
      ct.append(i, n);
    } else if (tipo === "chk") {
      const i = document.createElement("input"); i.type = "checkbox"; i.checked = !!v;
      i.onchange = () => { gravar(o, k, i.checked); mudou(true); renderProps(); }; ct.appendChild(i);
    } else if (tipo === "sel") {
      const i = document.createElement("select"); i.innerHTML = a.map(([val, t]) => `<option value="${val}">${t}</option>`).join(""); i.value = v;
      i.onchange = () => { gravar(o, k, i.value); mudou(true); }; ct.appendChild(i);
    } else if (tipo === "fonte") {
      // fontes que o install.sh gera (DejaVu…) ou .pf2 que vieram de um tema (tamanho fixo)
      const atual = v || o.fonte;
      const fam = document.createElement("select");
      const pf2s = (P.fontes || []).map((f) => f.nome);
      fam.innerHTML = (k === "fonteSel" ? `<option value="=">(igual à normal)</option>` : "") +
        `<optgroup label="Geradas pelo install.sh">${FONTES_GRUB.map((f) => `<option value="f:${f}">${f}</option>`).join("")}</optgroup>` +
        (pf2s.length ? `<optgroup label="Do tema (.pf2)">${pf2s.map((n) => `<option value="p:${n}">${n}</option>`).join("")}</optgroup>` : "");
      fam.value = !v ? "=" : v.nome && pf2s.includes(v.nome) ? `p:${v.nome}` : `f:${v.familia}`;
      if (fam.selectedIndex < 0 && v && v.nome) { fam.innerHTML += `<option value="p:${v.nome}">${v.nome} (não carregada)</option>`; fam.value = `p:${v.nome}`; }
      const peso = document.createElement("select"); peso.innerHTML = `<option value="normal">Regular</option><option value="bold">Bold</option>`; peso.value = atual.peso; peso.style.width = "78px";
      const tam = document.createElement("input"); tam.type = "number"; tam.value = atual.tamanho; tam.style.width = "52px";
      const fixa = () => { const pf = fam.value.startsWith("p:") || fam.value === "="; peso.disabled = tam.disabled = pf; };
      const valor = () => {
        if (fam.value === "=") return null;
        if (fam.value.startsWith("p:")) { const n = fam.value.slice(2); return { ...lerNomeFonte(n), nome: n }; }
        return { familia: fam.value.slice(2), peso: peso.value, tamanho: Number(tam.value) || 16 };
      };
      const ap = (final) => { gravar(o, k, valor()); fixa(); mudou(final); };
      fam.onchange = peso.onchange = tam.onchange = () => ap(true); tam.oninput = () => ap(false);
      fixa(); ct.style.flexWrap = "wrap"; ct.append(fam, peso, tam);
    } else if (tipo === "img") {
      const bt = document.createElement("button"); bt.textContent = v ? "Trocar imagem…" : "Escolher imagem…";
      bt.onclick = () => pedirImagem(async (id) => { gravar(o, k, id); if (o.tipo === "imagem") { const i = await carregarImg(P.assets[id]); Object.assign(o, cobrir(i)); } else if (o.tipo === "image") { const i = await carregarImg(P.assets[id]); o.w = i.naturalWidth; o.h = i.naturalHeight; } mudou(true); renderProps(); });
      ct.appendChild(bt);
    } else if (tipo === "info") continue;
    box.appendChild(linha);
  }
  if (o.tipo === "boot_menu") {
    const n = document.createElement("div"); n.className = "nota"; n.style.marginTop = "10px";
    n.textContent = "As bordas do destaque e do painel ficam por fora da área do item, como no GRUB. Por isso o espaço entre os itens precisa caber nelas.";
    box.appendChild(n);
  }
  el.appendChild(box);
}
let cbImagem = null;
function pedirImagem(cb) { cbImagem = cb; $("#fImg").value = ""; $("#fImg").click(); }

/* ===================== Código e trilha ===================== */
function atualizarCodigo() { $("#codigo").textContent = gerarThemeTxt(); }
function renderTrilha() {
  const tr = $("#trilha"), dur = duracaoRoteiro(), lw = tr.clientWidth || 600;
  tr.innerHTML = "";
  for (let s = 0; s < dur; s++) { const d = document.createElement("div"); d.className = "seg"; d.style.left = `${(s / dur) * 100}%`; d.style.width = `${(1 / dur) * 100}%`; d.textContent = s; tr.appendChild(d); }
  const ft = document.createElement("div"); ft.className = "fimTimeout"; ft.style.left = `${(P.timeout / dur) * 100}%`; ft.title = "fim da contagem"; tr.appendChild(ft);
  P.roteiro.forEach((ev) => {
    const d = document.createElement("div"); d.className = "ev" + (ev.tecla === "enter" ? " enter" : "");
    d.textContent = { cima: "↑", baixo: "↓", enter: "⏎ Enter" }[ev.tecla]; d.style.left = `${(ev.t / dur) * 100}%`;
    d.title = `${fmt(ev.t)} s`;
    d.oncontextmenu = (e) => { e.preventDefault(); e.stopPropagation(); P.roteiro.splice(P.roteiro.indexOf(ev), 1); historico(); renderTrilha(); desenhar(); };
    d.onmousedown = (e) => {
      if (e.button) return; e.stopPropagation();
      const r = tr.getBoundingClientRect();
      const mv = (m) => { ev.t = Math.round(clamp(((m.clientX - r.left) / r.width) * dur, 0, 60) * 10) / 10; d.style.left = `${(ev.t / dur) * 100}%`; tempo = ev.t; desenhar(); $("#tempoTxt").textContent = `${fmt(tempo)} s`; };
      const up = () => { removeEventListener("mousemove", mv); removeEventListener("mouseup", up); historico(); renderTrilha(); };
      addEventListener("mousemove", mv); addEventListener("mouseup", up);
    };
    tr.appendChild(d);
  });
  const cab = document.createElement("div"); cab.className = "cabeca"; cab.id = "cabeca"; tr.appendChild(cab);
  moverCabeca();
  void lw;
}
function moverCabeca() {
  const c = $("#cabeca"); if (c) c.style.left = `${(tempo / duracaoRoteiro()) * 100}%`;
  $("#tempoTxt").textContent = `${fmt(tempo)} s`;
}

/* ===================== Simulação ao vivo / tocar / gravar ===================== */
let raf = 0, inicio = 0, gravador = null, pedaços = [];
function pararJogo() {
  cancelAnimationFrame(raf); modo = "editor";
  $("#bTestar").textContent = "▶ Testar ao vivo"; $("#bTocar").textContent = "▶ Tocar roteiro";
  if (gravador && gravador.state !== "inactive") gravador.stop();
  mostrarAviso(""); desenhar(); renderTrilha();
}
function laco() {
  tempo = (performance.now() - inicio) / 1000;
  const fim = duracaoRoteiro();
  if (modo === "tocando" && tempo >= fim) { tempo = fim; desenhar(); moverCabeca(); return pararJogo(); }
  if (modo === "vivo") { const e = estadoEm(tempo); if (e.boot && tempo > e.boot.t0 + 2.5) { desenhar(); return pararJogo(); } }
  desenhar(); moverCabeca();
  raf = requestAnimationFrame(laco);
}
function comecar(m) {
  if (modo !== "editor") return pararJogo();
  modo = m; selId = null; renderListas(); renderProps();
  if (m === "vivo") { P.roteiro = []; mostrarAviso("Ao vivo: ↑ ↓ Enter (Esc sai). Suas teclas ficam gravadas no roteiro."); tela.focus(); $("#bTestar").textContent = "■ Parar"; }
  else { $("#bTocar").textContent = "■ Parar"; }
  inicio = performance.now(); fundoSujo = true;
  raf = requestAnimationFrame(laco);
}
function gravarVideo() {
  if (modo !== "editor") return;
  const tipos = ["video/mp4;codecs=avc1", "video/webm;codecs=vp9", "video/webm"];
  const mime = tipos.find((t) => window.MediaRecorder && MediaRecorder.isTypeSupported(t));
  if (!mime) return aviso("Este navegador não grava vídeo do canvas.");
  const stream = tela.captureStream(60);
  pedaços = [];
  gravador = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 12_000_000 });
  gravador.ondataavailable = (e) => e.data.size && pedaços.push(e.data);
  gravador.onstop = () => {
    document.body.classList.remove("gravando");
    const ext = mime.startsWith("video/mp4") ? "mp4" : "webm";
    baixar(new Blob(pedaços, { type: mime.split(";")[0] }), `grub-${P.nome}-teste.${ext}`);
    aviso(`Vídeo salvo (.${ext})`); gravador = null;
  };
  document.body.classList.add("gravando");
  gravador.start(250);
  comecar("tocando");
}
function teclaSim(tecla) {
  if (modo !== "vivo") return;
  const e = estadoEm(tempo); if (e.boot) return;
  P.roteiro.push({ t: Math.round(tempo * 10) / 10, tecla });
  renderTrilha();
}

/* ===================== Interação com a tela ===================== */
function ponto(ev) { const r = tela.getBoundingClientRect(); return { x: ((ev.clientX - r.left) / r.width) * W, y: ((ev.clientY - r.top) / r.height) * H }; }
const dentro = (p, b) => b && p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h;
function acertar(p) {
  for (let i = P.componentes.length - 1; i >= 0; i--) { const c = P.componentes[i]; if (c.visivel && dentro(p, c)) return c.id; }
  for (let i = P.camadas.length - 1; i >= 0; i--) { const c = P.camadas[i]; if (c.visivel && dentro(p, boundsCamada(c))) return c.id; }
  return null;
}
let arrasto = null;
tela.addEventListener("mousedown", (ev) => {
  if (modo !== "editor") return;
  tela.focus();
  const p = ponto(ev);
  const s = acharItem(selId);
  if (s && temTamanho(s)) {
    const b = s.grupo === "comp" ? s.obj : boundsCamada(s.obj);
    if (Math.abs(p.x - (b.x + b.w)) < 22 && Math.abs(p.y - (b.y + b.h)) < 22) { arrasto = { tipo: "tam", o: s.obj, p0: p, w0: s.obj.w, h0: s.obj.h, grupo: s.grupo }; return; }
  }
  const id = acertar(p);
  if (id !== selId) { selId = id; renderListas(); renderProps(); }
  const t = acharItem(id);
  if (t) arrasto = { tipo: "mover", o: t.obj, p0: p, x0: t.obj.x, y0: t.obj.y, grupo: t.grupo };
  desenhar();
});
addEventListener("mousemove", (ev) => {
  if (!arrasto) return;
  const p = ponto(ev), o = arrasto.o, dx = p.x - arrasto.p0.x, dy = p.y - arrasto.p0.y;
  if (arrasto.tipo === "mover") {
    o.x = Math.round(arrasto.x0 + dx); o.y = Math.round(arrasto.y0 + dy);
    const b = arrasto.grupo === "comp" ? o : boundsCamada(o);
    guiaX = guiaY = false;
    if (b && b.w !== undefined) {
      const ref = o.tipo === "brilho" ? { cx: o.x, cy: o.y } : { cx: b.x + b.w / 2, cy: b.y + b.h / 2 };
      if (Math.abs(ref.cx - W / 2) < 10) { o.x += Math.round(W / 2 - ref.cx); guiaX = true; }
      if (Math.abs(ref.cy - H / 2) < 10) { o.y += Math.round(H / 2 - ref.cy); guiaY = true; }
    }
  } else {
    o.w = Math.max(4, Math.round(arrasto.w0 + dx)); o.h = Math.max(2, Math.round(arrasto.h0 + dy));
    if (ev.shiftKey && arrasto.h0) o.h = Math.round(o.w * (arrasto.h0 / arrasto.w0));
  }
  if (arrasto.grupo === "cam") fundoSujo = true;
  desenhar(); atualizarCodigo();
});
addEventListener("mouseup", () => { if (arrasto) { arrasto = null; guiaX = guiaY = false; historico(); renderProps(); desenhar(); } });

addEventListener("keydown", (ev) => {
  const emCampo = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
  if (modo === "vivo") {
    const m = { ArrowDown: "baixo", ArrowUp: "cima", Enter: "enter" }[ev.key];
    if (m) { ev.preventDefault(); teclaSim(m); return; }
    if (ev.key === "Escape") { pararJogo(); return; }
  }
  if (emCampo) return;
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "z") { ev.preventDefault(); ev.shiftKey ? refazerF() : desfazer(); return; }
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === "y") { ev.preventDefault(); refazerF(); return; }
  if (modo !== "editor") { if (ev.key === "Escape") pararJogo(); return; }
  const s = acharItem(selId); if (!s) return;
  const passo = ev.shiftKey ? 10 : 1;
  const d = { ArrowLeft: [-passo, 0], ArrowRight: [passo, 0], ArrowUp: [0, -passo], ArrowDown: [0, passo] }[ev.key];
  if (d && s.obj.x !== undefined) { ev.preventDefault(); s.obj.x += d[0]; s.obj.y += d[1]; if (s.grupo === "cam") fundoSujo = true; desenhar(); atualizarCodigo(); clearTimeout(tNudge); tNudge = setTimeout(() => { historico(); renderProps(); }, 300); }
  if (ev.key === "Delete") { s.lista.splice(s.lista.indexOf(s.obj), 1); selId = null; fundoSujo = true; historico(); tudo(); }
});
let tNudge = 0;

/* ===================== Avisos ===================== */
let tToast = 0;
function aviso(t, acao, ms = 3500) {
  const e = $("#toast"); e.textContent = t;
  if (acao) { const b = document.createElement("button"); b.className = "mini prim"; b.textContent = acao[0]; b.onclick = () => { e.style.display = "none"; acao[1](); }; e.appendChild(b); }
  e.style.display = "block"; clearTimeout(tToast); tToast = setTimeout(() => (e.style.display = "none"), ms);
}
function mostrarAviso(t) { const e = $("#avisoPalco"); e.textContent = t; e.style.display = t ? "block" : "none"; }

/* ===================== Ligações ===================== */
function tudo() {
  $("#nomeTema").value = P.nome; $("#chkPx").checked = P.unidadesPx;
  renderListas(); renderProps(); renderEntradas(); renderPadrao(); atualizarCodigo(); renderTrilha(); desenhar();
}
document.querySelectorAll(".menuAdd").forEach((m) => {
  m.querySelector("button").onclick = (e) => { e.stopPropagation(); document.querySelectorAll(".menuAdd").forEach((x) => x !== m && x.classList.remove("aberto")); m.classList.toggle("aberto"); };
  m.querySelectorAll("[data-add]").forEach((b) => (b.onclick = () => {
    m.classList.remove("aberto");
    const t = b.dataset.add, grupo = b.parentElement.dataset.grupo;
    const fim = (o, lista) => { lista.push(o); selId = o.id; if (grupo === "cam") fundoSujo = true; historico(); tudo(); };
    if (grupo === "comp") {
      const c = novoComp(t);
      if (t === "image") return pedirImagem(async (id) => { const i = await carregarImg(P.assets[id]); c.asset = id; c.w = i.naturalWidth; c.h = i.naturalHeight; c.x = Math.round((W - c.w) / 2); c.y = Math.round((H - c.h) / 2); fim(c, P.componentes); });
      fim(c, P.componentes);
    } else {
      const c = novaCamada(t);
      if (t === "imagem") return pedirImagem(async (id) => { c.asset = id; Object.assign(c, cobrir(await carregarImg(P.assets[id]))); fim(c, P.camadas); });
      fim(c, P.camadas);
    }
  }));
});
addEventListener("click", () => document.querySelectorAll(".menuAdd").forEach((x) => x.classList.remove("aberto")));
$("#fImg").onchange = async (e) => { const f = e.target.files[0]; if (!f || !cbImagem) return; const id = addAsset(await lerArquivo(f)); const cb = cbImagem; cbImagem = null; cb(id); };
$("#nomeTema").onchange = (e) => { P.nome = e.target.value.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "-") || "meu-tema"; e.target.value = P.nome; historico(); atualizarCodigo(); };
$("#chkPx").onchange = (e) => { P.unidadesPx = e.target.checked; historico(); atualizarCodigo(); };
$("#nTimeout").onchange = (e) => { P.timeout = clamp(parseInt(e.target.value) || 10, 1, 60); e.target.value = P.timeout; historico(); renderTrilha(); desenhar(); };
$("#sPadrao").onchange = (e) => { P.padrao = Number(e.target.value); historico(); desenhar(); };
$("#bAddEntrada").onclick = () => { P.entradas.push({ titulo: "Nova entrada", classe: "os" }); historico(); tudo(); };
$("#bLimparRoteiro").onclick = () => { P.roteiro = []; historico(); renderTrilha(); desenhar(); };
$("#bTestar").onclick = () => comecar("vivo");
$("#bTocar").onclick = () => comecar("tocando");
$("#bGravar").onclick = gravarVideo;
$("#bExportar").onclick = () => exportarZip().catch((e) => aviso("Erro ao exportar: " + e.message));
$("#bSalvarPasta").onclick = () => salvarTema().catch((e) => aviso("Erro: " + e.message));
$("#bTestarGrub").onclick = () => testarNoGrub();
$("#bCopiar").onclick = () => navigator.clipboard.writeText(gerarThemeTxt()).then(() => aviso("theme.txt copiado"));
$("#bDesfazer").onclick = desfazer; $("#bRefazer").onclick = refazerF;
$("#bNovo").onclick = () => { if (!confirm("Começar do modelo padrão? (o projeto atual se perde se não foi salvo)")) return; P = projetoPadrao(); selId = null; fundoSujo = true; cacheIcone.clear(); historico(); tudo(); };
$("#bAbrirTema").onclick = () => { $("#fTema").value = ""; $("#fTema").click(); };
$("#fTema").onchange = (e) => importarPasta(e.target.files).catch((er) => aviso("Erro ao importar: " + er.message));
$("#bAbrirProj").onclick = () => { $("#fProj").value = ""; $("#fProj").click(); };
$("#fProj").onchange = async (e) => {
  try { const j = JSON.parse(await e.target.files[0].text()); P = { ...projetoPadrao(), ...j }; selId = null; fundoSujo = true; cacheIcone.clear(); historico(); tudo(); aviso("Projeto aberto"); }
  catch (er) { aviso("Arquivo inválido: " + er.message); }
};
$("#bSalvarProj").onclick = () => baixar(new Blob([JSON.stringify(P)], { type: "application/json" }), `${P.nome}.grubstudio.json`);
$("#trilha").addEventListener("mousedown", (e) => {
  if (e.button || modo !== "editor") return;
  const r = e.currentTarget.getBoundingClientRect(), dur = duracaoRoteiro();
  const ir = (m) => { tempo = clamp(((m.clientX - r.left) / r.width) * dur, 0, dur); moverCabeca(); desenhar(); };
  ir(e);
  const up = () => { removeEventListener("mousemove", ir); removeEventListener("mouseup", up); };
  addEventListener("mousemove", ir); addEventListener("mouseup", up);
});
$("#trilha").addEventListener("contextmenu", (e) => {
  e.preventDefault();
  const r = e.currentTarget.getBoundingClientRect();
  const t = Math.round(((e.clientX - r.left) / r.width) * duracaoRoteiro() * 10) / 10;
  P.roteiro.push({ t, tecla: e.altKey ? "enter" : e.shiftKey ? "cima" : "baixo" });
  historico(); renderTrilha(); desenhar();
});
addEventListener("resize", () => renderTrilha());

/* ===================== Galeria de temas prontos ===================== */
let catalogo = null;
async function abrirGaleria() {
  if (!servidorOk) return aviso("A galeria precisa do servidor local: abra pelo GrubStudio.exe (ou rode  node servidor.cjs).");
  $("#galeria").hidden = false;
  if (!catalogo) catalogo = await (await fetch("/api/galeria")).json();
  const el = $("#cartoes"); el.innerHTML = "";
  for (const t of catalogo) {
    const c = document.createElement("div"); c.className = "cartao";
    const vars = Object.entries(t.variantes);
    c.innerHTML = `<img alt="" loading="lazy"><div class="corpo">
      <div class="titulo"></div><div class="nota estilo"></div>
      <div class="vars">${vars.map(([k, d]) => `<span>${d.r}</span><select data-k="${k}">${d.o.map((o) => `<option value="${o.v}">${o.r}</option>`).join("")}</select>`).join("")}</div>
      <div class="nota">${t.licenca} · <a target="_blank" rel="noopener" href="https://github.com/${t.repo}">${t.repo}</a></div>
      <div class="botoes"><button class="prim" data-a="abrir">Abrir</button><button data-a="pecas">Pegar peças</button></div></div>`;
    c.querySelector(".titulo").textContent = t.nome;
    c.querySelector(".estilo").textContent = t.estilo;
    for (const [k, d] of vars) if (d.padrao) c.querySelector(`select[data-k="${k}"]`).value = d.padrao;
    const params = () => new URLSearchParams([...c.querySelectorAll("select")].map((s) => [s.dataset.k, s.value])).toString();
    const previa = () => { const i = c.querySelector("img"); i.style.opacity = 0.4; i.onload = () => (i.style.opacity = 1); i.onerror = () => (i.style.opacity = 0.15); i.src = `/api/galeria/${t.id}/previa?${params()}`; };
    c.querySelectorAll("select").forEach((s) => (s.onchange = previa));
    previa();
    c.querySelectorAll("[data-a]").forEach((b) => (b.onclick = async () => {
      const mesclar = b.dataset.a === "pecas";
      const rotulo = b.textContent; b.disabled = true; b.textContent = "Baixando…";
      try {
        const r = await fetch(`/api/galeria/${t.id}/tema?${params()}`);
        const j = await r.json();
        if (!r.ok) throw new Error(j.erro || r.status);
        const sufixo = Object.values(j.escolha).join("-");
        await importarMapa(mapaDeGaleria(j.arquivos), {
          nome: t.id + (sufixo ? "-" + sufixo : ""), mesclar,
          credito: { nome: t.nome + (sufixo ? ` (${sufixo})` : ""), repo: t.repo, licenca: t.licenca },
        });
        $("#galeria").hidden = true;
      } catch (e) { aviso("Não deu para baixar: " + e.message); }
      finally { b.disabled = false; b.textContent = rotulo; }
    }));
    el.appendChild(c);
  }
}
$("#bGaleria").onclick = () => abrirGaleria().catch((e) => aviso("Galeria: " + e.message));
$("#bFecharGaleria").onclick = () => ($("#galeria").hidden = true);
$("#galeria").onclick = (e) => { if (e.target.id === "galeria") $("#galeria").hidden = true; };

/* ===================== Início ===================== */
(async function iniciar() {
  try { const s = localStorage.getItem("grubstudio"); if (s) P = { ...projetoPadrao(), ...JSON.parse(s) }; } catch { /* começa do padrão */ }
  pronto = true;
  ultimoSnap = snap();
  tudo();
  precarregarImagens();
  if (document.fonts) document.fonts.ready.then(() => { fundoSujo = true; desenhar(); });
  if (location.protocol === "file:") return; // aberto como arquivo: só o .zip
  let j = null;
  for (let i = 0; i < 6 && !j; i++) {
    try { const r = await fetch("/api/ping", { cache: "no-store" }); if (r.ok) j = await r.json(); } catch { /* tenta de novo */ }
    if (!j) await new Promise((ok) => setTimeout(ok, 500));
  }
  if (!j?.grubstudio) return;
  servidorOk = true; $("#bSalvarPasta").style.display = ""; $("#bTestarGrub").style.display = "";
  if (j.app) {
    document.title = "GRUB Studio";
    let falhas = 0, relogio = 0;
    const sinal = () => fetch("/api/vivo", { cache: "no-store" })
      .then(() => { falhas = 0; })
      .catch(() => { if (++falhas >= 2) { clearInterval(relogio); appFechado(); } });
    sinal(); relogio = setInterval(sinal, 10000);
  }
})();
// O app (o .exe) saiu: troca a tela por um aviso em vez da página de erro do navegador.
function appFechado() {
  if (document.getElementById("appFechado")) return;
  try { localStorage.setItem("grubstudio", JSON.stringify(P)); } catch { /* sem espaço */ }
  const d = document.createElement("div");
  d.id = "appFechado";
  d.style.cssText = "position:fixed;inset:0;z-index:9999;display:grid;place-items:center;background:rgba(8,10,20,.92);color:#e8ecf5;font:16px system-ui;text-align:center;padding:24px";
  d.innerHTML = "<div><b style='font-size:20px'>O GRUB Studio foi fechado.</b><p>Seu projeto ficou guardado. Feche esta janela e abra o GrubStudio.exe de novo.</p></div>";
  document.body.appendChild(d);
}

// Ganchos para testes automatizados
window.GrubStudio = { get projeto() { return P; }, gerarThemeTxt, gerarInstallSh, arquivosDoTema, estadoEm, parseThemeTxt, salvarNoServidor, Zip, importarMapa, mapaDeGaleria, pf2De };
