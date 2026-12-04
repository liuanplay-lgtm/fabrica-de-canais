// Login, licença, moldes e prompts protegidos (Supabase). Sem Supabase configurado,
// só funciona em modo local de teste (localhost), guardando tudo no navegador.
const C = window.APP_CONFIG || {};
// Sem Supabase configurado = modo pessoal (sem login). Para vender, preencha o Supabase no config.js.
const LOCAL = !C.SUPABASE_URL;
export const modoLocal = LOCAL;

let sb = null;
if (C.SUPABASE_URL && window.supabase) {
  sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY, { auth: { persistSession: true } });
}

export function configurado() { return !!sb || LOCAL; }

export async function usuario() {
  if (LOCAL) return { email: "modo pessoal" };
  const { data } = await sb.auth.getSession();
  return data.session?.user || null;
}
export async function entrar(email, senha) {
  const { error } = await sb.auth.signInWithPassword({ email, password: senha });
  if (error) throw new Error(traduzir(error.message));
}
export async function cadastrar(email, senha) {
  const { data, error } = await sb.auth.signUp({ email, password: senha, options: { emailRedirectTo: location.href.split("#")[0] } });
  if (error) throw new Error(traduzir(error.message));
  return !data.session; // true = precisa confirmar o e-mail
}
export async function recuperar(email) {
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.href.split("#")[0] });
  if (error) throw new Error(traduzir(error.message));
}
export async function novaSenha(senha) {
  const { error } = await sb.auth.updateUser({ password: senha });
  if (error) throw new Error(traduzir(error.message));
}
export async function sair() { if (sb) await sb.auth.signOut(); }
export function aoMudarSessao(fn) { if (sb) sb.auth.onAuthStateChange((ev, s) => fn(ev, s)); }

export async function licenca() {
  if (LOCAL) return { status: "ativa", plano: "teste" };
  const { data, error } = await sb.rpc("minha_licenca");
  if (error) throw new Error(error.message);
  return data;
}

export async function prompts() {
  if (LOCAL) {
    const r = await fetch("prompts-local.json");
    if (!r.ok) throw new Error("Modo pessoal: falta o arquivo prompts-local.json.");
    return r.json();
  }
  const { data, error } = await sb.from("recursos").select("conteudo").eq("chave", "prompts").maybeSingle();
  if (error || !data) throw new Error("Não foi possível carregar os recursos da sua licença.");
  return data.conteudo;
}

// ------------------------------------------------ moldes
const LKEY = "fc_moldes_local";
const lerLocal = () => { try { return JSON.parse(localStorage.getItem(LKEY) || "[]"); } catch { return []; } };
const gravarLocal = (v) => { try { localStorage.setItem(LKEY, JSON.stringify(v)); } catch {} };

export async function listarMoldes() {
  if (LOCAL) return lerLocal();
  const { data, error } = await sb.from("moldes").select("id,dados").order("criado_em");
  if (error) throw new Error(error.message);
  return data.map((r) => ({ ...r.dados, id: r.id }));
}
export async function salvarMolde(m) {
  const { id, ...dados } = m;
  if (LOCAL) {
    const l = lerLocal();
    const novo = { ...dados, id: id || crypto.randomUUID() };
    const i = l.findIndex((x) => x.id === novo.id);
    i >= 0 ? (l[i] = novo) : l.push(novo);
    gravarLocal(l);
    return novo;
  }
  if (id) {
    const { error } = await sb.from("moldes").update({ dados, atualizado_em: new Date().toISOString() }).eq("id", id);
    if (error) throw new Error(error.message);
    return m;
  }
  const { data, error } = await sb.from("moldes").insert({ dados }).select("id").single();
  if (error) throw new Error(error.message);
  return { ...dados, id: data.id };
}
export async function apagarMolde(id) {
  if (LOCAL) return gravarLocal(lerLocal().filter((x) => x.id !== id));
  const { error } = await sb.from("moldes").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

function traduzir(m) {
  const t = {
    "Invalid login credentials": "E-mail ou senha incorretos.",
    "Email not confirmed": "Confirme seu e-mail pelo link que enviamos antes de entrar.",
    "User already registered": "Este e-mail já tem conta. Use Entrar ou Esqueci a senha.",
    "Password should be at least 6 characters": "A senha precisa ter pelo menos 6 caracteres.",
  };
  return Object.entries(t).find(([k]) => m.includes(k))?.[1] || m;
}
