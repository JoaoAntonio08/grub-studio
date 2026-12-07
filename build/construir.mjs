// Monta dist/GrubStudio.exe: um arquivo só, com o Node e a interface dentro (Node "Single Executable Application").
//   npm install      (uma vez: postject e rcedit)
//   npm run exe
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BUILD = path.join(RAIZ, "build"), DIST = path.join(RAIZ, "dist");
const EXE = path.join(DIST, "GrubStudio.exe");
const pacote = JSON.parse(readFileSync(path.join(RAIZ, "package.json"), "utf8"));
const passo = (t) => console.log(`\n> ${t}`);

/* ---------- Ícone: desenhado aqui mesmo (painel arredondado com um menu de boot) ---------- */
function png(tam, pixel) {
  const linhas = Buffer.alloc((tam * 4 + 1) * tam);
  for (let y = 0; y < tam; y++) {
    linhas[y * (tam * 4 + 1)] = 0;
    for (let x = 0; x < tam; x++) pixel(x, y).forEach((v, i) => (linhas[y * (tam * 4 + 1) + 1 + x * 4 + i] = v));
  }
  const bloco = (tipo, dados) => {
    const t = Buffer.concat([Buffer.from(tipo), dados]);
    const n = Buffer.alloc(4); n.writeUInt32BE(dados.length);
    const c = Buffer.alloc(4); c.writeUInt32BE(zlib.crc32(t));
    return Buffer.concat([n, t, c]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(tam, 0); ihdr.writeUInt32BE(tam, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), bloco("IHDR", ihdr), bloco("IDAT", zlib.deflateSync(linhas, { level: 9 })), bloco("IEND", Buffer.alloc(0))]);
}
const dentroRet = (u, v, x0, y0, x1, y1, r) => {
  if (u < x0 || u > x1 || v < y0 || v > y1) return false;
  const cx = Math.min(Math.max(u, x0 + r), x1 - r), cy = Math.min(Math.max(v, y0 + r), y1 - r);
  return (u - cx) ** 2 + (v - cy) ** 2 <= r * r;
};
const mistura = (a, b, k) => [0, 1, 2].map((i) => Math.round(a[i] * (1 - k) + b[i] * k)).concat(a[3]);
// cor de um ponto em coordenadas 0..1 (antes do antisserrilhado)
function corIcone(u, v) {
  if (!dentroRet(u, v, 0.04, 0.04, 0.96, 0.96, 0.2)) return null;
  const t = (u + v) / 2;
  let cor = [Math.round(28 + 80 * t), Math.round(40 + 36 * t), Math.round(110 + 135 * t), 255];
  for (const [y, a] of [[0.27, 0.42], [0.45, 1], [0.63, 0.42]]) {
    if (a === 1 && dentroRet(u, v, 0.17, y - 0.075, 0.83, y + 0.075, 0.05)) cor = mistura(cor, [255, 255, 255], 0.22);
    if (dentroRet(u, v, a === 1 ? 0.33 : 0.25, y - 0.022, a === 1 ? 0.76 : 0.68, y + 0.022, 0.022)) cor = mistura(cor, [255, 255, 255], a);
    if (a === 1 && dentroRet(u, v, 0.22, y - 0.035, 0.29, y + 0.035, 0.012)) cor = mistura(cor, [120, 230, 200], 1);
  }
  if (dentroRet(u, v, 0.3, 0.79, 0.7, 0.82, 0.015)) cor = mistura(cor, [255, 255, 255], 0.35);
  return cor;
}
function desenharIcone(tam) {
  const S = 4;
  return png(tam, (x, y) => {
    const soma = [0, 0, 0, 0];
    for (let i = 0; i < S; i++) for (let j = 0; j < S; j++) {
      const c = corIcone((x + (i + 0.5) / S) / tam, (y + (j + 0.5) / S) / tam);
      if (c) { soma[0] += c[0] * 255; soma[1] += c[1] * 255; soma[2] += c[2] * 255; soma[3] += 255; }
    }
    const a = soma[3] / (S * S);
    return a ? [soma[0] / soma[3], soma[1] / soma[3], soma[2] / soma[3], a].map(Math.round) : [0, 0, 0, 0];
  });
}
function ico(tamanhos) {
  const imgs = tamanhos.map((t) => ({ t, d: desenharIcone(t) }));
  const cab = Buffer.alloc(6); cab.writeUInt16LE(1, 2); cab.writeUInt16LE(imgs.length, 4);
  let off = 6 + 16 * imgs.length;
  const entradas = imgs.map(({ t, d }) => {
    const e = Buffer.alloc(16);
    e[0] = t >= 256 ? 0 : t; e[1] = t >= 256 ? 0 : t; e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6);
    e.writeUInt32LE(d.length, 8); e.writeUInt32LE(off, 12); off += d.length;
    return e;
  });
  return Buffer.concat([cab, ...entradas, ...imgs.map((i) => i.d)]);
}

passo("Desenhando o ícone");
mkdirSync(BUILD, { recursive: true }); mkdirSync(DIST, { recursive: true });
writeFileSync(path.join(BUILD, "icone.ico"), ico([16, 24, 32, 48, 64, 256]));
writeFileSync(path.join(RAIZ, "studio", "icone.png"), desenharIcone(256));

/* ---------- Pacote SEA ---------- */
passo("Empacotando a interface e o servidor");
const config = {
  main: path.join(RAIZ, "servidor.cjs"),
  output: path.join(BUILD, "sea-prep.blob"),
  disableExperimentalSEAWarning: true,
  useCodeCache: true,
  assets: { "index.html": path.join(RAIZ, "studio", "index.html"), "studio.js": path.join(RAIZ, "studio", "studio.js"), "icone.png": path.join(RAIZ, "studio", "icone.png") },
};
writeFileSync(path.join(BUILD, "sea-config.json"), JSON.stringify(config, null, 2));
execFileSync(process.execPath, ["--experimental-sea-config", path.join(BUILD, "sea-config.json")], { stdio: "inherit" });

passo("Copiando o Node e colocando ícone e nome");
rmSync(EXE, { force: true });
copyFileSync(process.execPath, EXE);
const require = createRequire(import.meta.url);
const rceditMod = require("rcedit");
const rcedit = rceditMod.rcedit || rceditMod.default || rceditMod;
await rcedit(EXE, {
  icon: path.join(BUILD, "icone.ico"),
  "file-version": pacote.version, "product-version": pacote.version,
  "version-string": { ProductName: "GRUB Studio", FileDescription: "GRUB Studio", CompanyName: "João Antonio Biffi", LegalCopyright: "MIT · João Antonio Biffi", OriginalFilename: "GrubStudio.exe", InternalName: "GrubStudio" },
});

passo("Injetando o app no executável");
execFileSync(process.execPath, [require.resolve("postject/dist/cli.js"), EXE, "NODE_SEA_BLOB", config.output, "--sentinel-fuse", "NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2", "--overwrite"], { stdio: "inherit" });

// Subsistema "GUI": o Windows não abre a janela preta de console junto com o app.
passo("Trocando para aplicativo de janela (sem console)");
const bin = readFileSync(EXE);
const pe = bin.readUInt32LE(0x3c);
if (bin.toString("latin1", pe, pe + 4) !== "PE\0\0") throw new Error("cabeçalho PE não encontrado");
bin.writeUInt16LE(2, pe + 24 + 68);
writeFileSync(EXE, bin);

console.log(`\nPronto: ${EXE} (${(bin.length / 1048576).toFixed(1)} MB)`);
