'use strict';
/* Carteira — núcleo: utilitários, criptografia, banco local (IndexedDB), estado e sincronização.
   Os dados ficam em cada navegador, cifrados registro a registro (AES-GCM, chave derivada da senha via PBKDF2). */

// ============================================================ utilidades
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const uid = () => (crypto.randomUUID ? crypto.randomUUID()
  : [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join(''));
const fmtRaw = c => (Number(c || 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace('-', '−');
const sum = (arr, f = x => x.amount) => arr.reduce((s, x) => s + (Number(f(x)) || 0), 0);
const isoOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => isoOf(new Date());
const fmtDate = iso => iso ? iso.split('-').reverse().join('/') : '';
const fmtDay = iso => iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '';
const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const WDAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const monthLabel = ym => { const [y, m] = ym.split('-').map(Number); return `${MONTHS[m - 1]} ${y}`; };
const monthShort = ym => MONTHS[+ym.slice(5, 7) - 1].slice(0, 3);
const addMonths = (ym, n) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
const lastDay = ym => { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).getDate(); };
const withDay = (ym, day) => `${ym}-${pad(Math.min(day, lastDay(ym)))}`;
const addDays = (iso, n) => { const [y, m, d] = iso.split('-').map(Number); return isoOf(new Date(y, m - 1, d + n)); };
const weekday = iso => { const [y, m, d] = iso.split('-').map(Number); return new Date(y, m - 1, d).getDay(); };
function addMonthsDate(iso, n) { return withDay(addMonths(iso.slice(0, 7), n), +iso.slice(8, 10)); }
/** Converte "1.234,56", "R$ 10,00", "25.90", "-3,00", "12,00-" em centavos. */
function parseMoney(v) {
  let s = String(v ?? '').replace(/R\$|\s/g, '');
  if (!s) return null;
  const neg = /^-|-$/.test(s) || /^\(.*\)$/.test(s);
  s = s.replace(/[-()]/g, '');
  if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(/,/g, '');
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Math.round(parseFloat(s) * 100);
  return neg ? -n : n;
}
const moneyInput = c => c == null ? '' : (c / 100).toFixed(2).replace('.', ',');
const norm = t => (t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const slug = t => norm(t).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Erro com mensagem pensada para o usuário; qualquer outro erro vira uma mensagem genérica (o detalhe vai para o console). */
const uerr = m => Object.assign(new Error(m), { user: true });
function errMsg(e) {
  console.error(e);
  if (e?.user) return e.message;
  if (e?.name === 'PasswordException') return 'Não foi possível abrir o PDF: ele tem senha.';
  if (e?.name === 'QuotaExceededError') return 'Sem espaço no aparelho. Libere espaço e tente de novo.';
  return 'Não foi possível concluir. Tente de novo.';
}
function loadScript(src) {
  return new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = src; s.onload = res;
    s.onerror = () => rej(uerr('Não foi possível carregar o leitor. Na primeira vez é preciso estar com internet.'));
    document.head.appendChild(s);
  });
}
function toB64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
function fromB64(b) { const s = atob(b); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
async function sha256(u8) { return toB64(new Uint8Array(await crypto.subtle.digest('SHA-256', u8))); }
/** gzip nativo do navegador (CompressionStream); sem suporte, devolve os bytes como estão. */
async function gzip(u8, inflate = false) {
  const Ctor = inflate ? window.DecompressionStream : window.CompressionStream;
  if (!Ctor) { if (inflate) throw uerr('Este navegador não consegue abrir arquivos compactados. Atualize-o.'); return null; }
  return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new Ctor('gzip'))).arrayBuffer());
}

// ============================================================ criptografia
const ITER = 250000;
const Crypt = {
  key: null,
  async derive(pw, salt, iter) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base,
      { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  },
  async encBytes(u8, key = this.key) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    return { iv, ct: new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, u8)) };
  },
  async decBytes(e, key = this.key) { return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: e.iv }, key, e.ct)); },
  enc(obj, key) { return this.encBytes(new TextEncoder().encode(JSON.stringify(obj)), key); },
  async dec(e, key) { return JSON.parse(new TextDecoder().decode(await this.decBytes(e, key))); },
};

// ============================================================ banco local (IndexedDB)
// recs: um registro cifrado por linha (nunca um JSON único gigante — um erro afeta no máximo um registro).
// backups: cópias automáticas antes de cada importação, para desfazer.
const DB = {
  db: null,
  open() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('carteira', 2);
      r.onupgradeneeded = () => {
        const d = r.result;
        for (const s of ['recs', 'files', 'meta', 'backups']) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: 'id' });
      };
      r.onsuccess = () => { this.db = r.result; res(); };
      r.onerror = () => rej(r.error);
      r.onblocked = () => rej(uerr('Feche as outras abas da Carteira e recarregue.'));
    });
  },
  run(stores, mode, fn) {
    return new Promise((res, rej) => {
      const t = this.db.transaction(stores, mode);
      const r = fn(t);
      t.oncomplete = () => res(r && 'result' in r ? r.result : undefined);
      t.onerror = t.onabort = () => rej(t.error);
    });
  },
  raw(store, id) { return this.run(store, 'readonly', t => t.objectStore(store).get(id)); },
  rawAll(store) { return this.run(store, 'readonly', t => t.objectStore(store).getAll()); },
  del(store, id) { return this.run(store, 'readwrite', t => { t.objectStore(store).delete(id); }); },
  async encRows(objs) { return Promise.all(objs.map(async o => ({ id: o.id, ...(await Crypt.enc(o)) }))); },
  async putRecs(recs) { const rows = await this.encRows(recs); await this.run('recs', 'readwrite', t => { rows.forEach(r => t.objectStore('recs').put(r)); }); },
  /** Valor cifrado no store meta (preferências sensíveis, registro de atividades). */
  async getMeta(id) { const r = await this.raw('meta', id); return r?.ct ? Crypt.dec(r).catch(() => null) : null; },
  async setMeta(id, v) { const e = await Crypt.enc(v); await this.run('meta', 'readwrite', t => { t.objectStore('meta').put({ id, ...e }); }); },
};

// ============================================================ estado em memória
const TYPES = ['account', 'card', 'category', 'tag', 'tx', 'event', 'budget', 'person'];
const S = new Map();
const list = t => [...S.values()].filter(r => r.t === t && !r.deleted);
const get = id => { const r = S.get(id); return r && !r.deleted ? r : null; };
// alterações feitas aqui desde a última exportação (o outro aparelho ainda não as tem)
const dirty = () => +localStorage.getItem('carteira.dirty') || 0;
const markDirty = n => localStorage.setItem('carteira.dirty', dirty() + n);
async function save(...recs) {
  const now = Date.now(); markDirty(recs.length);
  const fresh = new Set(recs.filter(r => !S.has(r.id)).map(r => r.id));
  for (const r of recs) { r.updatedAt = Math.max(now, (S.get(r.id)?.updatedAt || 0) + 1, (r.updatedAt || 0) + 1); S.set(r.id, r); }
  await DB.putRecs(recs);
  logAct('save', recs, fresh);
}
async function remove(...ids) {
  const now = Date.now();
  const old = ids.map(id => get(id)).filter(Boolean);
  const recs = old.map(r => ({ id: r.id, t: r.t, deleted: true, updatedAt: Math.max(now, r.updatedAt + 1) }));
  recs.forEach(r => S.set(r.id, r)); markDirty(recs.length);
  await DB.putRecs(recs);
  logAct('del', old);
}

// ============================================================ registro de atividades (local, 90 dias)
let ACT = [];
function logAct(kind, recs, fresh = new Set()) {
  const txs = recs.filter(r => r.t === 'tx' || r.t === 'event');
  if (!txs.length || !Crypt.key) return;
  const at = Date.now();
  for (const r of txs.slice(0, 50)) ACT.unshift({ at, kind: kind === 'del' ? 'del' : fresh.has(r.id) ? 'new' : 'edit', t: r.t, desc: r.desc || r.title || '', amount: r.amount || 0, accountId: r.accountId || r.cardId || null, categoryId: r.categoryId || null });
  const cut = at - 90 * 864e5; ACT = ACT.filter(a => a.at > cut).slice(0, 1000);
  clearTimeout(logAct.t); logAct.t = setTimeout(() => DB.setMeta('activity', ACT).catch(() => {}), 400);
}

// ============================================================ sincronização por arquivo
// Formato v2: carga compactada (gzip) e cifrada com AES-GCM. O GCM tem verificação embutida: um único byte
// alterado faz a leitura falhar inteira — o arquivo nunca é "meio aplicado". Ainda conferimos SHA-256 e contagem,
// validamos cada registro e gravamos tudo numa única transação, com cópia de segurança antes.
const deviceName = () => localStorage.getItem('carteira.device') || (/Android|iPhone|iPad/i.test(navigator.userAgent) ? 'celular' : 'pc');
async function buildSyncFile() {
  const auth = await DB.raw('meta', 'auth');
  const records = [...S.values()];
  const plain = new TextEncoder().encode(JSON.stringify({ device: deviceName(), exportedAt: Date.now(), records }));
  const packed = await gzip(plain);
  const e = await Crypt.encBytes(packed || plain);
  const text = JSON.stringify({ app: 'carteira-sync', v: 2, gz: !!packed, n: records.length, sha: await sha256(plain), salt: auth.salt, iter: auth.iter, iv: toB64(e.iv), ct: toB64(e.ct) });
  // verificação: o arquivo gerado precisa abrir e conferir antes de ser entregue
  const back = await openSyncText(text, Crypt.key);
  if (back.records.length !== records.length) throw uerr('A verificação do arquivo falhou. Tente exportar de novo.');
  return { text, count: records.length, bytes: text.length };
}
/** Lê e confere um arquivo de sincronização. Lança erro amigável se a senha estiver errada ou o arquivo danificado. */
async function openSyncText(text, key) {
  let j; try { j = JSON.parse(text); } catch { throw uerr('O arquivo está incompleto ou danificado (não é um JSON válido). Nada foi alterado.'); }
  if (j?.app !== 'carteira-sync') throw uerr('Este arquivo não é uma sincronização da Carteira.');
  let bytes;
  try { bytes = await Crypt.decBytes({ iv: fromB64(j.iv), ct: fromB64(j.ct) }, key); }
  catch { const e = uerr('Senha incorreta ou arquivo danificado. Nada foi alterado.'); e.badKey = true; throw e; }
  if (j.gz) bytes = await gzip(bytes, true);
  if (j.sha && (await sha256(bytes)) !== j.sha) throw uerr('O arquivo não passou na verificação de integridade. Nada foi alterado.');
  const data = JSON.parse(new TextDecoder().decode(bytes));
  if (!Array.isArray(data.records) || (j.n != null && data.records.length !== j.n)) throw uerr('O arquivo está incompleto. Nada foi alterado.');
  return data;
}
const validRec = r => r && typeof r === 'object' && typeof r.id === 'string' && r.id.length < 120 && typeof r.t === 'string' && Number.isFinite(r.updatedAt)
  && (r.deleted || !TYPES.includes(r.t) || validBody(r));
function validBody(r) {
  if (r.t === 'tx') return ['out', 'in', 'transfer', 'invpay', 'lend', 'repay'].includes(r.kind) && Number.isInteger(r.amount) && /^\d{4}-\d{2}-\d{2}$/.test(r.date);
  if (r.t === 'event') return typeof r.title === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.date);
  if (r.t === 'budget') return Number.isInteger(r.amount);
  return typeof r.name === 'string';
}
/** Cópia de segurança local de todos os registros (mantém as 3 mais recentes). */
async function snapshot(reason) {
  const e = await Crypt.enc([...S.values()]);
  const b = { id: 'b' + Date.now(), at: Date.now(), reason, n: S.size, ...e };
  const all = (await DB.rawAll('backups')).sort((a, c) => c.at - a.at);
  await DB.run('backups', 'readwrite', t => { const st = t.objectStore('backups'); st.put(b); all.slice(2).forEach(x => st.delete(x.id)); });
}
async function listBackups() { return (await DB.rawAll('backups')).sort((a, b) => b.at - a.at).map(({ id, at, reason, n }) => ({ id, at, reason, n })); }
async function restoreBackup(id) {
  const b = await DB.raw('backups', id); const recs = await Crypt.dec(b);
  await snapshot('antes de restaurar uma cópia');
  const rows = await DB.encRows(recs);
  await DB.run('recs', 'readwrite', t => { const st = t.objectStore('recs'); st.clear(); rows.forEach(r => st.put(r)); });
  S.clear(); recs.forEach(r => S.set(r.id, r));
}
/** Mescla: vence a versão editada por último de cada registro. Retorna quantos mudaram. */
async function mergeRecords(records) {
  const bad = records.filter(r => !validRec(r)).length;
  const recs = records.filter(r => validRec(r) && TYPES.concat(OLD_TYPES).includes(r.t) && (!S.has(r.id) || r.updatedAt > S.get(r.id).updatedAt));
  if (recs.length) {
    await snapshot('antes de importar');
    const rows = await DB.encRows(recs);
    await DB.run('recs', 'readwrite', t => { rows.forEach(r => t.objectStore('recs').put(r)); }); // tudo ou nada
    recs.forEach(r => S.set(r.id, r));
  }
  return { changed: recs.length, bad };
}

// ============================================================ senha / sessão
async function makeAuth(pw, salt = crypto.getRandomValues(new Uint8Array(16)), iter = ITER) {
  const key = await Crypt.derive(pw, salt, iter);
  const check = await Crypt.enc('carteira-ok', key);
  return { key, auth: { id: 'auth', salt: toB64(salt), iter, iv: check.iv, ct: check.ct } };
}
async function unlockWith(pw, auth) {
  const key = await Crypt.derive(pw, fromB64(auth.salt), auth.iter);
  try { if ((await Crypt.dec(auth, key)) === 'carteira-ok') return key; } catch { /* senha errada */ }
  return null;
}
// Sessão: mantém desbloqueado ao atualizar a página; some ao fechar o app/aba, ao bloquear ou após o tempo em segundo plano.
const SESSION = 'carteira.session';
async function keepSession(key) { try { sessionStorage.setItem(SESSION, toB64(new Uint8Array(await crypto.subtle.exportKey('raw', key)))); } catch { /* sem sessão */ } }
async function sessionKey(auth) {
  const raw = sessionStorage.getItem(SESSION); if (!raw) return null;
  try {
    const key = await crypto.subtle.importKey('raw', fromB64(raw), { name: 'AES-GCM' }, true, ['encrypt', 'decrypt']);
    if ((await Crypt.dec(auth, key)) === 'carteira-ok') return key;
  } catch { /* chave antiga ou inválida */ }
  sessionStorage.removeItem(SESSION); return null;
}
function lockNow() { sessionStorage.removeItem(SESSION); location.reload(); }
/** Recifra todos os registros com uma nova chave, numa única transação. */
async function rekey(key, auth) {
  const old = Crypt.key;
  const backups = await Promise.all((await DB.rawAll('backups')).map(async b => ({ ...b, recs: await Crypt.dec(b, old).catch(() => null) })));
  Crypt.key = key;
  try {
    const rows = await DB.encRows([...S.values()]);
    const brows = await Promise.all(backups.filter(b => b.recs).map(async ({ id, at, reason, n, recs }) => ({ id, at, reason, n, ...(await Crypt.enc(recs)) })));
    await DB.run(['recs', 'meta', 'backups'], 'readwrite', t => {
      rows.forEach(r => t.objectStore('recs').put(r)); t.objectStore('meta').put(auth);
      const bs = t.objectStore('backups'); bs.clear(); brows.forEach(b => bs.put(b));
    });
    await DB.setMeta('activity', ACT);
  } catch (err) { Crypt.key = old; throw err; }
  await keepSession(key);
}
