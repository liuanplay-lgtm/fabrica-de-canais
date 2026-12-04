// Caçada de vídeos que superaram muito a média do próprio canal (YouTube Data API v3).
import { getConfig } from "./ai.js";

const API = "https://www.googleapis.com/youtube/v3/";

async function get(endpoint, params) {
  const key = getConfig().youtube;
  if (!key) throw new Error("Cole sua chave da YouTube Data API em Configurações.");
  const u = new URL(API + endpoint);
  Object.entries({ ...params, key }).forEach(([k, v]) => u.searchParams.set(k, v));
  const r = await fetch(u);
  if (!r.ok) throw new Error(`YouTube API ${r.status}: ${(await r.text()).slice(0, 250)}`);
  return r.json();
}

function segundos(iso) {
  const m = (iso || "").match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return 0;
  const [, d, h, mi, s] = m.map((x) => +(x || 0));
  return d * 86400 + h * 3600 + mi * 60 + s;
}

// ~102 unidades de cota por caçada (limite grátis: 10.000/dia)
export async function cacar({ nicho, formato = "todos", dias = 30, idioma = "pt", regiao = "BR", minViews = 10000 }) {
  const after = new Date(Date.now() - dias * 864e5).toISOString().replace(/\.\d+Z$/, "Z");
  const p = { part: "snippet", q: nicho, type: "video", order: "viewCount", publishedAfter: after,
    maxResults: 50, relevanceLanguage: idioma, regionCode: regiao };
  if (formato === "shorts") p.videoDuration = "short";
  if (formato === "longos") p.videoDuration = "medium";
  const ids = ((await get("search", p)).items || []).map((i) => i.id?.videoId).filter(Boolean);
  if (!ids.length) return [];
  const videos = (await get("videos", { part: "snippet,statistics,contentDetails", id: ids.join(",") })).items || [];
  const chIds = [...new Set(videos.map((v) => v.snippet.channelId))];
  const canais = {};
  for (let i = 0; i < chIds.length; i += 50) {
    for (const c of (await get("channels", { part: "statistics", id: chIds.slice(i, i + 50).join(",") })).items || []) canais[c.id] = c;
  }
  const out = [];
  for (const v of videos) {
    const views = +(v.statistics?.viewCount || 0);
    const dur = segundos(v.contentDetails?.duration);
    if (views < minViews) continue;
    if (formato === "shorts" && dur > 180) continue;
    if (formato === "longos" && dur <= 180) continue;
    const cs = canais[v.snippet.channelId]?.statistics || {};
    const media = +(cs.viewCount || 0) / Math.max(+(cs.videoCount || 1), 1);
    const idade = Math.max((Date.now() - new Date(v.snippet.publishedAt)) / 864e5, 1);
    out.push({
      id: v.id, titulo: v.snippet.title, canal: v.snippet.channelTitle,
      inscritos: +(cs.subscriberCount || 0), views, media: Math.round(media),
      mult: media > 0 ? Math.round((views / media) * 10) / 10 : 0,
      porDia: Math.round(views / idade), duracao: dur,
      thumb: v.snippet.thumbnails?.high?.url || v.snippet.thumbnails?.default?.url,
      url: "https://www.youtube.com/watch?v=" + v.id,
    });
  }
  return out.sort((a, b) => b.mult - a.mult || b.porDia - a.porDia);
}
