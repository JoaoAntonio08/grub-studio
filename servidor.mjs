// Servidor local do GRUB Studio: serve a pasta studio/ e deixa o botão
// "Salvar em exportado/" gravar o tema direto em GrubStudio/exportado/.
// Uso: node servidor.mjs   (porta 4870, só em 127.0.0.1)
import http from "node:http";
import { readFile, mkdir, writeFile, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = path.dirname(fileURLToPath(import.meta.url));
const STUDIO = path.join(RAIZ, "studio");
const SAIDA = path.join(RAIZ, "exportado");
const PORTA = Number(process.env.PORT) || 4870;
const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css", ".png": "image/png", ".json": "application/json" };

/* ===================== Galeria: temas prontos, baixados do GitHub de cada autor ===================== */
const CACHE = path.join(RAIZ, "galeria-cache");
const DISTROS = "acer almalinux aorus apple arch-linux archcraft arco-linux artix-linux asrock asus-rog asus-tuf asus bedrock-linux centos chromeos debian deepin dell elementaryos endeavouros fedora framework framework13 freebsd fujitsu garuda gentoo gigabyte hp-omen hp-victus hp huawei kde-neon kingston kubuntu legion lenovo lg linux-lite linux-mint lubuntu manjaro medion msi mx-linux nixos nobara opensuse parabola pop-os proxmox razer rocky-linux samsung slackware solus supermicro system76 thinkpad toshiba ubuntu-mate ubuntu ultramarine vaio vanilla-os ventoy void-linux windows-10 windows-11 xero-linux zorin-os".split(" ");
const op = (...v) => v.map((x) => (Array.isArray(x) ? { v: x[0], r: x[1] } : { v: x, r: x }));
// Cada receita diz de onde vem cada arquivo do tema montado (o mesmo que o install.sh do autor faz).
// Regras: { arq, para } copia um arquivo; { pasta, para, filtro } copia uma pasta inteira.
const GALERIA = [
  {
    id: "minegrub-world", nome: "Minegrub (seleção de mundos)", estilo: "Minecraft, lista de mundos", repo: "Lxtharia/minegrub-world-sel-theme", ramo: "dev", licenca: "MIT",
    previa: () => "assets/theme-preview.png",
    regras: () => [{ pasta: "minegrub-world-selection/", para: "" }],
  },
  {
    id: "minegrub", nome: "Minegrub (menu principal)", estilo: "Minecraft, tela inicial", repo: "Lxtharia/minegrub-theme", ramo: "dev", licenca: "MIT",
    previa: () => "minegrub/background.png",
    regras: () => [{ pasta: "minegrub/", para: "", filtro: (p) => !p.startsWith("backgrounds/") }],
  },
  {
    id: "grub2-themes", nome: "Tela / Vimix / Stylish / WhiteSur", estilo: "Moderno, ícones por sistema", repo: "vinceliuice/grub2-themes", ramo: "master", licenca: "GPL-3.0",
    variantes: { tema: { r: "Tema", o: op("tela", "vimix", "stylish", "whitesur") }, icones: { r: "Ícones", o: op(["color", "coloridos"], ["white", "brancos"], ["whitesur", "whitesur"]) } },
    previa: (v) => `backgrounds/1080p/background-${v.tema}.jpg`,
    regras: (v) => [
      { pasta: "common/", para: "", filtro: (p) => p.endsWith(".pf2") },
      { arq: "config/theme-1080p.txt", para: "theme.txt" },
      { arq: `backgrounds/1080p/background-${v.tema}.jpg`, para: "background.jpg" },
      { pasta: `assets/assets-${v.icones}/icons-1080p/`, para: "icons/" },
      { pasta: "assets/assets-select/select-1080p/", para: "" },
      { arq: "assets/info-1080p.png", para: "info.png" },
    ],
  },
  {
    id: "elegant", nome: "Elegant", estilo: "Fundos de paisagem", repo: "vinceliuice/Elegant-grub2-themes", ramo: "main", licenca: "GPL-3.0",
    variantes: {
      tema: { r: "Paisagem", o: op(["forest", "floresta"], ["mojave", "mojave"], ["mountain", "montanha"], ["wave", "onda"]) },
      tipo: { r: "Painel", o: op(["window", "janela"], ["float", "flutuante"], ["sharp", "reto"], ["blur", "desfocado"]) },
      lado: { r: "Lado", o: op(["left", "esquerda"], ["right", "direita"]) },
      cor: { r: "Cor", o: op(["dark", "escuro"], ["light", "claro"]) },
    },
    previa: (v) => `backgrounds/backgrounds-${v.tema}/background-${v.tema}-${v.tipo}-${v.lado}-${v.cor}.jpg`,
    regras: (v) => {
      const blur = v.tipo === "blur", o = "assets/assets-other/other-1080p/";
      const sel = blur ? "white" : `${v.tema}-${v.cor}`;
      const info = `${blur ? "sharp" : v.tipo}-${v.lado}${v.tema === "forest" ? "-alt" : ""}.png`;
      return [
        { pasta: "common/", para: "", filtro: (p) => /^(terminus.*|unifont-16)\.pf2$/.test(p) },
        { arq: `backgrounds/backgrounds-${v.tema}/background-${v.tema}-${v.tipo}-${v.lado}-${v.cor}.jpg`, para: "background.jpg" },
        { pasta: `assets/assets-icons-${v.cor}/icons-${v.cor}-1080p/`, para: "icons/" },
        { arq: blur ? `config/theme-sharp-${v.lado}-dark-1080p.txt` : `config/theme-${v.tipo}-${v.lado}-${v.cor}-1080p.txt`, para: "theme.txt" },
        ...["e", "c", "w"].map((d) => ({ arq: `${o}select_${d}-${sel}.png`, para: `select_${d}.png` })),
        { arq: o + info, para: "info.png" },
        { arq: `${o}Default.png`, para: "logo.png" },
      ];
    },
  },
  {
    id: "catppuccin", nome: "Catppuccin", estilo: "Tons pastel escuros", repo: "catppuccin/grub", ramo: "main", licenca: "MIT",
    variantes: { sabor: { r: "Sabor", o: op("mocha", "macchiato", "frappe", "latte") } },
    previa: (v) => `assets/grub-${v.sabor}.png`,
    regras: (v) => [{ pasta: `src/catppuccin-${v.sabor}-grub-theme/`, para: "" }],
  },
  {
    id: "fallout", nome: "Fallout", estilo: "Terminal verde do Pip-Boy", repo: "shvchk/fallout-grub-theme", ramo: "master", licenca: "MIT",
    previa: () => "background.png",
    regras: () => [{ pasta: "", para: "", filtro: (p) => /\.(txt|png|pf2)$/.test(p) && !/^(LICENSE|README)/.test(p) }],
  },
  {
    id: "poly-dark", nome: "Poly dark", estilo: "Escuro e minimalista", repo: "shvchk/poly-dark", ramo: "master", licenca: "MIT",
    previa: () => "background.png",
    regras: () => [{ pasta: "", para: "", filtro: (p) => /\.(txt|png|pf2)$/.test(p) && !/^(LICENSE|README)/.test(p) }],
  },
  {
    id: "distro", nome: "Distro themes", estilo: "Fundo com o logo de cada distro ou marca", repo: "AdisonCavani/distro-grub-themes", ramo: "master", licenca: "GPL-3.0",
    variantes: { distro: { r: "Sistema", o: op(...DISTROS), padrao: "zorin-os" } },
    previa: (v) => `assets/backgrounds/${v.distro}.png`,
    regras: (v) => [
      { arq: "assets/theme.txt", para: "theme.txt" },
      { arq: `assets/backgrounds/${v.distro}.png`, para: "background.png" },
      { pasta: "assets/fonts/", para: "" },
      { pasta: "assets/icons/", para: "icons/" },
      { pasta: "assets/menu/", para: "" },
    ],
  },
];
const GH = { headers: { "user-agent": "grub-studio-local" } };
const pastaRepo = (r) => path.join(CACHE, r.repo.replace("/", "__"));
async function arvore(r) {
  const arq = path.join(pastaRepo(r), "_arvore.json");
  try { return JSON.parse(await readFile(arq, "utf8")); } catch { /* baixa */ }
  const resp = await fetch(`https://api.github.com/repos/${r.repo}/git/trees/${r.ramo}?recursive=1`, GH);
  if (!resp.ok) throw new Error(`GitHub respondeu ${resp.status} ao listar ${r.repo}`);
  const lista = (await resp.json()).tree.filter((x) => x.type === "blob").map((x) => x.path);
  await mkdir(pastaRepo(r), { recursive: true });
  await writeFile(arq, JSON.stringify(lista));
  return lista;
}
async function arquivoRepo(r, p) {
  const local = path.join(pastaRepo(r), "arquivos", ...p.split("/"));
  try { return await readFile(local); } catch { /* baixa */ }
  const resp = await fetch(`https://raw.githubusercontent.com/${r.repo}/${r.ramo}/${p.split("/").map(encodeURIComponent).join("/")}`, GH);
  if (!resp.ok) throw new Error(`não consegui baixar ${p} (${resp.status})`);
  const dados = Buffer.from(await resp.arrayBuffer());
  await mkdir(path.dirname(local), { recursive: true });
  await writeFile(local, dados);
  return dados;
}
function variantesDe(r, q) {
  const v = {};
  for (const [k, d] of Object.entries(r.variantes || {})) {
    const pedido = q.get(k);
    v[k] = d.o.some((x) => x.v === pedido) ? pedido : d.padrao || d.o[0].v;
  }
  return v;
}
async function montarTema(r, v) {
  const lista = await arvore(r);
  const plano = new Map(); // destino -> origem
  for (const g of r.regras(v)) {
    if (g.arq) { if (lista.includes(g.arq)) plano.set(g.para, g.arq); continue; }
    for (const p of lista) {
      if (!p.startsWith(g.pasta)) continue;
      const rel = p.slice(g.pasta.length);
      if (g.filtro && !g.filtro(rel)) continue;
      if (!g.filtro && /(^|\/)(LICENSE|README[^/]*|\.gitignore)$/.test(rel)) continue;
      plano.set(g.para + rel, p);
    }
  }
  if (lista.includes("LICENSE")) plano.set("LICENSE", "LICENSE");
  const itens = [...plano];
  const arquivos = [];
  for (let i = 0; i < itens.length; i += 8) {
    const lote = await Promise.all(itens.slice(i, i + 8).map(async ([para, de]) => ({ caminho: para, base64: (await arquivoRepo(r, de)).toString("base64") })));
    arquivos.push(...lote);
  }
  return arquivos;
}
const publico = (r) => ({ id: r.id, nome: r.nome, estilo: r.estilo, repo: r.repo, licenca: r.licenca, variantes: r.variantes || {} });

// aceita só caminhos relativos simples, sem "..", sem drive, sem barra inicial
const seguro = (p) => typeof p === "string" && p.length < 200 && /^[\w.\-/]+$/.test(p) && !p.split("/").some((s) => s === ".." || s === "") && !p.startsWith("/");

async function lerCorpo(req, limite = 80 * 1024 * 1024) {
  const partes = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > limite) throw new Error("grande demais"); partes.push(c); }
  return Buffer.concat(partes).toString("utf8");
}

http.createServer(async (req, res) => {
  const json = (cod, obj) => { res.writeHead(cod, { "content-type": "application/json" }); res.end(JSON.stringify(obj)); };
  try {
    const url = new URL(req.url, "http://x");
    if (url.pathname === "/api/ping") return json(200, { grubstudio: true });
    if (url.pathname === "/api/galeria") return json(200, GALERIA.map(publico));
    const mg = url.pathname.match(/^\/api\/galeria\/([\w-]+)\/(tema|previa)$/);
    if (mg) {
      const r = GALERIA.find((x) => x.id === mg[1]);
      if (!r) return json(404, { erro: "tema desconhecido" });
      const v = variantesDe(r, url.searchParams);
      if (mg[2] === "previa") {
        const p = r.previa(v);
        const dados = await arquivoRepo(r, p);
        res.writeHead(200, { "content-type": p.endsWith(".png") ? "image/png" : "image/jpeg", "cache-control": "max-age=86400" });
        return res.end(dados);
      }
      return json(200, { ...publico(r), escolha: v, arquivos: await montarTema(r, v) });
    }
    if (url.pathname === "/api/salvar" && req.method === "POST") {
      const { pasta, arquivos } = JSON.parse(await lerCorpo(req));
      if (!seguro(pasta) || pasta.includes("/") || !Array.isArray(arquivos)) return json(400, { erro: "pedido inválido" });
      for (const a of arquivos) if (!seguro(a.caminho)) return json(400, { erro: `caminho recusado: ${a.caminho}` });
      const destino = path.join(SAIDA, pasta);
      await rm(destino, { recursive: true, force: true });
      for (const a of arquivos) {
        const alvo = path.join(destino, a.caminho);
        if (!alvo.startsWith(destino + path.sep)) return json(400, { erro: "caminho fora da pasta" });
        await mkdir(path.dirname(alvo), { recursive: true });
        let dados = Buffer.from(a.base64, "base64");
        if (/\.(sh|txt|cfg)$/.test(a.caminho)) dados = Buffer.from(dados.toString("utf8").replace(/\r\n/g, "\n"));
        await writeFile(alvo, dados);
      }
      return json(200, { destino: path.relative(RAIZ, destino), arquivos: arquivos.length });
    }
    let rel = decodeURIComponent(url.pathname);
    if (rel === "/") rel = "/index.html";
    const arq = path.join(STUDIO, rel);
    if (!arq.startsWith(STUDIO + path.sep)) return json(403, { erro: "proibido" });
    const dados = await readFile(arq);
    res.writeHead(200, { "content-type": TIPOS[path.extname(arq)] || "application/octet-stream", "cache-control": "no-store" });
    res.end(dados);
  } catch (e) {
    if (e.code === "ENOENT") return json(404, { erro: "não encontrado" });
    json(500, { erro: e.message });
  }
}).listen(PORTA, "127.0.0.1", () => console.log(`GRUB Studio em http://127.0.0.1:${PORTA}`));
