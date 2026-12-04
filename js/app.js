import * as ai from "./ai.js";
import * as conta from "./conta.js";
import * as store from "./store.js";
import { cacar } from "./hunter.js";
import { ESTILOS, estilo as getEstilo } from "./styles.js";
import * as render from "./render.js";

const C = window.APP_CONFIG || {};
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (n) => Intl.NumberFormat("pt-BR", { notation: "compact" }).format(n);
const PALAVRAS_MIN = 155;
let P = null, MOLDES = [], CANAL = null;

function toast(msg, err) {
  const t = $("#toast"); t.textContent = msg; t.className = "toast" + (err ? " err" : ""); t.style.display = "block";
  clearTimeout(t._h); t._h = setTimeout(() => (t.style.display = "none"), err ? 9000 : 3500);
}
async function ocupado(btn, fn) {
  const txt = btn.textContent; btn.disabled = true; btn.textContent = "Aguarde…";
  try { await fn(); } catch (e) { console.error(e); toast(e.message || String(e), true); }
  finally { btn.disabled = false; btn.textContent = txt; }
}
function tela(id) { for (const t of ["telaLogin", "telaNovaSenha", "telaSemLicenca", "telaApp"]) $("#" + t).hidden = t !== id; }
function ir(id) {
  document.querySelectorAll("nav button").forEach((b) => b.classList.toggle("on", b.dataset.s === id));
  document.querySelectorAll("main section").forEach((s) => s.classList.toggle("on", s.id === id));
  if (id === "biblioteca") carregarBiblioteca();
  window.scrollTo(0, 0);
}
function baixar(blob, nome) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = nome; document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
}
const slug = (s) => (s || "video").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase().slice(0, 50) || "video";

// ================================================================ acesso
let modoLogin = "entrar";
function prepararLogin() {
  document.querySelectorAll(".tabs button").forEach((b) => (b.onclick = () => {
    modoLogin = b.dataset.m;
    document.querySelectorAll(".tabs button").forEach((x) => x.classList.toggle("on", x === b));
    $("#btnLogin").textContent = modoLogin === "entrar" ? "Entrar" : "Criar acesso";
    $("#lSenha").autocomplete = modoLogin === "entrar" ? "current-password" : "new-password";
    $("#msgLogin").textContent = modoLogin === "cadastrar" ? "Use o mesmo e-mail da compra. Você vai receber um link de confirmação." : "";
  }));
  $("#formLogin").onsubmit = (e) => {
    e.preventDefault();
    ocupado($("#btnLogin"), async () => {
      const email = $("#lEmail").value.trim().toLowerCase(), senha = $("#lSenha").value;
      if (modoLogin === "entrar") { await conta.entrar(email, senha); await iniciar(); }
      else {
        const confirmar = await conta.cadastrar(email, senha);
        if (confirmar) $("#msgLogin").textContent = "Pronto! Abra o e-mail que enviamos e clique no link para confirmar. Depois volte e entre.";
        else await iniciar();
      }
    });
  };
  $("#linkEsqueci").onclick = (e) => {
    e.preventDefault();
    const email = $("#lEmail").value.trim();
    if (!email) return toast("Digite seu e-mail primeiro.", true);
    conta.recuperar(email).then(() => toast("Enviamos um link para redefinir a senha.")).catch((er) => toast(er.message, true));
  };
  $("#btnNovaSenha").onclick = () => ocupado($("#btnNovaSenha"), async () => { await conta.novaSenha($("#nSenha").value); toast("Senha alterada."); await iniciar(); });
  for (const a of [$("#slComprar")]) a.href = C.CHECKOUT_URL || "#";
  for (const a of [$("#slSuporte"), $("#cfgSuporte")]) { a.href = C.SUPORTE_URL || "#"; a.textContent = C.SUPORTE_TEXTO || ""; }
  $("#slVerificar").onclick = () => ocupado($("#slVerificar"), iniciar);
  $("#slSair").onclick = $("#btnSair").onclick = async () => { await conta.sair(); location.reload(); };
  conta.aoMudarSessao((ev) => { if (ev === "PASSWORD_RECOVERY") tela("telaNovaSenha"); });
}

async function iniciar() {
  if (!conta.configurado()) {
    document.body.innerHTML = '<div class="gate"><div class="card"><h1>Falta configurar</h1><p class="mut">Preencha SUPABASE_URL e SUPABASE_ANON_KEY no arquivo config.js (veja o LEIA-ME).</p></div></div>';
    return;
  }
  const u = await conta.usuario();
  if (!u) return tela("telaLogin");
  const lic = await conta.licenca();
  if (lic?.status !== "ativa" || (lic.expira_em && new Date(lic.expira_em) < new Date())) {
    $("#slEmail").textContent = u.email; return tela("telaSemLicenca");
  }
  P = await conta.prompts();
  $("#whoEmail").textContent = u.email;
  tela("telaApp");
  await prepararApp();
}

// ================================================================ app
let appPronto = false;
async function prepararApp() {
  if (appPronto) return; appPronto = true;
  $("#nav").onclick = (e) => e.target.dataset.s && ir(e.target.dataset.s);
  $("#m_estilo").innerHTML = Object.entries(ESTILOS).map(([id, e]) => `<option value="${id}">${esc(e.nome)}</option>`).join("");
  $("#m_voz").innerHTML = ai.VOZES.map((v) => `<option value="${v.id}">${esc(v.nome)}</option>`).join("");
  $("#btnCriarCanal").onclick = (e) => ocupado(e.target, criarCanal);
  $("#btnCacar").onclick = (e) => ocupado(e.target, fazerCacada);
  $("#btnSalvarMolde").onclick = (e) => ocupado(e.target, salvarMolde);
  $("#btnNovoMolde").onclick = limparMolde;
  $("#btnIdeias").onclick = (e) => ocupado(e.target, gerarIdeias);
  $("#btnProduzir").onclick = (e) => ocupado(e.target, enfileirar);
  $("#btnSalvarCfg").onclick = (e) => ocupado(e.target, salvarCfg);
  $("#k_musicas").onchange = adicionarMusicas;
  carregarCfg(); listarMusicas();
  if (!render.suporte()) toast("Use o Google Chrome ou o Edge no computador para produzir vídeos.", true);
  render.carregarFonte();
  await carregarMoldes();
}

// ---------------------------------------------------------------- criar canal
async function criarCanal() {
  const idioma = $("#c_idioma").value;
  const c = await ai.json(ai.preencher(P.canal, { ideia: $("#c_ideia").value || "nenhum — sugira o nicho mais promissor", idioma, estilos: Object.keys(ESTILOS).join(", ") }));
  CANAL = { ...c, _nome: (c.nomes || [])[0] || {}, _idioma: idioma };
  $("#c_out").innerHTML = `
    <div class="card"><h3>Nicho: ${esc(c.nicho)}</h3><p>${esc(c.por_que_funciona)}</p>
      <span class="pill">Formato: ${esc(c.formato_recomendado)}</span><span class="pill">${esc(c.duracao_recomendada_min)} min</span><span class="pill">Estilo: ${esc(getEstilo(c.estilo_recomendado).nome)}</span><span class="pill">${esc(c.frequencia_postagem)}</span></div>
    <div class="card"><h3>Escolha o nome</h3><div class="names">${(c.nomes || []).map((n, i) => `<button class="name ${i ? "" : "sel"}" data-i="${i}"><b>${esc(n.nome)}</b><div class="mut">${esc(n.handle)}</div><div class="mut">${esc(n.motivo)}</div></button>`).join("")}</div></div>
    <div class="card"><h3>Descrição do canal</h3><p style="white-space:pre-wrap">${esc(c.descricao_canal)}</p>
      <p class="mut">Palavras-chave: ${esc((c.palavras_chave || []).join(", "))}</p><p class="mut">Quadros fixos: ${esc((c.pilares || []).join(" · "))}</p>
      <button class="btn sm sec" id="copDesc">Copiar descrição</button></div>
    <div class="card"><h3>Identidade visual</h3><p class="mut">Foto de perfil: ${esc(c.prompt_logo)}<br>Banner: ${esc(c.prompt_banner)}</p>
      <button class="btn sec" id="btnArte">Gerar foto de perfil e banner</button><div id="c_arte" class="row" style="margin-top:12px"></div></div>
    <div class="card"><h3>20 ideias de vídeo</h3><ul class="ideas">${(c.ideias_videos || []).map((v) => `<li><b>${esc(v.titulo)}</b><br><span class="mut">${esc(v.gancho)}</span></li>`).join("")}</ul>
      <button class="btn" id="btnCanalMolde">Criar molde deste canal e ir para Produzir</button></div>`;
  document.querySelectorAll(".name").forEach((el) => (el.onclick = () => {
    document.querySelectorAll(".name").forEach((x) => x.classList.remove("sel")); el.classList.add("sel"); CANAL._nome = CANAL.nomes[+el.dataset.i];
  }));
  $("#copDesc").onclick = () => navigator.clipboard.writeText(c.descricao_canal || "").then(() => toast("Descrição copiada."));
  $("#btnArte").onclick = (e) => ocupado(e.target, gerarArte);
  $("#btnCanalMolde").onclick = (e) => ocupado(e.target, canalParaMolde);
}
async function gerarArte() {
  const nome = slug(CANAL._nome.nome);
  const [logo, banner] = await Promise.all([
    ai.imagem(CANAL.prompt_logo + ". Simple bold icon, centered, readable at small size, no text.", "1:1"),
    ai.imagem(CANAL.prompt_banner + ". Wide YouTube channel banner, important content in the center, no text.", "16:9"),
  ]);
  const box = $("#c_arte"); box.innerHTML = "";
  for (const [blob, arq, estiloImg] of [[logo, `${nome}-foto-perfil.png`, "width:160px;border-radius:50%"], [banner, `${nome}-banner.png`, "width:100%;border-radius:8px"]]) {
    const d = document.createElement("div"); d.style.flex = blob === logo ? "0 0 auto" : "1 1 300px";
    d.innerHTML = `<img src="${URL.createObjectURL(blob)}" style="${estiloImg};display:block" alt=""><button class="btn sm sec" style="margin-top:8px">Baixar</button>`;
    d.querySelector("button").onclick = () => baixar(blob, arq);
    box.append(d);
  }
}
async function canalParaMolde() {
  const c = CANAL;
  const m = await conta.salvarMolde({
    ...MOLDE_PADRAO, nome_canal: c._nome.nome, nicho: c.nicho, idioma: c._idioma, publico: c.publico, tom: c.tom,
    formato: c.formato_recomendado === "longo" ? "longo" : "short", duracao_min: +c.duracao_recomendada_min || 1,
    estilo: ESTILOS[c.estilo_recomendado] ? c.estilo_recomendado : "dinamico", estilo_thumb: c.estilo_thumb || "",
  });
  await carregarMoldes();
  $("#p_molde").value = m.id;
  $("#p_temas").value = (c.ideias_videos || []).slice(0, 3).map((v) => v.titulo).join("\n");
  ir("produzir"); toast("Molde criado! Confira os temas e clique em Produzir.");
}

// ---------------------------------------------------------------- caçar
async function fazerCacada() {
  const r = await cacar({ nicho: $("#h_nicho").value, formato: $("#h_formato").value, dias: +$("#h_dias").value, idioma: $("#h_idioma").value, regiao: $("#h_regiao").value });
  if (!r.length) { $("#h_out").innerHTML = '<p class="mut">Nada encontrado. Tente outro termo ou mais dias.</p>'; return; }
  $("#h_out").innerHTML = r.map((v, i) => `<div class="card vid"><a href="${esc(v.url)}" target="_blank" rel="noopener"><img src="${esc(v.thumb)}" alt="" loading="lazy"></a>
    <h4>${esc(v.titulo)}</h4><div class="mut">${esc(v.canal)} · ${fmt(v.inscritos)} inscritos</div>
    <span class="pill ${v.mult >= 5 ? "hot" : ""}">${v.mult}x a média</span><span class="pill">${fmt(v.views)} views</span><span class="pill">${fmt(v.porDia)}/dia</span><span class="pill">${Math.round(v.duracao / 6) / 10} min</span>
    <div style="margin-top:8px"><button class="btn sm" data-i="${i}">Fazer versão original</button></div></div>`).join("");
  $("#h_out").querySelectorAll("button[data-i]").forEach((b) => (b.onclick = () => {
    const t = r[+b.dataset.i].titulo;
    $("#p_ref").value = t; $("#p_ref_box").hidden = false; $("#p_temas").value = t; ir("produzir");
    toast("Referência carregada. O roteiro será original, só inspirado no tema.");
  }));
}

// ---------------------------------------------------------------- moldes
const MOLDE_PADRAO = { nome_canal: "Meu Canal", nicho: "", idioma: "português do Brasil", tom: "curioso, envolvente e direto", publico: "adultos curiosos",
  formato: "short", duracao_min: 1, estilo: "dinamico", voz: "Charon", ritmo: "natural", estilo_thumb: "objeto chocante em close, alto contraste",
  cta: "Inscreva-se para mais.", produto: "", instrucoes_extras: "", legendas: true, musica: true };
const CAMPOS = ["nome_canal", "nicho", "idioma", "publico", "tom", "formato", "duracao_min", "estilo", "voz", "ritmo", "estilo_thumb", "cta", "produto", "instrucoes_extras"];

async function carregarMoldes() {
  MOLDES = await conta.listarMoldes();
  $("#p_molde").innerHTML = MOLDES.map((m) => `<option value="${esc(m.id)}">${esc(m.nome_canal)} (${esc(m.formato)})</option>`).join("") || '<option value="">Crie um molde primeiro</option>';
  $("#m_list").innerHTML = MOLDES.map((m) => `<div class="card"><b>${esc(m.nome_canal)}</b><div class="mut">${esc(m.nicho)}</div>
    <span class="pill">${esc(m.formato)}</span><span class="pill">${esc(m.duracao_min)} min</span><span class="pill">${esc(getEstilo(m.estilo).nome)}</span>
    <div style="margin-top:10px;display:flex;gap:6px"><button class="btn sm sec" data-ed="${esc(m.id)}">Editar</button><button class="btn sm sec" data-del="${esc(m.id)}">Apagar</button></div></div>`).join("");
  $("#m_list").querySelectorAll("[data-ed]").forEach((b) => (b.onclick = () => editarMolde(b.dataset.ed)));
  $("#m_list").querySelectorAll("[data-del]").forEach((b) => (b.onclick = () => {
    if (b.dataset.confirm) return ocupado(b, async () => { await conta.apagarMolde(b.dataset.del); await carregarMoldes(); });
    b.dataset.confirm = 1; b.textContent = "Confirmar?"; setTimeout(() => { delete b.dataset.confirm; b.textContent = "Apagar"; }, 3000);
  }));
}
function editarMolde(id) {
  const m = { ...MOLDE_PADRAO, ...MOLDES.find((x) => x.id === id) };
  $("#m_id").value = m.id; CAMPOS.forEach((k) => ($("#m_" + k).value = m[k] ?? ""));
  $("#m_legendas").checked = m.legendas !== false; $("#m_musica").checked = m.musica !== false;
  window.scrollTo(0, 0);
}
function limparMolde() { $("#m_id").value = ""; CAMPOS.forEach((k) => ($("#m_" + k).value = MOLDE_PADRAO[k])); }
async function salvarMolde() {
  const m = { ...MOLDE_PADRAO };
  if ($("#m_id").value) m.id = $("#m_id").value;
  CAMPOS.forEach((k) => (m[k] = $("#m_" + k).value));
  m.duracao_min = Math.min(20, Math.max(0.5, parseFloat(m.duracao_min) || 1));
  m.legendas = $("#m_legendas").checked; m.musica = $("#m_musica").checked;
  const s = await conta.salvarMolde(m);
  $("#m_id").value = s.id; await carregarMoldes(); toast("Molde salvo.");
}

// ---------------------------------------------------------------- ideias
async function gerarIdeias() {
  const m = MOLDES.find((x) => x.id === $("#p_molde").value);
  if (!m) throw new Error("Crie um molde primeiro.");
  const ideias = await ai.json(ai.preencher(P.ideias, { ...m, quantidade: 12, referencias: "" }));
  $("#p_ideias").innerHTML = `<br><label>Clique para adicionar</label><ul class="ideas">${ideias.map((i, k) => `<li><button data-k="${k}"><b>${esc(i.titulo)}</b> <span class="mut">— ${esc(i.angulo || i.gancho)}</span></button></li>`).join("")}</ul>`;
  $("#p_ideias").querySelectorAll("button").forEach((b) => (b.onclick = () => {
    const ta = $("#p_temas"); ta.value = (ta.value.trim() ? ta.value.trim() + "\n" : "") + ideias[+b.dataset.k].titulo;
  }));
}

// ---------------------------------------------------------------- fila de produção
const FILA = [];
let rodando = false, wakeLock = null;
async function enfileirar() {
  const m = MOLDES.find((x) => x.id === $("#p_molde").value);
  if (!m) throw new Error("Crie um molde primeiro.");
  if (!render.suporte()) throw new Error("Este navegador não renderiza vídeo. Use Chrome ou Edge no computador.");
  if (!ai.getConfig().gemini) throw new Error("Cole sua chave do Gemini em Configurações.");
  const temas = $("#p_temas").value.split("\n").map((t) => t.trim()).filter(Boolean);
  if (!temas.length) throw new Error("Escreva ao menos um tema.");
  for (const tema of temas) FILA.push({ id: crypto.randomUUID(), molde: { ...MOLDE_PADRAO, ...m }, tema, referencia: $("#p_ref").value, imgs: $("#p_imgs").checked, status: "na fila", progresso: 0, log: [] });
  $("#p_ref").value = ""; $("#p_ref_box").hidden = true;
  toast(`${temas.length} vídeo(s) na fila.`); desenharFila(); rodarFila();
}
function log(job, msg, prog) {
  job.log.push(`[${new Date().toLocaleTimeString("pt-BR")}] ${msg}`);
  if (prog != null) job.progresso = prog;
  desenharFila();
}
function desenharFila() {
  if (!FILA.length) return;
  $("#p_jobs").innerHTML = [...FILA].reverse().map((j) => `<div class="job ${j.status}"><b>${esc(j.tema)}</b> <span class="pill">${esc(j.status)}</span>
    <div class="bar"><i style="width:${Math.round(j.progresso)}%"></i></div><pre>${esc(j.log.slice(-5).join("\n"))}</pre></div>`).join("");
}
async function rodarFila() {
  if (rodando) return; rodando = true;
  try { wakeLock = await navigator.wakeLock?.request("screen"); } catch {}
  window.onbeforeunload = () => "Há vídeos sendo produzidos. Sair agora cancela a fila.";
  while (FILA.some((j) => j.status === "na fila")) {
    const job = FILA.find((j) => j.status === "na fila");
    job.status = "produzindo"; desenharFila();
    try { await produzir(job); job.status = "pronto"; log(job, "Pronto! Está na Biblioteca.", 100); }
    catch (e) { console.error(e); job.status = "erro"; log(job, "ERRO: " + (e.message || e)); }
  }
  rodando = false; window.onbeforeunload = null;
  try { await wakeLock?.release(); } catch {}
}

async function limitar(itens, n, fn) {
  const out = new Array(itens.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, itens.length) }, async () => { while (i < itens.length) { const k = i++; out[k] = await fn(itens[k], k); } }));
  return out;
}

async function produzir(job) {
  const m = job.molde, est = getEstilo(m.estilo), [W, H] = render.dims(m.formato);
  const minutos = +m.duracao_min || 1, palavras = Math.round(minutos * PALAVRAS_MIN);
  const nCenas = Math.max(4, Math.round((minutos * 60) / (m.formato === "short" ? 6 : 11)));

  log(job, "Escrevendo roteiro…", 3);
  const rot = await ai.json(ai.preencher(P.roteiro, {
    ...m, tema: job.tema, minutos, palavras, cenas: nCenas, palavras_cena: Math.max(10, Math.round(palavras / nCenas)),
    formato_desc: m.formato === "short" ? "Short vertical" : "vídeo longo horizontal", instrucoes: m.instrucoes_extras || "—",
    referencia: job.referencia ? ai.preencher(P.referencia, { titulo: job.referencia }) : "",
  }), 0.95);
  const cenas = (rot.cenas || []).filter((c) => c.narracao?.trim());
  if (!cenas.length) throw new Error("O roteiro voltou vazio. Tente de novo.");
  const textoRoteiro = cenas.map((c) => c.narracao.trim()).join("\n\n");

  log(job, "Criando título, descrição, tags e thumbnail…", 8);
  const meta = await ai.json(ai.preencher(P.metadados, { ...m, tema: job.tema, roteiro: textoRoteiro.slice(0, 6000), produto: m.produto || "nenhum" }), 0.8);

  let feitos = 0;
  await limitar(cenas, 2, async (c, i) => {
    c.audio = await ai.voz(ai.preencher(P.voz_estilo, { ...m, texto: c.narracao }), m.voz);
    log(job, `Narração ${++feitos}/${cenas.length}`, 10 + (25 * feitos) / cenas.length);
  });

  feitos = 0;
  const pngs = [];
  await limitar(cenas, 2, async (c, i) => {
    let blob = null;
    if (job.imgs) {
      try { blob = await ai.imagem(`${c.prompt_imagem}. Style: ${est.prompt}. No text, no letters, no watermark.`, render.aspecto(m.formato)); }
      catch (e) { log(job, `Imagem ${i + 1} falhou (${String(e.message).slice(0, 80)}); usando alternativa.`); }
    }
    c.imagem = blob ? await createImageBitmap(blob) : null;
    if (blob) pngs[i] = blob;
    log(job, `Imagem ${++feitos}/${cenas.length}`, 35 + (30 * feitos) / cenas.length);
  });
  for (let i = 0; i < cenas.length; i++) {
    if (!cenas[i].imagem) cenas[i].imagem = i > 0 ? cenas[i - 1].imagem : await render.placeholder(W, H, i);
  }

  let musica = null;
  if (m.musica) {
    const lista = await store.listar("musicas").catch(() => []);
    if (lista.length) {
      const esc1 = lista[Math.floor(Math.random() * lista.length)];
      try { musica = await new AudioContext().decodeAudioData(await esc1.blob.arrayBuffer()); } catch {}
    }
  }

  const res = await render.renderizar({
    cenas, formato: m.formato, estilo: est, legendas: m.legendas !== false, musica, volume: +ai.getConfig().volume || 0.12,
    aoProgresso: (p, msg) => { job.progresso = 65 + 30 * p; if (Math.round(p * 100) % 10 === 0) log(job, msg); else desenharFila(); },
  });

  log(job, "Criando thumbnail…", 96);
  let thumbImg = cenas[0].imagem;
  if (job.imgs) {
    try { thumbImg = await createImageBitmap(await ai.imagem(`${meta.prompt_thumb || job.tema}. Style: ${est.prompt}. YouTube thumbnail, one strong focal point, high contrast. No text.`, "16:9")); } catch {}
  }
  const thumb = await render.thumbnail(thumbImg, meta.texto_thumb);

  const publicar = [
    `TÍTULO SUGERIDO:\n${meta.titulo_escolhido || ""}\n`,
    `OUTRAS OPÇÕES DE TÍTULO:\n${(meta.titulos || []).map((t) => "- " + t).join("\n")}\n`,
    `DESCRIÇÃO:\n${meta.descricao || ""}\n`,
    `TAGS (cole no campo de tags):\n${(meta.tags || []).join(", ")}\n`,
    `COMENTÁRIO PARA FIXAR:\n${meta.comentario_fixado || ""}\n`,
    "LEMBRETE: ao subir, marque 'Conteúdo alterado ou sintético' = Sim quando houver voz ou imagens realistas feitas com IA.",
  ].join("\n");

  const zip = new JSZip();
  zip.file("video.mp4", res.blob);
  zip.file("thumbnail.jpg", thumb);
  zip.file("publicar.txt", publicar);
  zip.file("legendas.srt", res.srt);
  zip.file("roteiro.txt", textoRoteiro);
  pngs.forEach((b, i) => b && zip.file(`imagens/cena_${String(i + 1).padStart(3, "0")}.png`, b));
  const pacote = await zip.generateAsync({ type: "blob", compression: "STORE" });

  await store.salvar("videos", {
    id: job.id, criado: Date.now(), canal: m.nome_canal, formato: m.formato, tema: job.tema,
    titulo: meta.titulo_escolhido || job.tema, duracao: res.duracao, nomeBase: slug(m.nome_canal) + "_" + slug(meta.titulo_escolhido || job.tema),
    video: res.blob, thumb, pacote, publicar,
  });
}

// ---------------------------------------------------------------- biblioteca
async function carregarBiblioteca() {
  const vids = (await store.listar("videos").catch(() => [])).sort((a, b) => b.criado - a.criado);
  const box = $("#b_out");
  if (!vids.length) { box.innerHTML = '<p class="mut">Nenhum vídeo pronto ainda.</p>'; return; }
  box.innerHTML = "";
  for (const v of vids) {
    const d = document.createElement("div"); d.className = "card vid";
    const vurl = URL.createObjectURL(v.video), turl = URL.createObjectURL(v.thumb);
    d.innerHTML = `<video src="${vurl}" poster="${turl}" controls preload="none" style="width:100%;border-radius:8px;background:#000;${v.formato === "short" ? "aspect-ratio:9/16;max-height:420px" : "aspect-ratio:16/9"}"></video>
      <h4>${esc(v.titulo)}</h4><div class="mut">${esc(v.canal)} · ${Math.round(v.duracao)}s · ${new Date(v.criado).toLocaleDateString("pt-BR")}</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">
        <button class="btn sm" data-a="pacote">Baixar tudo (.zip)</button>
        <button class="btn sm sec" data-a="video">Vídeo</button>
        <button class="btn sm sec" data-a="thumb">Thumb</button>
        <button class="btn sm sec" data-a="texto">Copiar título/descrição/tags</button>
        <button class="btn sm sec" data-a="apagar">Apagar</button>
      </div>`;
    d.querySelector('[data-a="pacote"]').onclick = () => baixar(v.pacote, v.nomeBase + ".zip");
    d.querySelector('[data-a="video"]').onclick = () => baixar(v.video, v.nomeBase + ".mp4");
    d.querySelector('[data-a="thumb"]').onclick = () => baixar(v.thumb, v.nomeBase + ".jpg");
    d.querySelector('[data-a="texto"]').onclick = () => navigator.clipboard.writeText(v.publicar).then(() => toast("Copiado."));
    const del = d.querySelector('[data-a="apagar"]');
    del.onclick = async () => {
      if (!del.dataset.c) { del.dataset.c = 1; del.textContent = "Confirmar?"; return; }
      await store.apagar("videos", v.id); carregarBiblioteca();
    };
    box.append(d);
  }
}

// ---------------------------------------------------------------- configurações
function carregarCfg() {
  const c = ai.getConfig();
  $("#k_texto").value = c.texto; $("#k_imagem").value = c.imagem; $("#k_voz").value = c.voz; $("#k_vol").value = c.volume;
  $("#k_gemini").placeholder = c.gemini ? "definida (…" + c.gemini.slice(-4) + ")" : "cole aqui";
  $("#k_yt").placeholder = c.youtube ? "definida (…" + c.youtube.slice(-4) + ")" : "cole aqui";
  const falta = [];
  if (!c.gemini) falta.push("chave do Gemini");
  if (!c.youtube) falta.push("chave do YouTube (só para Caçar)");
  $("#cfgwarn").hidden = !falta.length;
  $("#cfgwarn").innerHTML = "Falta configurar: " + falta.join(", ") + '. <a href="#" id="irCfg">Abrir configurações</a>';
  const l = $("#irCfg"); if (l) l.onclick = (e) => { e.preventDefault(); ir("config"); };
}
async function salvarCfg() {
  ai.setConfig({ gemini: $("#k_gemini").value.trim(), youtube: $("#k_yt").value.trim(), texto: $("#k_texto").value.trim(),
    imagem: $("#k_imagem").value.trim(), voz: $("#k_voz").value.trim(), volume: parseFloat($("#k_vol").value) });
  $("#k_gemini").value = ""; $("#k_yt").value = ""; carregarCfg(); toast("Configurações salvas neste navegador.");
}
async function adicionarMusicas(e) {
  for (const f of e.target.files) await store.salvar("musicas", { id: crypto.randomUUID(), nome: f.name, blob: f });
  e.target.value = ""; listarMusicas();
}
async function listarMusicas() {
  const l = await store.listar("musicas").catch(() => []);
  const box = $("#k_lista");
  box.innerHTML = l.length ? "" : "Nenhuma música adicionada.";
  for (const m of l) {
    const r = document.createElement("div"); r.style.cssText = "display:flex;gap:8px;align-items:center;margin:4px 0";
    r.innerHTML = `<span style="flex:1">${esc(m.nome)}</span><button class="btn sm sec">Remover</button>`;
    r.querySelector("button").onclick = async () => { await store.apagar("musicas", m.id); listarMusicas(); };
    box.append(r);
  }
}

// ================================================================ início
prepararLogin();
iniciar().catch((e) => { console.error(e); tela("telaLogin"); toast(e.message, true); });
