// Motor do GRUB Studio: serve a interface, grava os temas, monta a galeria e chama o teste no WSL.
//
//   node servidor.cjs          modo desenvolvimento: usa as pastas do repositório (exportado/, galeria-cache/)
//   node servidor.cjs --app    abre como aplicativo (janela própria, pastas do usuário)
//   GrubStudio.exe             o mesmo que --app, com a interface embutida no executável
"use strict";
const http = require("node:http");
const fs = require("node:fs");
const { readFile, mkdir, writeFile, rm } = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { spawn, execFileSync } = require("node:child_process");

let sea = null;
try { sea = require("node:sea"); if (!sea.isSea()) sea = null; } catch { sea = null; }
const MODO_APP = !!sea || process.argv.includes("--app");
const RAIZ = sea ? path.dirname(process.execPath) : __dirname;
const STUDIO = path.join(__dirname, "studio");
const VERSAO = "1.0.1";

// No modo app os dados ficam com o usuário: temas em Documentos\GRUB Studio, cache e janela em %LOCALAPPDATA%\GrubStudio.
function pastaDocumentos() {
  try {
    const p = execFileSync("powershell.exe", ["-NoProfile", "-Command", "[Environment]::GetFolderPath('MyDocuments')"], { encoding: "utf8", windowsHide: true }).trim();
    if (p) return p;
  } catch { /* usa o padrão */ }
  return path.join(os.homedir(), "Documents");
}
const DADOS = MODO_APP ? path.join(process.env.LOCALAPPDATA || os.homedir(), "GrubStudio") : RAIZ;
const SAIDA = MODO_APP ? path.join(pastaDocumentos(), "GRUB Studio") : path.join(RAIZ, "exportado");
fs.mkdirSync(DADOS, { recursive: true });
const LOG = path.join(DADOS, "grubstudio.log");
const log = (...a) => { const l = `[${new Date().toISOString()}] ${a.join(" ")}\n`; if (MODO_APP) fs.appendFileSync(LOG, l); else process.stdout.write(l); };

// A interface vem do executável (SEA) ou da pasta studio/
async function arquivoInterface(rel) {
  if (sea) return Buffer.from(sea.getAsset(rel.replace(/^\//, "")));
  const arq = path.join(STUDIO, rel);
  if (!arq.startsWith(STUDIO + path.sep)) throw Object.assign(new Error("proibido"), { code: "ENOENT" });
  return readFile(arq);
}

/* ===================== Galeria: temas prontos, baixados do GitHub de cada autor ===================== */
const CACHE = path.join(DADOS, "galeria-cache");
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

/* ===================== Teste no WSL (grub2-theme-preview) ===================== */
function rodar(cmd, args, ms = 20000) {
  return new Promise((ok) => {
    let saida = "";
    let p;
    try { p = spawn(cmd, args, { windowsHide: true }); } catch (e) { return ok({ codigo: -1, saida: e.message }); }
    const t = setTimeout(() => p.kill(), ms);
    p.stdout.on("data", (d) => (saida += d)); p.stderr.on("data", (d) => (saida += d));
    p.on("error", (e) => { clearTimeout(t); ok({ codigo: -1, saida: e.message }); });
    p.on("close", (codigo) => { clearTimeout(t); ok({ codigo, saida: saida.replace(/\0/g, "") }); });
  });
}
async function estadoWsl() {
  const lista = await rodar("wsl.exe", ["-l", "-q"]);
  if (lista.codigo !== 0 || !lista.saida.trim()) return { wsl: false, ferramentas: false };
  const f = await rodar("wsl.exe", ["--", "bash", "-lc", "command -v grub2-theme-preview >/dev/null || test -x ~/.local/bin/grub2-theme-preview"], 30000);
  return { wsl: true, ferramentas: f.codigo === 0 };
}
let teste = { rodando: false, codigo: null, saida: "" };
function testarNoWsl(pastaWin) {
  teste = { rodando: true, codigo: null, saida: "" };
  const p = spawn("wsl.exe", ["--cd", pastaWin, "--", "bash", "-lc", "bash testar.sh"], { windowsHide: true });
  const junta = (d) => { teste.saida = (teste.saida + String(d)).slice(-4000); };
  p.stdout.on("data", junta); p.stderr.on("data", junta);
  p.on("error", (e) => { teste = { rodando: false, codigo: -1, saida: e.message }; });
  p.on("close", (c) => { teste.rodando = false; teste.codigo = c; log("teste terminou com código", c); });
}
function prepararTeste() {
  const ps1 = path.join(DADOS, "preparar-teste.ps1");
  fs.writeFileSync(ps1, [
    "$Host.UI.RawUI.WindowTitle = 'GRUB Studio - preparando o teste'",
    "Write-Host 'Instalando no WSL o que o teste precisa (QEMU, GRUB, grub2-theme-preview).' -ForegroundColor Cyan",
    "Write-Host 'Pode levar alguns minutos. Nao precisa de senha.' -ForegroundColor Cyan",
    "wsl -u root -- bash -c 'export DEBIAN_FRONTEND=noninteractive; apt-get update && apt-get install -y pipx grub-common grub-pc-bin grub-efi-amd64-bin qemu-system-x86 ovmf mtools xorriso fontconfig fonts-dejavu-core'",
    "wsl -- bash -lc 'pipx install grub2-theme-preview; pipx ensurepath'",
    "Write-Host ''",
    "Write-Host 'Pronto! Feche esta janela e clique em Testar no GRUB de novo.' -ForegroundColor Green",
  ].join("\r\n"), "utf8");
  spawn("cmd.exe", ["/c", "start", "", "powershell.exe", "-NoProfile", "-ExecutionPolicy", "Bypass", "-NoExit", "-File", ps1], { windowsHide: true, detached: true, stdio: "ignore" }).unref();
}

/* ===================== HTTP ===================== */
let ultimoSinal = 0;
const servidor = http.createServer(async (req, res) => {
  const json = (cod, obj) => { res.writeHead(cod, { "content-type": "application/json" }); res.end(JSON.stringify(obj)); };
  try {
    const url = new URL(req.url, "http://x");
    if (process.env.GS_DEBUG) log(req.method, req.url);
    // Páginas de outros sites não conseguem mandar este cabeçalho para cá (o navegador exige CORS, que não liberamos).
    if (req.method === "POST" && req.headers["x-grubstudio"] !== "1") return json(403, { erro: "pedido sem o cabeçalho do app" });
    if (url.pathname === "/api/ping") return json(200, { grubstudio: true, app: MODO_APP, versao: VERSAO, temas: SAIDA });
    if (url.pathname === "/api/vivo") { ultimoSinal = Date.now(); return json(200, { ok: true }); }
    if (url.pathname === "/api/wsl") return json(200, await estadoWsl());
    if (url.pathname === "/api/testar/estado") return json(200, teste);
    if (url.pathname === "/api/testar" && req.method === "POST") {
      const { pasta } = JSON.parse(await lerCorpo(req));
      if (!seguro(pasta) || pasta.includes("/")) return json(400, { erro: "pasta inválida" });
      const dir = path.join(SAIDA, pasta);
      if (!fs.existsSync(path.join(dir, "testar.sh"))) return json(404, { erro: "salve o tema antes de testar" });
      const w = await estadoWsl();
      if (!w.wsl) return json(409, { erro: "sem-wsl" });
      if (!w.ferramentas) return json(409, { erro: "sem-ferramentas" });
      testarNoWsl(dir);
      return json(200, { ok: true });
    }
    if (url.pathname === "/api/preparar-teste" && req.method === "POST") { prepararTeste(); return json(200, { ok: true }); }
    if (url.pathname === "/api/abrir-pasta" && req.method === "POST") {
      const { pasta } = JSON.parse(await lerCorpo(req));
      const dir = pasta && seguro(pasta) && !pasta.includes("/") ? path.join(SAIDA, pasta) : SAIDA;
      await mkdir(dir, { recursive: true });
      spawn("explorer.exe", [dir], { detached: true, stdio: "ignore" }).unref();
      return json(200, { ok: true });
    }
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
      return json(200, { destino, pasta, arquivos: arquivos.length });
    }
    let rel = decodeURIComponent(url.pathname);
    if (rel === "/") rel = "/index.html";
    if (!/^\/[\w.-]+$/.test(rel)) return json(404, { erro: "não encontrado" });
    let dados;
    try { dados = await arquivoInterface(rel); } catch { return json(404, { erro: "não encontrado" }); }
    res.writeHead(200, { "content-type": TIPOS[path.extname(rel)] || "application/octet-stream", "cache-control": "no-store" });
    res.end(dados);
  } catch (e) {
    if (e.code === "ENOENT") return json(404, { erro: "não encontrado" });
    log("erro", e.stack || e.message);
    json(500, { erro: e.message });
  }
});

/* ===================== Início ===================== */
const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css", ".png": "image/png", ".ico": "image/x-icon", ".json": "application/json" };
function mostrarErro(msg) {
  log("ERRO", msg);
  if (!MODO_APP) return console.error(msg);
  const texto = String(msg).replace(/'/g, "''");
  try { execFileSync("powershell.exe", ["-NoProfile", "-Command", `Add-Type -AssemblyName PresentationFramework; [System.Windows.MessageBox]::Show('${texto}', 'GRUB Studio') | Out-Null`], { windowsHide: true }); } catch { /* sem como avisar */ }
}
function encerrar() { log("encerrando"); servidor.close(); setTimeout(() => process.exit(0), 300); }
// Janela própria: Edge em modo aplicativo com perfil separado (lembra o projeto entre aberturas).
function abrirJanela(url) {
  const edge = [process.env["ProgramFiles(x86)"], process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean)
    .map((b) => path.join(b, "Microsoft", "Edge", "Application", "msedge.exe")).find((f) => fs.existsSync(f));
  if (!edge) { spawn("cmd.exe", ["/c", "start", "", url], { windowsHide: true, detached: true, stdio: "ignore" }).unref(); return null; }
  const p = spawn(edge, [`--app=${url}`, `--user-data-dir=${path.join(DADOS, "janela")}`, "--window-size=1600,960", "--no-first-run", "--no-default-browser-check", "--disable-features=Translate", "--disable-background-mode"], { stdio: "ignore" });
  p.inicio = Date.now();
  log("janela aberta", url);
  return p;
}
// Quanto tempo o app espera sem sinal da tela antes de sair (a tela manda /api/vivo a cada 10 s).
const SEM_SINAL_MS = 45000, SEM_TELA_MS = 120000;
function iniciar(porta) {
  servidor.once("error", async (e) => {
    if (e.code !== "EADDRINUSE") return mostrarErro(`Não consegui iniciar: ${e.message}`);
    // Já tem um GRUB Studio aberto? Então só mostra a janela dele.
    try {
      const r = await fetch(`http://127.0.0.1:${porta}/api/ping`).then((x) => x.json());
      if (r.grubstudio) { if (MODO_APP) abrirJanela(`http://127.0.0.1:${porta}/`); log("já estava aberto"); return setTimeout(() => process.exit(0), 1500); }
    } catch { /* a porta é de outro programa */ }
    iniciar(0);
  });
  servidor.listen(porta, "127.0.0.1", () => {
    const url = `http://127.0.0.1:${servidor.address().port}/`;
    log(`GRUB Studio ${VERSAO} em ${url} · temas em ${SAIDA}`);
    if (!MODO_APP) return;
    const comeco = Date.now();
    const janela = abrirJanela(url);
    // Se o Edge sai logo de cara, ele só passou a janela para outro processo do Edge (que continua aberto):
    // não é a janela fechando. Nesse caso quem decide o fim é o sinal de vida da tela.
    if (janela) janela.on("exit", () => {
      if (Date.now() - janela.inicio < 15000) return log("o Edge passou a janela para outro processo; seguindo pelo sinal da tela");
      if (ultimoSinal && Date.now() - ultimoSinal < SEM_SINAL_MS) { log("janela fechada"); encerrar(); }
    });
    setInterval(() => {
      const agora = Date.now();
      if (ultimoSinal && agora - ultimoSinal > SEM_SINAL_MS) { log("a tela parou de dar sinal"); encerrar(); }
      else if (!ultimoSinal && agora - comeco > SEM_TELA_MS) { log("a tela nunca abriu"); encerrar(); }
    }, 5000);
  });
}
process.on("uncaughtException", (e) => mostrarErro(e.stack || e.message));
log(`iniciando (pid ${process.pid}, ${process.execPath})`);
iniciar(Number(process.env.PORT) || 4870);
