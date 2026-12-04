// IndexedDB: guarda vídeos prontos e músicas no navegador do cliente.
const DB = "fabrica-canais", VER = 1;
let dbp = null;
function abrir() {
  if (!dbp) dbp = new Promise((ok, falha) => {
    const r = indexedDB.open(DB, VER);
    r.onupgradeneeded = () => {
      r.result.createObjectStore("videos", { keyPath: "id" });
      r.result.createObjectStore("musicas", { keyPath: "id" });
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => falha(r.error);
  });
  return dbp;
}
async function tx(store, modo, fn) {
  const db = await abrir();
  return new Promise((ok, falha) => {
    const t = db.transaction(store, modo);
    const res = fn(t.objectStore(store));
    t.oncomplete = () => ok(res?.result ?? res);
    t.onerror = () => falha(t.error);
    t.onabort = () => falha(t.error || new Error("Sem espaço no navegador. Apague vídeos antigos da Biblioteca."));
  });
}
export const salvar = (store, obj) => tx(store, "readwrite", (s) => s.put(obj));
export const apagar = (store, id) => tx(store, "readwrite", (s) => s.delete(id));
export const listar = (store) => tx(store, "readonly", (s) => s.getAll());
