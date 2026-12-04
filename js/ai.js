// Gemini direto do navegador, com a chave do próprio cliente (fica só no navegador dele).
const BASE = "https://generativelanguage.googleapis.com/v1beta/models/";

export const MODELOS_PADRAO = {
  texto: "gemini-flash-latest",
  imagem: "gemini-3.1-flash-image",
  voz: "gemini-3.1-flash-tts-preview",
};

export const VOZES = [
  { id: "Charon", nome: "Charon — masculina, informativa" },
  { id: "Orus", nome: "Orus — masculina, firme" },
  { id: "Fenrir", nome: "Fenrir — masculina, empolgada" },
  { id: "Algenib", nome: "Algenib — masculina, grave e rouca" },
  { id: "Sadaltager", nome: "Sadaltager — masculina, culta" },
  { id: "Puck", nome: "Puck — masculina, animada" },
  { id: "Kore", nome: "Kore — feminina, firme" },
  { id: "Aoede", nome: "Aoede — feminina, leve" },
  { id: "Leda", nome: "Leda — feminina, jovem" },
  { id: "Zephyr", nome: "Zephyr — feminina, brilhante" },
  { id: "Sulafat", nome: "Sulafat — feminina, calorosa" },
  { id: "Gacrux", nome: "Gacrux — feminina, madura" },
];

const LS = "fc_chaves";
export function getConfig() {
  try { return { ...MODELOS_PADRAO, gemini: "", youtube: "", volume: 0.12, ...JSON.parse(localStorage.getItem(LS) || "{}") }; }
  catch { return { ...MODELOS_PADRAO, gemini: "", youtube: "", volume: 0.12 }; }
}
export function setConfig(patch) {
  const c = { ...getConfig(), ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== "" && v != null)) };
  try { localStorage.setItem(LS, JSON.stringify(c)); } catch {}
  return c;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function post(model, body) {
  const key = getConfig().gemini;
  if (!key) throw new Error("Cole sua chave do Gemini em Configurações.");
  let ultimo = "";
  for (let i = 0; i < 6; i++) {
    let r;
    try {
      r = await fetch(BASE + encodeURIComponent(model) + ":generateContent", {
        method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key }, body: JSON.stringify(body),
      });
    } catch (e) { ultimo = "sem conexão"; await sleep(3000 * (i + 1)); continue; }
    if (r.ok) return r.json();
    const txt = await r.text();
    ultimo = `${r.status}: ${txt.slice(0, 300)}`;
    if ([429, 500, 502, 503, 504].includes(r.status)) {
      // respeita o tempo de espera que o Google pede no limite de uso
      const m = txt.match(/"retryDelay":\s*"(\d+)s"/);
      await sleep(m ? (+m[1] + 1) * 1000 : 6000 * (i + 1));
      continue;
    }
    break;
  }
  throw new Error(`Gemini (${model}) ${ultimo}`);
}

function partes(data) {
  return data?.candidates?.[0]?.content?.parts || [];
}

export function preencher(tpl, vars) {
  return tpl.replace(/\{\{(\w+)\}\}/g, (_, k) => (vars[k] ?? "").toString());
}

export async function json(prompt, temperatura = 0.9) {
  const data = await post(getConfig().texto, {
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: { temperature: temperatura, responseMimeType: "application/json" },
  });
  let t = partes(data).map((p) => p.text || "").join("").trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
  try { return JSON.parse(t); }
  catch {
    const m = t.match(/[\[{][\s\S]*[\]}]/);
    if (m) return JSON.parse(m[0]);
    throw new Error("O Gemini respondeu num formato inesperado. Tente de novo.");
  }
}

export async function imagem(prompt, aspecto) {
  const data = await post(getConfig().imagem, {
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: aspecto } },
  });
  for (const p of partes(data)) {
    const d = p.inlineData || p.inline_data;
    if (d?.data) return b64ParaBlob(d.data, d.mimeType || d.mime_type || "image/png");
  }
  throw new Error("Nenhuma imagem retornada (o modelo pode ter recusado o prompt).");
}

// Devolve { samples: Float32Array (mono), sampleRate }
export async function voz(texto, vozId) {
  const data = await post(getConfig().voz, {
    contents: [{ role: "user", parts: [{ text: texto }] }],
    generationConfig: {
      responseModalities: ["AUDIO"],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: vozId } } },
    },
  });
  for (const p of partes(data)) {
    const d = p.inlineData || p.inline_data;
    if (d?.data) {
      const mime = d.mimeType || d.mime_type || "";
      const rate = +(mime.match(/rate=(\d+)/)?.[1] || 24000);
      const bytes = b64ParaBytes(d.data);
      if (/wav/i.test(mime)) return wavParaFloat(bytes);
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const n = Math.floor(bytes.byteLength / 2);
      const out = new Float32Array(n);
      for (let i = 0; i < n; i++) out[i] = view.getInt16(i * 2, true) / 32768;
      return { samples: out, sampleRate: rate };
    }
  }
  throw new Error("O modelo de voz não retornou áudio.");
}

function wavParaFloat(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const rate = v.getUint32(24, true);
  let off = 12;
  while (off < v.byteLength - 8) {
    const id = String.fromCharCode(...bytes.slice(off, off + 4));
    const size = v.getUint32(off + 4, true);
    if (id === "data") {
      const n = Math.floor(size / 2), out = new Float32Array(n);
      for (let i = 0; i < n; i++) out[i] = v.getInt16(off + 8 + i * 2, true) / 32768;
      return { samples: out, sampleRate: rate };
    }
    off += 8 + size;
  }
  throw new Error("WAV inválido");
}

function b64ParaBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
function b64ParaBlob(b64, mime) {
  return new Blob([b64ParaBytes(b64)], { type: mime });
}
