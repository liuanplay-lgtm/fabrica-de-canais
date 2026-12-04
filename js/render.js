// Edição de vídeo 100% no navegador: canvas + WebCodecs + mp4-muxer.
const FPS = 30;
const PAUSA = 0.25;      // respiro entre cenas (s)
const FADE = 0.25;       // transição entre cenas (s)
const SR = 48000;

export const dims = (formato) => (formato === "short" ? [1080, 1920] : [1920, 1080]);
export const aspecto = (formato) => (formato === "short" ? "9:16" : "16:9");

let fonteOk = null;
export function carregarFonte() {
  if (!fonteOk) {
    const f = new FontFace("Anton", "url(assets/Anton-Regular.ttf)");
    // se o arquivo local faltar, usa a Anton do Google Fonts (carregada no app.html)
    fonteOk = f.load().then((ff) => document.fonts.add(ff)).catch(() => document.fonts.load("40px Anton")).catch(() => null);
  }
  return fonteOk;
}

export function suporte() {
  return typeof VideoEncoder !== "undefined" && typeof AudioEncoder !== "undefined" && typeof Mp4Muxer !== "undefined";
}

// ------------------------------------------------------------- imagens
export async function placeholder(w, h, seed = 0) {
  const c = new OffscreenCanvas(w, h), x = c.getContext("2d");
  const rnd = (n) => { const s = Math.sin(seed * 99 + n) * 1e4; return s - Math.floor(s); };
  const g = x.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, `hsl(${rnd(1) * 360},45%,18%)`);
  g.addColorStop(1, `hsl(${rnd(2) * 360},45%,45%)`);
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  return createImageBitmap(c);
}

function camadaVinheta(w, h, forca) {
  const c = new OffscreenCanvas(w, h), x = c.getContext("2d");
  const g = x.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.hypot(w, h) / 2);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(1, `rgba(0,0,0,${forca})`);
  x.fillStyle = g; x.fillRect(0, 0, w, h);
  return c;
}
function camadaGrao() {
  const c = new OffscreenCanvas(256, 256), x = c.getContext("2d");
  const d = x.createImageData(256, 256);
  for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
  x.putImageData(d, 0, 0);
  return c;
}

// ------------------------------------------------------------- movimento
function movimento(tipo, i) {
  if (tipo === "misto") return ["zoom_in", "pan_dir", "zoom_out", "pan_esq"][i % 4];
  if (tipo === "pan") return ["pan_dir", "pan_esq"][i % 2];
  return tipo;
}
function desenharImagem(ctx, img, W, H, tipo, p, f) {
  let z = 1, dx = 0, dy = 0;
  if (tipo === "zoom_in") z = 1 + 0.18 * p;
  else if (tipo === "zoom_out") z = 1.18 - 0.18 * p;
  else if (tipo === "lento") z = 1 + 0.06 * p;
  else if (tipo === "pan_dir" || tipo === "pan_esq") z = 1.15;
  else if (tipo === "tremido") { z = 1.08 + 0.02 * Math.sin(f / 7); dx = Math.sin(f * 1.7) * 5; dy = Math.cos(f * 1.3) * 5; }
  const s = Math.max(W / img.width, H / img.height) * z;
  const dw = img.width * s, dh = img.height * s;
  let x = (W - dw) / 2 + dx, y = (H - dh) / 2 + dy;
  const folga = (dw - W) / 2;
  if (tipo === "pan_dir") x = -folga * 2 * p;
  if (tipo === "pan_esq") x = -folga * 2 * (1 - p);
  ctx.drawImage(img, x, y, dw, dh);
}

// ------------------------------------------------------------- legendas
export function montarLegendas(cenas, formato) {
  const short = formato === "short";
  const max = short ? 3 : 7;
  const cues = [];
  for (const c of cenas) {
    const palavras = c.narracao.trim().split(/\s+/);
    const pedacos = [];
    for (let i = 0; i < palavras.length; i += max) pedacos.push(palavras.slice(i, i + max).join(" "));
    const total = pedacos.reduce((a, b) => a + b.length, 0) || 1;
    let t = c.inicio;
    for (const p of pedacos) {
      const d = (c.fimFala - c.inicio) * (p.length / total);
      cues.push({ ini: t, fim: t + d, texto: p });
      t += d;
    }
  }
  return cues;
}
export function srt(cues) {
  const ts = (t) => {
    const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = Math.floor(t % 60), ms = Math.floor((t % 1) * 1000);
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")},${String(ms).padStart(3, "0")}`;
  };
  return cues.map((c, i) => `${i + 1}\n${ts(c.ini)} --> ${ts(c.fim)}\n${c.texto}\n`).join("\n");
}

function desenharLegenda(ctx, cue, t, W, H, formato, leg) {
  const short = formato === "short";
  const tam = Math.round((short ? 92 : 66) * (leg.tamanho || 1));
  let texto = short ? cue.texto.toUpperCase() : cue.texto;
  const palavras = texto.split(" ");
  const limpo = (w) => w.replace(/[^\p{L}\p{N}]/gu, "");
  const destaque = palavras.reduce((bi, w, i, a) => (limpo(w).length > limpo(a[bi]).length ? i : bi), 0);
  const pop = Math.min(1, (t - cue.ini) / 0.09);
  const escala = 0.8 + 0.2 * pop;
  ctx.save();
  ctx.font = `${tam}px Anton, Impact, sans-serif`;
  ctx.textBaseline = "middle";
  const esp = ctx.measureText(" ").width;
  // quebra em linhas
  const maxW = W * 0.86;
  const linhas = [[]];
  let larg = 0;
  palavras.forEach((w, i) => {
    const lw = ctx.measureText(w).width;
    if (larg + lw > maxW && linhas.at(-1).length) { linhas.push([]); larg = 0; }
    linhas.at(-1).push({ w, i, lw }); larg += lw + esp;
  });
  const alt = tam * 1.15;
  const cy = leg.posicao === "centro" && short ? H * 0.5 : H - H * (short ? 0.16 : 0.09) - (linhas.length - 1) * alt;
  ctx.translate(W / 2, cy);
  ctx.scale(escala, escala);
  linhas.forEach((ln, li) => {
    const total = ln.reduce((a, p) => a + p.lw, 0) + esp * (ln.length - 1);
    let x = -total / 2;
    const y = li * alt;
    if (leg.caixa) {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(x - tam * 0.25, y - alt / 2, total + tam * 0.5, alt);
    }
    for (const p of ln) {
      if (!leg.caixa) {
        ctx.lineJoin = "round"; ctx.lineWidth = tam * 0.16; ctx.strokeStyle = "#000";
        ctx.strokeText(p.w, x, y);
      }
      ctx.fillStyle = p.i === destaque ? leg.destaque : leg.cor;
      ctx.fillText(p.w, x, y);
      x += p.lw + esp;
    }
  });
  ctx.restore();
}

// ------------------------------------------------------------- áudio
async function mixarAudio(cenas, total, musica, volume) {
  const ctx = new OfflineAudioContext(2, Math.ceil(total * SR), SR);
  for (const c of cenas) {
    const buf = ctx.createBuffer(1, c.audio.samples.length, c.audio.sampleRate);
    buf.copyToChannel(c.audio.samples, 0);
    const src = ctx.createBufferSource();
    src.buffer = buf; src.connect(ctx.destination); src.start(c.inicio);
  }
  if (musica) {
    const src = ctx.createBufferSource();
    src.buffer = musica; src.loop = true;
    const g = ctx.createGain();
    g.gain.setValueAtTime(volume, 0);
    g.gain.setValueAtTime(volume, Math.max(0, total - 1.5));
    g.gain.linearRampToValueAtTime(0, total);
    src.connect(g).connect(ctx.destination); src.start(0);
  }
  return ctx.startRendering();
}

async function escolherCodecVideo(W, H) {
  const opcoes = [
    { muxer: "avc", codec: "avc1.640028" }, { muxer: "avc", codec: "avc1.4d0028" }, { muxer: "avc", codec: "avc1.42003e" },
    { muxer: "vp9", codec: "vp09.00.40.08" },
  ];
  for (const o of opcoes) {
    for (const hw of ["prefer-hardware", "no-preference"]) {
      const cfg = { codec: o.codec, width: W, height: H, bitrate: W > H ? 8e6 : 9e6, framerate: FPS, hardwareAcceleration: hw,
        ...(o.muxer === "avc" ? { avc: { format: "avc" } } : {}) };
      try { if ((await VideoEncoder.isConfigSupported(cfg)).supported) return { ...o, cfg }; } catch {}
    }
  }
  throw new Error("Seu navegador não consegue codificar vídeo. Use o Google Chrome ou o Edge atualizados.");
}
async function escolherCodecAudio() {
  for (const o of [{ muxer: "aac", codec: "mp4a.40.2" }, { muxer: "opus", codec: "opus" }]) {
    const cfg = { codec: o.codec, sampleRate: SR, numberOfChannels: 2, bitrate: 192000 };
    try { if ((await AudioEncoder.isConfigSupported(cfg)).supported) return { ...o, cfg }; } catch {}
  }
  throw new Error("Seu navegador não consegue codificar áudio. Use o Google Chrome ou o Edge atualizados.");
}

// ------------------------------------------------------------- render principal
/**
 * cenas: [{ narracao, imagem: ImageBitmap, audio: {samples, sampleRate} }]
 * Retorna { blob, duracao, srt }
 */
export async function renderizar({ cenas, formato, estilo, legendas = true, musica = null, volume = 0.12, aoProgresso = () => {} }) {
  await carregarFonte();
  const [W, H] = dims(formato);
  // tempos
  let t = 0;
  for (const c of cenas) {
    const dur = c.audio.samples.length / c.audio.sampleRate;
    c.inicio = t; c.fimFala = t + dur; c.duracao = dur + PAUSA; t += c.duracao;
  }
  const total = t;
  const cues = legendas ? montarLegendas(cenas, formato) : [];
  const vcod = await escolherCodecVideo(W, H);
  const acod = await escolherCodecAudio();

  const muxer = new Mp4Muxer.Muxer({
    target: new Mp4Muxer.ArrayBufferTarget(),
    video: { codec: vcod.muxer, width: W, height: H, frameRate: FPS },
    audio: { codec: acod.muxer, numberOfChannels: 2, sampleRate: SR },
    fastStart: "in-memory",
    firstTimestampBehavior: "offset",
  });

  // ---- áudio
  aoProgresso(0, "Mixando áudio…");
  const mix = await mixarAudio(cenas, total, musica, volume);
  let erro = null;
  const aenc = new AudioEncoder({ output: (ch, meta) => muxer.addAudioChunk(ch, meta), error: (e) => (erro = e) });
  aenc.configure(acod.cfg);
  const L = mix.getChannelData(0), R = mix.getChannelData(1);
  const BLOCO = 1024;
  for (let i = 0; i < mix.length; i += BLOCO) {
    const n = Math.min(BLOCO, mix.length - i);
    const data = new Float32Array(n * 2);
    data.set(L.subarray(i, i + n), 0); data.set(R.subarray(i, i + n), n);
    const ad = new AudioData({ format: "f32-planar", sampleRate: SR, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((i / SR) * 1e6), data });
    aenc.encode(ad); ad.close();
    if (aenc.encodeQueueSize > 50) await new Promise((r) => setTimeout(r, 0));
  }
  await aenc.flush(); aenc.close();
  if (erro) throw erro;

  // ---- vídeo
  const venc = new VideoEncoder({ output: (ch, meta) => muxer.addVideoChunk(ch, meta), error: (e) => (erro = e) });
  venc.configure(vcod.cfg);
  const canvas = new OffscreenCanvas(W, H);
  const ctx = canvas.getContext("2d", { alpha: false });
  ctx.imageSmoothingQuality = "high";
  const vinheta = estilo.vinheta ? camadaVinheta(W, H, estilo.vinheta) : null;
  const grao = estilo.grao ? ctx.createPattern(camadaGrao(), "repeat") : null;
  const nFrames = Math.ceil(total * FPS);
  let cena = 0, cue = 0;
  for (let f = 0; f < nFrames; f++) {
    if (erro) throw erro;
    const tt = f / FPS;
    while (cena < cenas.length - 1 && tt >= cenas[cena + 1].inicio) cena++;
    const c = cenas[cena];
    const p = Math.min(1, (tt - c.inicio) / c.duracao);
    ctx.filter = estilo.filtro || "none";
    ctx.imageSmoothingEnabled = !estilo.pixelado;
    ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H);
    // transição: a cena anterior some suavemente
    const dentro = tt - c.inicio;
    if (cena > 0 && dentro < FADE) {
      const ant = cenas[cena - 1];
      desenharImagem(ctx, ant.imagem, W, H, movimento(estilo.movimento, cena - 1), 1, f);
      ctx.globalAlpha = dentro / FADE;
    }
    desenharImagem(ctx, c.imagem, W, H, movimento(estilo.movimento, cena), p, f);
    ctx.globalAlpha = 1;
    ctx.filter = "none";
    if (grao) {
      ctx.save(); ctx.globalAlpha = estilo.grao; ctx.globalCompositeOperation = "overlay";
      ctx.translate(Math.random() * 256, Math.random() * 256); ctx.fillStyle = grao; ctx.fillRect(-256, -256, W + 256, H + 256);
      ctx.restore();
    }
    if (vinheta) ctx.drawImage(vinheta, 0, 0);
    if (cues.length) {
      while (cue < cues.length - 1 && tt >= cues[cue].fim) cue++;
      const cc = cues[cue];
      if (tt >= cc.ini && tt < cc.fim) desenharLegenda(ctx, cc, tt, W, H, formato, estilo.legenda);
    }
    if (window.__debugFrames?.includes(f)) (window.__frames ||= []).push(await canvas.convertToBlob({ type: "image/jpeg" }));
    const frame = new VideoFrame(canvas, { timestamp: Math.round(tt * 1e6), duration: Math.round(1e6 / FPS) });
    venc.encode(frame, { keyFrame: f % (FPS * 2) === 0 });
    frame.close();
    while (venc.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 1));
    if (f % 15 === 0) aoProgresso(f / nFrames, `Renderizando ${Math.round((f / nFrames) * 100)}%`);
  }
  await venc.flush(); venc.close();
  if (erro) throw erro;
  muxer.finalize();
  aoProgresso(1, "Pronto");
  return { blob: new Blob([muxer.target.buffer], { type: "video/mp4" }), duracao: total, srt: srt(cues), codec: vcod.codec + " + " + acod.codec };
}

// ------------------------------------------------------------- thumbnail
export async function thumbnail(img, texto, destaque = "#ffd600") {
  await carregarFonte();
  const W = 1280, H = 720;
  const c = new OffscreenCanvas(W, H), x = c.getContext("2d");
  x.fillStyle = "#141414"; x.fillRect(0, 0, W, H);
  if (img) {
    const s = Math.max(W / img.width, H / img.height);
    x.drawImage(img, (W - img.width * s) / 2, (H - img.height * s) / 2, img.width * s, img.height * s);
  }
  const g = x.createLinearGradient(0, 0, W * 0.8, 0);
  g.addColorStop(0, "rgba(0,0,0,.7)"); g.addColorStop(1, "rgba(0,0,0,0)");
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  texto = (texto || "").toUpperCase().trim();
  if (texto) {
    const palavras = texto.split(/\s+/), linhas = [];
    let atual = "";
    for (const w of palavras) { if ((atual + " " + w).trim().length > 12 && atual) { linhas.push(atual); atual = w; } else atual = (atual + " " + w).trim(); }
    if (atual) linhas.push(atual);
    const ls = linhas.slice(0, 3), tam = ls.length <= 2 ? 150 : 120;
    x.font = `${tam}px Anton, Impact, sans-serif`; x.textBaseline = "top"; x.lineJoin = "round";
    let y = H - 60 - ls.length * tam * 1.05;
    ls.forEach((l, i) => {
      x.lineWidth = 20; x.strokeStyle = "#000"; x.strokeText(l, 60, y);
      x.fillStyle = i === ls.length - 1 ? destaque : "#fff"; x.fillText(l, 60, y);
      y += tam * 1.05;
    });
  }
  return c.convertToBlob({ type: "image/jpeg", quality: 0.92 });
}
