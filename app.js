'use strict';
/* Carteira — finanças pessoais offline, criptografadas, com sincronização por arquivo.
   Dados: IndexedDB (cifrado com AES-GCM; chave derivada da senha via PBKDF2). */

// ============================================================ utilidades
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const uid = () => (crypto.randomUUID ? crypto.randomUUID()
  : [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join(''));
const fmt = c => (Number(c || 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace('-', '−');
const sum = (arr, f = x => x.amount) => arr.reduce((s, x) => s + (Number(f(x)) || 0), 0);
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const fmtDate = iso => iso ? iso.split('-').reverse().join('/') : '';
const fmtDay = iso => iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}` : '';
const monthLabel = ym => { const [y, m] = ym.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }); };
const addMonths = (ym, n) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
function addMonthsDate(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const last = new Date(y, m + n, 0).getDate();
  const t = new Date(y, m - 1 + n, Math.min(d, last));
  return `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
}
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
/** Aviso rápido. Com `undo`, mostra o botão Desfazer por 6 s; sem ele, a duração cresce com o tamanho do texto. */
function toast(msg, undo) {
  const t = $('#toast'); t.replaceChildren(Object.assign(document.createElement('span'), { textContent: msg }));
  if (undo) {
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: 'Desfazer' });
    b.onclick = async () => { t.classList.remove('show'); await undo(); render(); };
    t.append(b);
  }
  t.classList.toggle('act', !!undo); t.classList.add('show'); clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove('show'), undo ? 6000 : Math.min(8000, Math.max(3000, msg.length * 60)));
}
/** Erro com mensagem pensada para o usuário; qualquer outro erro vira uma mensagem genérica (o detalhe vai para o console). */
const uerr = m => Object.assign(new Error(m), { user: true });
function errMsg(e) {
  console.error(e);
  if (e?.user) return e.message;
  if (e?.name === 'PasswordException') return 'Não foi possível abrir o PDF: ele tem senha.';
  if (e?.name === 'QuotaExceededError') return 'Sem espaço no aparelho. Exclua fotos antigas ou libere espaço.';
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

// ============================================================ criptografia
const ITER = 250000;
const Crypt = {
  key: null,
  async derive(pw, salt, iter) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base,
      { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  },
  async enc(obj, key = this.key) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(obj)));
    return { iv, ct: new Uint8Array(ct) };
  },
  async dec(e, key = this.key) {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: e.iv }, key, e.ct);
    return JSON.parse(new TextDecoder().decode(pt));
  },
};

// ============================================================ banco local (IndexedDB)
const DB = {
  db: null,
  open() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('carteira', 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        d.createObjectStore('recs', { keyPath: 'id' });
        d.createObjectStore('files', { keyPath: 'id' });
        d.createObjectStore('meta', { keyPath: 'id' });
      };
      r.onsuccess = () => { this.db = r.result; res(); };
      r.onerror = () => rej(r.error);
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
  async encRows(objs, plain = () => ({})) {
    return Promise.all(objs.map(async o => ({ id: o.id, ...plain(o), ...(await Crypt.enc(o)) })));
  },
  async putRecs(recs) { const rows = await this.encRows(recs); await this.run('recs', 'readwrite', t => { rows.forEach(r => t.objectStore('recs').put(r)); }); },
  async putFiles(files) { const rows = await this.encRows(files, f => ({ u: f.updatedAt })); await this.run('files', 'readwrite', t => { rows.forEach(r => t.objectStore('files').put(r)); }); },
  async getFile(id) { const r = await this.raw('files', id); return r ? Crypt.dec(r) : null; },
  async allFiles() { return Promise.all((await this.rawAll('files')).map(r => Crypt.dec(r))); },
};

// ============================================================ estado em memória
const TYPES = ['person', 'account', 'category', 'tx', 'invoice', 'item', 'payment', 'capture', 'debt'];
const S = new Map();
const list = t => [...S.values()].filter(r => r.t === t && !r.deleted);
const get = id => { const r = S.get(id); return r && !r.deleted ? r : null; };
// alterações feitas aqui desde a última exportação (o outro aparelho ainda não as tem)
const dirty = () => +localStorage.getItem('carteira.dirty') || 0;
const markDirty = n => localStorage.setItem('carteira.dirty', dirty() + n);
async function save(...recs) {
  const now = Date.now(); markDirty(recs.length);
  for (const r of recs) { r.updatedAt = Math.max(now, (r.updatedAt || 0) + 1); S.set(r.id, r); }
  await DB.putRecs(recs);
}
async function remove(...ids) {
  const now = Date.now();
  const recs = ids.filter(id => S.has(id)).map(id => ({ id, t: S.get(id).t, deleted: true, updatedAt: Math.max(now, S.get(id).updatedAt + 1) }));
  recs.forEach(r => S.set(r.id, r)); markDirty(recs.length);
  await DB.putRecs(recs);
}
async function saveFile(data) { const f = { id: uid(), data, updatedAt: Date.now() }; await DB.putFiles([f]); return f.id; }
async function removeFile(id) { if (id) await DB.putFiles([{ id, deleted: true, updatedAt: Date.now() }]); }

const SEED = [
  { id: 'me', t: 'person', name: 'Eu', phone: '' },
  ...['Mercado', 'Alimentação', 'Transporte', 'Moradia', 'Contas da casa', 'Saúde', 'Lazer', 'Educação', 'Assinaturas', 'Salário', 'Outros']
    .map(n => ({ id: 'cat-' + n.toLowerCase().normalize('NFD').replace(/[^a-z]/g, ''), t: 'category', name: n })),
];
async function ensureSeeds() {
  // ids fixos e updatedAt=1: todo aparelho cria os mesmos registros e qualquer edição real prevalece na sincronização.
  const missing = SEED.filter(r => !S.has(r.id)).map(r => ({ ...r, updatedAt: 1 }));
  if (missing.length) { missing.forEach(r => S.set(r.id, r)); await DB.putRecs(missing); }
}

const ui = { month: today().slice(0, 7) };
const deviceName = () => localStorage.getItem('carteira.device') || (/Android|iPhone|iPad/i.test(navigator.userAgent) ? 'celular' : 'pc');

// ============================================================ cálculos
function splitEq(c, ps) {
  const n = ps.length; if (!n) return [];
  const base = Math.trunc(c / n); let rem = c - base * n; const sg = Math.sign(rem);
  return ps.map(p => { let v = base; if (rem !== 0) { v += sg; rem -= sg; } return [p, v]; });
}
const validPeople = ps => { const v = (ps || []).filter(p => get(p)); return v.length ? v : ['me']; };
const linePeople = (l, it) => (l.people && l.people.length ? validPeople(l.people) : validPeople(it.people));
/** Compra sem ninguém marcado está "a atribuir" (nas contas, conta como sua até você decidir). */
const assignedPeople = it => (it.people || []).filter(p => get(p));
const isAssigned = it => assignedPeople(it).length > 0;
/** Quanto cada pessoa deve de um item da fatura (centavos). Linhas do cupom são divididas entre suas pessoas;
    o restante (valor do item − soma das linhas) é dividido entre as pessoas do item. */
function itemAlloc(it) {
  const m = new Map(); const add = (p, c) => m.set(p, (m.get(p) || 0) + c);
  let rest = it.amount;
  for (const l of it.receipt?.lines || []) { for (const [p, c] of splitEq(l.amount, linePeople(l, it))) add(p, c); rest -= l.amount; }
  for (const [p, c] of splitEq(rest, validPeople(it.people))) add(p, c);
  return m;
}
const itemsOf = invId => list('item').filter(i => i.invoiceId === invId).sort((a, b) => (a.date || '').localeCompare(b.date || '') || a.desc.localeCompare(b.desc));
function invoiceTotals(inv) {
  const by = new Map(); let total = 0;
  for (const it of itemsOf(inv.id)) { total += it.amount; for (const [p, c] of itemAlloc(it)) by.set(p, (by.get(p) || 0) + c); }
  return { total, by };
}
const invoiceName = inv => `${get(inv.cardId)?.name || 'Cartão'} · ${monthLabel(inv.month)}`;
const invoicesSorted = () => list('invoice').sort((a, b) => a.month.localeCompare(b.month) || invoiceName(a).localeCompare(invoiceName(b)));
function personSummary(pid) {
  const pays = list('payment').filter(p => p.personId === pid);
  const perInv = [];
  for (const inv of invoicesSorted()) {
    const lines = [];
    for (const it of itemsOf(inv.id)) { const v = itemAlloc(it).get(pid) || 0; if (v) lines.push({ it, v }); }
    if (lines.length) perInv.push({ inv, lines, s: sum(lines, x => x.v), paid: sum(pays.filter(p => p.invoiceId === inv.id)) });
  }
  const debts = list('debt').filter(d => d.personId === pid).sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const avulsas = debts.length ? { id: 'avulsas', debts, s: sum(debts), paid: sum(pays.filter(p => p.invoiceId === 'avulsas')) } : null;
  const owed = sum(perInv, x => x.s) + (avulsas?.s || 0), paid = sum(pays);
  return { perInv, avulsas, owed, paid, balance: owed - paid, pays };
}
// ============================================================ contas fixas (séries mensais)
// Cada ocorrência é um lançamento comum com seriesId. Séries sem fim têm ids determinísticos
// (série-AAAA-MM) para que dois aparelhos gerando o mesmo mês não dupliquem na sincronização.
const seriesOf = x => x.seriesId || x.group || null;
const seriesItems = sid => list('tx').filter(x => seriesOf(x) === sid).sort((a, b) => a.date.localeCompare(b.date));
const occId = (sid, ym) => `${sid}-${ym}`;
const withDay = (ym, day) => { const [y, m] = ym.split('-').map(Number); const last = new Date(y, m, 0).getDate(); return `${ym}-${pad(Math.min(day, last))}`; };
/** Gera os próximos meses das séries sem fim até 12 meses à frente. */
async function extendSeries() {
  const horizon = addMonths(today().slice(0, 7), 11), add = [];
  const byS = new Map();
  for (const x of list('tx')) if (x.seriesOpen && x.seriesId) { const a = byS.get(x.seriesId); if (!a || x.date > a.date) byS.set(x.seriesId, x); }
  for (const [sid, last] of byS) {
    if (seriesItems(sid).some(x => x.seriesOpen === false)) continue;
    for (let ym = addMonths(last.date.slice(0, 7), 1); ym <= horizon; ym = addMonths(ym, 1)) {
      const id = occId(sid, ym); if (S.has(id)) continue; // inclui excluídos: não recria o que o usuário apagou
      add.push({ ...last, id, date: withDay(ym, last.seriesDay || +last.date.slice(8)), paid: false, paidAt: null, fileId: undefined, updatedAt: 0 });
    }
  }
  if (add.length) await save(...add);
}
const seriesInfo = x => {
  const sid = seriesOf(x); if (!sid) return '';
  const all = seriesItems(sid);
  return x.seriesOpen ? `Conta fixa · todo dia ${x.seriesDay || +x.date.slice(8)} · sem data de fim` : `Parcela ${all.findIndex(y => y.id === x.id) + 1} de ${all.length}`;
};

function payables() {
  const out = list('tx').filter(x => x.kind === 'out' && !x.paid).map(x => ({ kind: 'tx', id: x.id, desc: x.desc, due: x.date, amount: x.amount }));
  for (const inv of list('invoice').filter(i => !i.paid)) out.push({ kind: 'inv', id: inv.id, desc: 'Fatura ' + invoiceName(inv), due: inv.due, amount: invoiceTotals(inv).total });
  return out.sort((a, b) => (a.due || '').localeCompare(b.due || ''));
}

// ============================================================ leitura de arquivos (PDF, imagem/OCR, CSV, OFX)
const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
const TESS = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
async function pdfToLines(file) {
  if (!window.pdfjsLib) { await loadScript(PDFJS + 'pdf.min.js'); pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js'; }
  const task = pdfjsLib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  task.onPassword = (update, reason) => {
    appDialog({ title: 'PDF com senha', msg: reason === 2 ? 'Senha incorreta. Tente de novo.' : 'Esta fatura tem senha (geralmente o início do CPF).',
      input: { type: 'password', label: 'Senha do PDF' }, ok: 'Abrir' }).then(pw => { if (pw === null) task.destroy(); else update(pw); });
  };
  const doc = await task.promise; const lines = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const tc = await (await doc.getPage(p)).getTextContent();
    const items = tc.items.filter(i => i.str && i.str.trim()).map(i => ({ s: i.str, x: i.transform[4], y: i.transform[5] }));
    items.sort((a, b) => b.y - a.y || a.x - b.x);
    let cur = [], cy = null;
    const flush = () => { if (cur.length) lines.push(cur.sort((a, b) => a.x - b.x).map(i => i.s).join(' ').replace(/\s+/g, ' ').trim()); cur = []; };
    for (const it of items) { if (cy === null || Math.abs(it.y - cy) > 3) { flush(); cy = it.y; } cur.push(it); }
    flush();
  }
  return lines;
}
async function ocrLines(image, onProgress) {
  if (!window.Tesseract) { onProgress?.('Carregando leitor de texto…'); await loadScript(TESS); }
  const r = await Tesseract.recognize(image, 'por', {
    logger: m => onProgress?.(m.status === 'recognizing text' ? `Lendo texto… ${Math.round(m.progress * 100)}%`
      : m.status.includes('traineddata') ? 'Baixando dicionário português (só na 1ª vez)…' : 'Preparando leitor…'),
  });
  return r.data.text.split('\n');
}
async function compressImage(file, maxPixels = 2.5e6, q = 0.8) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(uerr('Não consegui abrir esta imagem.')); i.src = url; });
    const sc = Math.min(1, Math.sqrt(maxPixels / (img.naturalWidth * img.naturalHeight)));
    const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * sc); c.height = Math.round(img.naturalHeight * sc);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', q);
  } finally { URL.revokeObjectURL(url); }
}
const fileToDataUrl = file => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(file); });
const dataUrlToBlob = u => fetch(u).then(r => r.blob());
const isImageUrl = u => /^data:image\//.test(u || '');
/** XML da NF-e/NFC-e: cada <det> tem xProd (nome), vProd (valor) e opcionalmente vDesc (desconto). */
function parseNFeXML(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  const tag = (el, n) => el.getElementsByTagNameNS('*', n)[0]?.textContent?.trim() || '';
  return [...doc.getElementsByTagNameNS('*', 'det')].map(det => {
    const amount = Math.round((parseFloat(tag(det, 'vProd')) - (parseFloat(tag(det, 'vDesc')) || 0)) * 100);
    const q = parseFloat(tag(det, 'qCom'));
    return { id: uid(), desc: tag(det, 'xProd') + (q && q !== 1 ? ` (${String(q).replace('.', ',')} ${tag(det, 'uCom')})` : ''), amount, people: [] };
  }).filter(l => l.desc && Number.isFinite(l.amount));
}
/** Lê os produtos de um anexo (data URL): XML da NF-e, PDF (DANFE) ou foto (OCR). */
async function readReceipt(dataUrl, onProgress) {
  if (isImageUrl(dataUrl)) return parseReceiptLines(await ocrLines(dataUrl, onProgress));
  const blob = await dataUrlToBlob(dataUrl);
  if (/^data:application\/pdf/.test(dataUrl)) { onProgress('Lendo PDF…'); return parseReceiptLines(await pdfToLines(blob)); }
  return parseNFeXML(await blob.text());
}
async function readText(file) {
  const buf = await file.arrayBuffer();
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('windows-1252').decode(buf); }
}
const MES = { JAN: 1, FEV: 2, MAR: 3, ABR: 4, MAI: 5, JUN: 6, JUL: 7, AGO: 8, SET: 9, OUT: 10, NOV: 11, DEZ: 12 };
/** "05/11", "05/11/24", "05 NOV", "2024-11-05" → ISO; ano inferido pelo mês da fatura quando ausente. */
function parseDate(str, month) {
  let d, mo, y = null, m;
  if ((m = str.match(/^(\d{4})-(\d{2})-(\d{2})/))) [y, mo, d] = [+m[1], +m[2], +m[3]];
  else if ((m = str.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2,4}))?$/))) { d = +m[1]; mo = +m[2]; if (m[3]) y = m[3].length === 2 ? 2000 + +m[3] : +m[3]; }
  else if ((m = str.toUpperCase().match(/^(\d{1,2})\s?(?:DE\s)?([A-Z]{3})/)) && MES[m[2]]) { d = +m[1]; mo = MES[m[2]]; }
  else return null;
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  if (!y) { const [iy, im] = month.split('-').map(Number); y = mo > im ? iy - 1 : iy; }
  return `${y}-${pad(mo)}-${pad(d)}`;
}
const SKIP_INV = /pagamento|saldo anterior|total d|cr[ée]dito de|estorno de pagamento/i;
const MONEY_BR = '-?\\s?(?:R\\$\\s?)?-?\\d{1,3}(?:\\.\\d{3})*,\\d{2}-?';
const DATE_RE = '(\\d{2}[/.-]\\d{2}(?:[/.-]\\d{2,4})?|\\d{2}\\s?(?:JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ))';
function parseInvoiceLines(lines, month) {
  const re = new RegExp(`(?:^|\\s)${DATE_RE}\\s+(.+?)\\s+(${MONEY_BR})(?:\\s+(${MONEY_BR}))?(?=\\s|$)`, 'gi');
  const rows = [];
  for (const line of lines) {
    for (const m of line.matchAll(re)) {
      const date = parseDate(m[1], month); const desc = m[2].trim(); const amount = parseMoney(m[4] || m[3]);
      if (!date || amount == null || !/[a-zà-ú]{2}/i.test(desc)) continue;
      rows.push({ date, desc, amount });
    }
  }
  return rows;
}
function splitCSV(line, d) {
  const out = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true; else if (c === d) { out.push(cur); cur = ''; } else cur += c;
  }
  out.push(cur); return out.map(s => s.trim());
}
function parseCSV(text, month) {
  const lines = text.split(/\r?\n/).filter(l => l.trim());
  if (!lines.length) return [];
  const d = [';', '\t', ','].sort((a, b) => splitCSV(lines[0], b).length - splitCSV(lines[0], a).length)[0];
  const rows = [];
  for (const l of lines) {
    const cells = splitCSV(l, d);
    const di = cells.findIndex(c => /^(\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{2,4})/.test(c));
    if (di < 0) continue;
    const date = parseDate(cells[di].slice(0, 10), month);
    let amount = null;
    for (let i = cells.length - 1; i >= 0; i--) if (i !== di && /\d/.test(cells[i]) && /^[-(]?\s?(R\$)?\s?-?[\d.,]+\)?-?$/.test(cells[i])) { amount = parseMoney(cells[i]); if (amount != null) break; }
    const desc = cells.filter((c, i) => i !== di && /[a-zà-ú]{2}/i.test(c)).sort((a, b) => b.length - a.length)[0] || '';
    if (date && amount != null && desc) rows.push({ date, desc, amount });
  }
  return rows;
}
function parseOFX(text, month) {
  return text.split(/<STMTTRN>/i).slice(1).map(b => {
    const g = tag => (b.match(new RegExp(`<${tag}>([^<\\r\\n]*)`, 'i')) || [])[1]?.trim() || '';
    const dt = g('DTPOSTED');
    return { date: dt.length >= 8 ? `${dt.slice(0, 4)}-${dt.slice(4, 6)}-${dt.slice(6, 8)}` : parseDate('', month), desc: g('MEMO') || g('NAME'), amount: Math.round(parseFloat(g('TRNAMT')) * 100) };
  }).filter(r => r.date && r.desc && Number.isFinite(r.amount));
}
/** Compras devem ficar positivas: se a maioria vier negativa (padrão de OFX/alguns CSV), inverte tudo. */
function normalizeSigns(rows) {
  if (rows.filter(r => r.amount < 0).length > rows.length / 2) rows.forEach(r => { r.amount = -r.amount; });
  return rows.map(r => ({ ...r, include: !(r.amount < 0 && SKIP_INV.test(r.desc)) && !SKIP_INV.test(r.desc) }));
}
async function readStatement(file, month, onProgress) {
  const n = file.name.toLowerCase();
  if (n.endsWith('.ofx')) return normalizeSigns(parseOFX(await readText(file), month));
  if (/\.(csv|txt)$/.test(n)) return normalizeSigns(parseCSV(await readText(file), month));
  if (n.endsWith('.pdf') || file.type === 'application/pdf') { onProgress('Lendo PDF…'); return normalizeSigns(parseInvoiceLines(await pdfToLines(file), month)); }
  if (file.type.startsWith('image/')) return normalizeSigns(parseInvoiceLines(await ocrLines(await compressImage(file, 6e6, 0.9), onProgress), month));
  throw uerr('Formato não suportado. Use PDF, foto, CSV ou OFX.');
}
const RECEIPT_SKIP = /total|troco|dinheiro|cart[aã]o|cr[eé]dito|d[eé]bito|\bpix\b|a pagar|valor pago|tribut|imposto|cpf|cnpj|qtd\.? ?(total|itens)|forma d|desconto|acr[eé]sc|\blei\b|consumidor|ie:|im:/i;
function cleanReceiptDesc(s) {
  return s.replace(/(?:^|\s+)\d+(?:[.,]\d+)?\s*(?:UN|UND|UNID|KG|G|L|LT|ML|PC|PCT|CX)?\s*[xX*]\s*\d+[.,]\d{2}.*$/i, '') // "1 UN X 25,90"
    .replace(/\s+\d+(?:[.,]\d+)?\s*(?:UN|UND|UNID|KG|LT|PC|PCT|CX)\s+\d.*$/i, '') // "1,250 KG 69,90"
    .replace(/^\s*\d{1,4}\s+/, '').replace(/^\d{6,14}\s+/, '').trim();
}
function parseReceiptLines(lines) {
  const out = []; let prev = '';
  for (const raw of lines) {
    const l = raw.replace(/\s+/g, ' ').trim(); if (!l) continue;
    const m = l.match(/^(.*?)\s*(-?\d{1,4}(?:[.,]\d{3})*[.,]\d{2})\s*[A-Z]?$/);
    if (!m) { prev = /[a-zà-ú]{3}/i.test(l) ? l : ''; continue; }
    if (RECEIPT_SKIP.test(l)) { prev = ''; continue; }
    let desc = cleanReceiptDesc(m[1]);
    if (!/[a-zà-ú]{2}/i.test(desc) && prev) desc = cleanReceiptDesc(prev);
    const amount = parseMoney(m[2]);
    if (/[a-zà-ú]{2}/i.test(desc) && amount) out.push({ id: uid(), desc, amount, people: [] });
    prev = '';
  }
  return out;
}

// ============================================================ ícones (SVG de traço único, cor do texto)
const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9v12h14V9"/><path d="M10 21v-6h4v6"/>',
  flow: '<path d="M7 20V4M3 8l4-4 4 4"/><path d="M17 4v16M21 16l-4 4-4-4"/>',
  card: '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19M6.5 15h4"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M21.5 20a6.5 6.5 0 0 0-3.5-5.8"/>',
  sliders: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
  camera: '<path d="M4 7.5h3l1.8-2.5h6.4L17 7.5h3a1 1 0 0 1 1 1V19a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8.5a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.2" r="3.6"/>',
  lock: '<rect x="4.5" y="10.5" width="15" height="10.5" rx="2"/><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5"/>',
  receipt: '<path d="M6 3h12v18l-2.5-1.6L13 21l-2.5-1.6L8 21l-2-1.4z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  upload: '<path d="M12 15V4M7.5 8.5 12 4l4.5 4.5"/><path d="M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>',
  download: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5"/><path d="M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>',
  share: '<circle cx="18" cy="5.5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/><path d="m8.2 10.8 7.6-4.1M8.2 13.2l7.6 4.1"/>',
  copy: '<rect x="8.5" y="8.5" width="12" height="12" rx="2"/><path d="M15.5 8.5V5a1.5 1.5 0 0 0-1.5-1.5H5A1.5 1.5 0 0 0 3.5 5v9A1.5 1.5 0 0 0 5 15.5h3.5"/>',
  send: '<path d="M21 3 10.5 13.5"/><path d="M21 3l-6.5 18-4-7.5-7.5-4z"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  chevL: '<path d="M15 5l-7 7 7 7"/>',
  chevR: '<path d="M9 5l7 7-7 7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="M4.5 12.5 9.5 17.5 19.5 7"/>',
  clip: '<path d="M20.5 11.5 12 20a5 5 0 0 1-7-7l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7L9.7 17.7a1.7 1.7 0 0 1-2.4-2.4l7.4-7.4"/>',
  inbox: '<path d="M3 13.5h5l1.5 2.5h5l1.5-2.5h5"/><path d="M5.5 5h13l2.5 8.5V19a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-5.5z"/>',
  sync: '<path d="M20 11.5A8 8 0 0 0 5.6 7M4 3.5V7.5h4"/><path d="M4 12.5A8 8 0 0 0 18.4 17M20 20.5v-4h-4"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.3-4.3"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>',
  minus: '<path d="M5 12h14"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  repeat: '<path d="M17 2l3 3-3 3"/><path d="M4 11V9a4 4 0 0 1 4-4h12"/><path d="M7 22l-3-3 3-3"/><path d="M20 13v2a4 4 0 0 1-4 4H4"/>',
  filter: '<path d="M3 5h18l-7 8.5V19l-4 2v-7.5z"/>',
  arrowDown: '<path d="M12 5v14M6 13l6 6 6-6"/>',
};
const ic = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;

// ============================================================ diálogos
/** Confirmação/pergunta no estilo do app (substitui confirm/prompt). Resolve true/false, ou o texto digitado/null com `input`. */
function appDialog({ title, msg = '', ok = 'Confirmar', cancel = 'Cancelar', danger = false, input = null }) {
  return new Promise(resolve => {
    const d = $('#confirm'); let val = null;
    d.innerHTML = `<form><div class="db"><h2 class="dlg-title">${esc(title)}</h2>${msg ? `<p class="muted">${esc(msg)}</p>` : ''}
      ${input ? `<input name="v" type="${input.type || 'text'}" ${input.placeholder ? `placeholder="${esc(input.placeholder)}"` : ''} aria-label="${esc(input.label || title)}" autocomplete="off">` : ''}</div>
      <div class="df"><button type="button" class="btn" data-no>${esc(cancel)}</button><button type="submit" class="btn ${danger ? 'danger-solid' : 'primary'}">${esc(ok)}</button></div></form>`;
    const f = $('form', d);
    f.onsubmit = e => { e.preventDefault(); val = input ? f.v.value : true; d.close(); };
    $('[data-no]', d).onclick = () => d.close();
    d.addEventListener('close', () => resolve(val ?? (input ? null : false)), { once: true });
    d.showModal();
    (input ? f.v : danger ? $('[data-no]', d) : $('button[type=submit]', f)).focus();
  });
}
/** Diálogo com várias opções; resolve com a chave escolhida ou null (cancelar/fechar). */
function choose({ title, msg = '', opts }) {
  return new Promise(resolve => {
    const d = $('#confirm'); let val = null;
    d.innerHTML = `<div class="db"><h2 class="dlg-title">${esc(title)}</h2>${msg ? `<p class="muted">${esc(msg)}</p>` : ''}
      <div class="choices">${opts.map(o => `<button type="button" class="btn ${o.cls || ''}" data-k="${esc(o.k)}">${esc(o.label)}</button>`).join('')}
      <button type="button" class="btn ghost" data-k="">Cancelar</button></div></div>`;
    d.onclick = e => { const b = e.target.closest('[data-k]'); if (b) { val = b.dataset.k || null; d.close(); } };
    d.addEventListener('close', () => { d.onclick = null; resolve(val); }, { once: true });
    d.showModal(); $('[data-k]', d).focus();
  });
}
const confirmDel = (what, msg = '') => appDialog({ title: `Excluir ${what}?`, msg, ok: 'Excluir', danger: true });

function openModal({ title, body, wide = false, saveLabel = 'Salvar', onSave, extra = '', onOpen, isDirty }) {
  const d = $('#modal'); d.className = wide ? 'wide' : '';
  d.innerHTML = `<form><div class="dh"><h2>${esc(title)}</h2><button type="button" class="btn icon" data-close aria-label="Fechar">${ic('x')}</button></div>
    <div class="db">${body}</div>
    <div class="df">${extra}<span class="spacer"></span><button type="button" class="btn" data-close>${onSave ? 'Cancelar' : 'Fechar'}</button>${onSave ? `<button type="submit" class="btn primary">${esc(saveLabel)}</button>` : ''}</div></form>`;
  const f = $('form', d);
  f.onsubmit = async e => {
    e.preventDefault();
    const btn = $('button[type=submit]', f); if (btn) btn.disabled = true;
    try { if ((await onSave(f)) !== false) { d.close(); render(); } }
    catch (err) { toast(errMsg(err)); }
    finally { if (btn) btn.disabled = false; }
  };
  const tryClose = async () => {
    if (isDirty?.() && !(await appDialog({ title: 'Descartar alterações?', msg: 'O que você editou nesta janela será perdido.', ok: 'Descartar', cancel: 'Continuar editando', danger: true }))) return;
    d.close();
  };
  $$('[data-close]', d).forEach(b => { b.onclick = tryClose; });
  d.oncancel = e => { if (isDirty?.()) { e.preventDefault(); tryClose(); } };
  if (!d.open) d.showModal();
  onOpen?.(d, f);
  return d;
}
/** Marca o campo como inválido, mostra a mensagem logo abaixo dele e leva o foco até lá. Retorna false (para onSave). */
function fieldErr(input, msg) {
  const box = input.closest('label.f, td, .lc') || input.parentElement;
  let e = $('.ferr', box);
  if (!e) { e = Object.assign(document.createElement('small'), { className: 'ferr' }); box.append(e); }
  e.textContent = msg; input.id ||= 'f' + uid().slice(0, 8); e.id = input.id + '-err';
  input.setAttribute('aria-invalid', 'true'); input.setAttribute('aria-describedby', e.id);
  input.addEventListener('input', () => { input.removeAttribute('aria-invalid'); e.remove(); }, { once: true });
  input.focus(); return false;
}
const askPassword = msg => appDialog({ title: 'Senha', msg, input: { type: 'password', label: 'Senha' }, ok: 'Continuar' });
const options = (arr, sel, label = x => x.name, empty) =>
  (empty != null ? `<option value="">${esc(empty)}</option>` : '') + arr.map(x => `<option value="${esc(x.id)}" ${x.id === sel ? 'selected' : ''}>${esc(label(x))}</option>`).join('');
const people = () => list('person').sort((a, b) => (a.id === 'me' ? -1 : b.id === 'me' ? 1 : a.name.localeCompare(b.name)));
const others = () => people().filter(p => p.id !== 'me');
const cards = () => list('account').filter(a => a.kind === 'card').sort((a, b) => a.name.localeCompare(b.name));
const chipsHtml = (sel, attrs) => people().map(p => `<button type="button" class="chip" aria-pressed="${sel.includes(p.id)}" ${attrs(p)}>${esc(p.name)}</button>`).join('');
function togglePerson(arr, pid) { const s = new Set(arr || []); s.has(pid) ? s.delete(pid) : s.add(pid); return [...s]; }
/** Campo de arquivo com botão em português e área para arrastar (no PC). O input fica visualmente oculto mas alcançável pelo teclado. */
const fileField = (label, accept, name = 'file') => `<div class="f"><span class="flabel">${esc(label)}</span>
  <label class="drop">${ic('upload')}<span data-fname>Escolher arquivo <span class="desk">ou arrastar aqui</span></span><input type="file" class="vh" name="${name}" accept="${accept}"></label></div>`;
function bindDrop(root) {
  $$('label.drop', root).forEach(l => {
    const inp = $('input', l), nm = $('[data-fname]', l);
    inp.addEventListener('change', () => { if (inp.files[0]) nm.textContent = inp.files[0].name; });
    l.ondragover = e => { e.preventDefault(); l.classList.add('over'); };
    l.ondragleave = () => l.classList.remove('over');
    l.ondrop = e => { e.preventDefault(); l.classList.remove('over'); if (e.dataTransfer.files.length) { inp.files = e.dataTransfer.files; inp.dispatchEvent(new Event('change')); } };
  });
}

// ============================================================ renderização
/** Re-renderiza mantendo o foco no mesmo controle (teclado/leitor de tela não voltam ao topo). */
const focusKey = el => (el?.dataset ? ['act', 'id', 'p', 'lp', 'rest', 'k', 'item'].map(k => el.dataset[k] || '').join('|') + '|' + (el.closest?.('[data-i]')?.dataset.i || '') + '|' + (el.name || '') : '');
function keepFocus(root, fn) {
  const a = document.activeElement, k = a && a !== root && root.contains(a) ? focusKey(a) : '';
  fn();
  if (k.replace(/\|/g, '')) $$('button,input,select,textarea,a[href]', root).find(e => focusKey(e) === k)?.focus({ preventScroll: true });
}
/** Valores marcados com data-bump pulsam quando mudam (ex.: total da Ana ao atribuir uma compra); barras data-grow deslizam. */
function view(html) {
  const root = $('#view'), same = root.dataset.v === location.hash && !ui.noBump;
  const prev = new Map($$('[data-bump]', root).map(e => [e.dataset.bump, e.textContent]));
  const grow = new Map($$('[data-grow]', root).map(e => [e.dataset.grow, e.style.width]));
  keepFocus(root, () => { root.innerHTML = html; });
  if (same) {
    $$('[data-bump]', root).forEach(e => { if (prev.get(e.dataset.bump) !== e.textContent) e.classList.add('bump'); });
    $$('[data-grow]', root).forEach(e => {
      const from = grow.get(e.dataset.grow), to = e.style.width;
      if (from && from !== to) { e.style.width = from; requestAnimationFrame(() => requestAnimationFrame(() => { e.style.width = to; })); }
    });
  }
  root.dataset.v = location.hash; ui.noBump = false;
}
const monthBar = () => `<div class="monthbar"><button class="btn icon" data-act="month" data-d="-1" aria-label="Mês anterior">${ic('chevL')}</button>
  <h1 class="mtitle">${esc(monthLabel(ui.month))}</h1><button class="btn icon" data-act="month" data-d="1" aria-label="Próximo mês">${ic('chevR')}</button>
  ${ui.month !== today().slice(0, 7) ? '<button class="btn sm" data-act="month" data-d="0">Hoje</button>' : ''}</div>`;
const stat = (label, value, cls = '', key = '') => `<div class="stat"><div class="label">${esc(label)}</div><div class="value ${cls}" ${key ? `data-bump="${esc(key)}"` : ''}>${value}</div></div>`;
const money = (c, cls = '') => `<span class="num ${c ? cls : 'zero'}">${fmt(c)}</span>`;
const isLate = (due, paid) => !paid && !!due && due < today();
const dueText = (due, paid, word = 'vence') => paid ? '<span class="badge ok">pago</span>'
  : isLate(due) ? `<span class="late">venceu ${fmtDate(due)}</span>` : `${word} ${fmtDate(due)}`;
const dayDiff = (a, b) => Math.abs((new Date(a) - new Date(b)) / 864e5);
/** Cupom da caixa de entrada que corresponde a uma compra: mesmo valor e até 3 dias de diferença. */
const capMatch = (it, caps) => caps.find(c => c.amount && c.amount === it.amount && dayDiff(c.date, it.date) <= 3);
const thumbCache = new Map();
function loadThumbs() {
  $$('img[data-thumb]').forEach(async img => {
    const id = img.dataset.thumb; if (!id) { img.classList.add('none'); return; }
    if (!thumbCache.has(id)) thumbCache.set(id, DB.getFile(id).then(f => f?.data || '').catch(() => ''));
    const src = await thumbCache.get(id);
    if (isImageUrl(src)) img.src = src; else img.classList.add('none');
  });
}

function setupCard() {
  const steps = [[cards().length, 'Cadastre seus cartões de crédito (quantos tiver; depois, mais em Ajustes)', 'newAccount', 'Cadastrar cartão'],
    [others().length, 'Cadastre quem compra nos seus cartões', 'newPerson', 'Cadastrar pessoa'],
    [list('invoice').length, 'Importe a primeira fatura (PDF, foto, CSV ou OFX)', 'importInvoice', 'Importar fatura']];
  if (steps.every(s => s[0])) return '';
  return `<section class="card setup"><h2>Primeiros passos</h2><ol class="steps">${steps.map(([done, t, act, lbl]) =>
    `<li class="${done ? 'done' : ''}"><span class="mark">${done ? ic('check') : ''}</span><span class="main">${t}</span>${done ? '' : `<button class="btn sm" data-act="${act}">${lbl}</button>`}</li>`).join('')}</ol></section>`;
}
function inboxCard(caps) {
  return `<section class="card inbox"><div class="row between"><h2>${ic('inbox')}Cupons para conferir</h2><span class="badge">${caps.length}</span></div>
    <p class="small muted">Ao importar a fatura, o cupom com o mesmo valor e data próxima é vinculado sozinho à compra. Os demais você vincula aqui.</p>
    <ul class="list">${caps.slice().sort((a, b) => b.date.localeCompare(a.date)).map(c => `<li>
      <img class="thumb" data-thumb="${esc(c.fileId || '')}" alt="">
      <div class="main"><div class="title">${esc(c.desc || 'Cupom')}</div><div class="small muted">${fmtDate(c.date)}${c.amount ? ' · ' + fmt(c.amount) : ' · sem valor'}</div></div>
      <button class="btn sm" data-act="capEdit" data-id="${esc(c.id)}">Abrir</button><button class="btn sm primary" data-act="capLink" data-id="${esc(c.id)}">Vincular</button></li>`).join('')}</ul></section>`;
}
function itemRow(it, caps) {
  const nLines = it.receipt?.lines?.length || 0, sel = assignedPeople(it), hasFile = !!it.receipt?.fileId;
  const match = !hasFile && it.amount > 0 && capMatch(it, caps);
  return `<div class="item-row ${sel.length ? '' : 'todo'}"><span class="small muted day">${fmtDay(it.date)}</span>
    <button type="button" class="desc" data-act="editItem" data-id="${esc(it.id)}">${esc(it.desc)}</button>
    <span class="num ${it.amount < 0 ? 'in' : ''}">${fmt(it.amount)}</span>
    <button class="btn sm rc ${hasFile || nLines ? 'on' : ''}" data-act="receipt" data-id="${esc(it.id)}" aria-label="Cupom e divisão de ${esc(it.desc)}">${ic('receipt')}<span>${nLines ? `${nLines} itens` : hasFile ? 'Cupom' : 'Dividir'}</span></button>
    <div class="chips">${sel.length ? '' : '<span class="todo-tag">a atribuir</span>'}${nLines ? '<span class="small muted">Restante:</span>' : ''}${chipsHtml(sel, p => `data-act="itemPerson" data-id="${esc(it.id)}" data-p="${esc(p.id)}"`)}</div>
    ${match ? `<div class="suggest">${ic('camera')}<span>Cupom de ${fmtDay(match.date)}${match.desc ? ` (${esc(match.desc)})` : ''} tem o mesmo valor.</span><button class="btn sm" data-act="capAttach" data-id="${esc(match.id)}" data-item="${esc(it.id)}">Vincular</button></div>` : ''}</div>`;
}

const F0 = { q: '', kind: 'all', status: 'all', cat: '', acc: '' };
ui.f = { ...F0 };
const norm = t => (t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
/** Lista de Lançamentos: redesenha só os resultados (a busca não perde o foco). */
function drawTx() {
  const f = ui.f, q = norm(f.q.trim()), out = $('#txOut'); if (!out) return;
  const qNum = parseMoney(f.q.trim());
  let txs = list('tx').filter(x => q ? (norm(x.desc).includes(q) || norm(get(x.categoryId)?.name).includes(q) || norm(x.note).includes(q) || (qNum && x.amount === qNum)) : x.date?.startsWith(ui.month));
  if (f.kind !== 'all') txs = txs.filter(x => x.kind === f.kind);
  if (f.status === 'open') txs = txs.filter(x => !x.paid); else if (f.status === 'paid') txs = txs.filter(x => x.paid);
  if (f.cat) txs = txs.filter(x => f.cat === 'none' ? !x.categoryId : x.categoryId === f.cat);
  if (f.acc) txs = txs.filter(x => x.accountId === f.acc);
  txs.sort((a, b) => q ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date) || a.desc.localeCompare(b.desc));
  const chip = (k, v, label) => `<button type="button" class="chip" data-act="setF" data-k="${k}" data-v="${v}" aria-pressed="${f[k] === v}">${label}</button>`;
  const active = f.kind !== 'all' || f.status !== 'all' || f.cat || f.acc || q;
  $('#fChips').innerHTML = chip('kind', 'out', 'Despesas') + chip('kind', 'in', 'Receitas') + chip('status', 'open', 'Em aberto') + chip('status', 'paid', 'Pagos')
    + (active ? `<button type="button" class="chip clear" data-act="clearF">${ic('x')}Limpar</button>` : '');
  const inc = sum(txs.filter(x => x.kind === 'in')), exp = sum(txs.filter(x => x.kind === 'out')), open = sum(txs.filter(x => x.kind === 'out' && !x.paid));
  const row = x => `<li class="clickable" data-act="editTx" data-id="${esc(x.id)}">
    <label class="hit" data-act="hit"><input type="checkbox" ${x.paid ? 'checked' : ''} data-act="togglePaid" data-id="${esc(x.id)}" aria-label="${x.kind === 'in' ? 'Recebido' : 'Pago'}: ${esc(x.desc)}"></label>
    <div class="main"><div class="title">${esc(x.desc)}${seriesOf(x) ? ` <span class="rep-ic" title="${esc(seriesInfo(x))}">${ic('repeat')}</span>` : ''}</div><div class="small muted">${x.paid ? fmtDate(x.date) : dueText(x.date, false, x.kind === 'in' ? 'previsto' : 'vence')} · ${esc(get(x.categoryId)?.name || 'Sem categoria')}${x.accountId ? ' · ' + esc(get(x.accountId)?.name || '') : ''}</div></div>
    <span class="num ${x.kind === 'in' ? 'in' : ''}">${x.kind === 'in' ? '+' : '−'}${fmt(x.amount)}</span><span class="chev" aria-hidden="true">${ic('chevR')}</span></li>`;
  let body = '';
  if (q) { // busca: agrupa por mês
    const g = new Map(); txs.forEach(x => { const m = x.date.slice(0, 7); g.set(m, [...(g.get(m) || []), x]); });
    body = [...g].map(([m, xs]) => `<h3 class="mhead">${esc(monthLabel(m))}</h3><ul class="list">${xs.map(row).join('')}</ul>`).join('');
  } else body = txs.length ? `<ul class="list">${txs.map(row).join('')}</ul>` : '';
  out.innerHTML = `<div class="grid">${stat('Receitas', money(inc, 'in'))}${stat('Despesas', money(exp))}${stat('Ainda a pagar', money(open, 'warn'))}</div>
    <section class="card">${q || active ? `<p class="small muted rcount">${txs.length} ${txs.length === 1 ? 'lançamento' : 'lançamentos'}${q ? (txs.length === 1 ? ' encontrado' : ' encontrados') + ' em todos os meses' : ' com estes filtros'}</p>` : ''}
    ${body || `<div class="empty">${q || active ? 'Nada encontrado. Tente outra palavra ou limpe os filtros.' : 'Nenhum lançamento neste mês. Toque em + para adicionar.'}</div>`}</section>`;
}

// ============================================================ relatórios
const barsHTML = (rows, total, cls = '') => rows.length ? `<ul class="hbars ${cls}">${rows.map(r => {
  const pct = total ? Math.round(r.v * 100 / total) : 0, w = rows[0].v ? Math.max(2, r.v * 100 / rows[0].v) : 0;
  return `<li tabindex="0" data-tip="${esc(r.label)}: ${esc(fmt(r.v))} (${pct}%)"><span class="hl">${esc(r.label)}</span>
    <span class="track"><span class="fill" style="width:${w.toFixed(1)}%"></span></span><span class="hv num">${fmt(r.v)}<small>${pct}%</small></span></li>`; }).join('')}</ul>` : '<div class="empty">Sem dados neste mês.</div>';
const tableHTML = (head, rows) => `<details class="tview"><summary>Ver tabela</summary><table class="dtable"><thead><tr>${head.map((h, i) => `<th ${i ? 'class="num"' : ''}>${esc(h)}</th>`).join('')}</tr></thead>
  <tbody>${rows.map(r => `<tr>${r.map((c, i) => `<td ${i ? 'class="num"' : ''}>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></details>`;
/** Totais de caixa de um mês: mesma conta do Resumo (fatura inteira sai; o que o pessoal paga entra). */
function monthCash(m) {
  const txs = list('tx').filter(x => x.date?.startsWith(m));
  const got = sum(list('payment').filter(p => p.date?.startsWith(m)));
  const fat = sum(list('invoice').filter(i => i.month === m), i => invoiceTotals(i).total);
  return { inc: sum(txs.filter(x => x.kind === 'in')) + got, out: sum(txs.filter(x => x.kind === 'out')) + fat };
}

const views = {
  resumo() {
    const m = ui.month, inM = list('tx').filter(x => x.date?.startsWith(m));
    const rec = sum(inM.filter(x => x.kind === 'in')), desp = sum(inM.filter(x => x.kind === 'out'));
    let fat = 0, myFat = 0;
    for (const inv of list('invoice').filter(i => i.month === m)) { const t = invoiceTotals(inv); fat += t.total; myFat += t.by.get('me') || 0; }
    // Visão de caixa: a fatura sai inteira (você paga o cartão); o que o pessoal paga entra quando é registrado.
    const got = sum(list('payment').filter(p => p.date?.startsWith(m)));
    const res = rec + got - desp - fat;
    const bal = others().map(p => ({ p, b: personSummary(p.id).balance })).filter(x => x.b);
    const toGet = sum(bal.filter(x => x.b > 0), x => x.b);
    const fc = res + toGet;
    const pend = payables(), late = pend.filter(x => isLate(x.due)), caps = list('capture');
    const toRecv = list('tx').filter(x => x.kind === 'in' && !x.paid).sort((a, b) => a.date.localeCompare(b.date));
    const payRow = x => `<li class="clickable" data-act="openPay" data-kind="${x.kind}" data-id="${esc(x.id)}" title="Toque para editar ou excluir">
      <div class="main"><div class="title">${esc(x.desc)}</div><div class="small muted">${dueText(x.due)}</div></div>
      <span class="num">${fmt(x.amount)}</span><button class="btn sm" data-act="pay" data-id="${esc(x.id)}">${ic('check')}Marcar pago</button><span class="chev" aria-hidden="true">${ic('chevR')}</span></li>`;
    view(`${setupCard()}${monthBar()}
      <section class="card hero"><div class="label">Em mãos no mês</div>
        <div class="big num ${res < 0 ? 'out' : res > 0 ? 'in' : 'zero'}" data-bump="res">${fmt(res)}</div>
        <a class="hero-link" href="#relatorios">${ic('chart')}Relatórios</a>
        <div class="forecast">Previsão com o que te devem: <b class="num ${fc < 0 ? 'out' : 'recv'}" data-bump="fc">${fmt(fc)}</b>
          ${toGet ? `<span class="small muted">(+ ${fmt(toGet)} a receber de pessoas)</span>` : ''}</div>
        <dl class="hero-row">
          <div><dt>Receitas</dt><dd>${money(rec)}</dd></div>
          <div><dt>Recebido de pessoas</dt><dd>${money(got, 'recv')}</dd></div>
          <div><dt>Despesas</dt><dd>${money(desp)}</dd></div>
          <div><dt>Faturas (total)</dt><dd>${money(fat)}${fat !== myFat ? `<span class="sub">minha parte ${fmt(myFat)}</span>` : ''}</dd></div>
        </dl></section>
      ${caps.length ? inboxCard(caps) : ''}
      <section class="card"><div class="row between"><h2>Em aberto <span class="muted small">· todos os meses</span></h2>
        ${late.length ? `<span class="late small">${late.length} atrasada${late.length > 1 ? 's' : ''} · ${fmt(sum(late))}</span>` : ''}</div>
        ${pend.length ? `<ul class="list">${pend.map(payRow).join('')}</ul>` : '<div class="empty">Nada em aberto.</div>'}</section>
      ${toRecv.length ? `<section class="card"><h2>Receitas a receber</h2><ul class="list">${toRecv.map(x => `<li class="clickable" data-act="editTx" data-id="${esc(x.id)}"><div class="main"><div class="title">${esc(x.desc)}</div><div class="small muted">previsto ${fmtDate(x.date)}</div></div>
        <span class="num in">${fmt(x.amount)}</span><button class="btn sm" data-act="pay" data-id="${esc(x.id)}">${ic('check')}Recebido</button></li>`).join('')}</ul></section>` : ''}
      ${bal.length ? `<section class="card"><h2>Pessoas</h2><ul class="list">${bal.map(x => `<li class="clickable" data-act="go" data-href="#pessoa/${esc(x.p.id)}">
        <div class="main title">${esc(x.p.name)}</div><span class="num ${x.b > 0 ? 'recv' : 'muted'}">${x.b > 0 ? fmt(x.b) : 'crédito ' + fmt(-x.b)}</span>${ic('chevR')}</li>`).join('')}</ul></section>` : ''}`);
  },

  lancamentos() {
    view(`${monthBar()}
      <div class="row actions"><button class="btn primary" data-act="newTx" data-kind="spend">${ic('plus')}Gasto</button>
        <button class="btn" data-act="newTx" data-kind="bill">${ic('plus')}Conta a pagar</button><button class="btn" data-act="newTx" data-kind="in">${ic('plus')}Receita</button></div>
      <div class="searchbar"><label class="search">${ic('search')}<input type="search" id="txq" placeholder="Buscar em todos os meses (ex.: luz, mercado, 150)" value="${esc(ui.f.q)}" aria-label="Buscar lançamentos"></label>
        <button class="btn icon ${ui.fOpen ? 'on' : ''}" id="fBtn" aria-expanded="${!!ui.fOpen}" aria-controls="fPanel" aria-label="Filtros">${ic('filter')}</button></div>
      <div id="fPanel" class="card fpanel ${ui.fOpen ? '' : 'hidden'}">
        ${field('Categoria', `<select data-fk="cat"><option value="">Todas</option>${options(list('category').sort((a, b) => a.name.localeCompare(b.name)), ui.f.cat)}<option value="none" ${ui.f.cat === 'none' ? 'selected' : ''}>Sem categoria</option></select>`)}
        ${field('Conta / cartão', `<select data-fk="acc"><option value="">Todas</option>${options(list('account').sort((a, b) => a.name.localeCompare(b.name)), ui.f.acc)}</select>`)}
      </div>
      <div class="chips fchips" id="fChips"></div>
      <div id="txOut"></div>`);
    const q = $('#txq');
    q.oninput = () => { ui.f.q = q.value; drawTx(); };
    $('#fBtn').onclick = () => { ui.fOpen = !ui.fOpen; $('#fPanel').classList.toggle('hidden', !ui.fOpen); $('#fBtn').classList.toggle('on', ui.fOpen); $('#fBtn').setAttribute('aria-expanded', ui.fOpen); };
    $$('[data-fk]').forEach(sel => sel.onchange = () => { ui.f[sel.dataset.fk] = sel.value; drawTx(); });
    drawTx();
  },

  relatorios() {
    const m = ui.month, txs = list('tx').filter(x => x.date?.startsWith(m) && x.kind === 'out');
    const invs = list('invoice').filter(i => i.month === m), tots = invs.map(invoiceTotals);
    // 1) gastos por categoria (+ cartões, minha parte)
    const byCat = new Map(); txs.forEach(x => { const k = get(x.categoryId)?.name || 'Sem categoria'; byCat.set(k, (byCat.get(k) || 0) + x.amount); });
    const myCards = sum(tots, t => t.by.get('me') || 0); if (myCards) byCat.set('Cartões (minha parte)', myCards);
    let cats = [...byCat].map(([label, v]) => ({ label, v })).filter(r => r.v > 0).sort((a, b) => b.v - a.v);
    if (cats.length > 8) { const rest = cats.slice(7); cats = [...cats.slice(0, 7), { label: `Outras (${rest.length})`, v: sum(rest, r => r.v) }]; }
    const catTot = sum(cats, r => r.v);
    // 2) últimos 6 meses
    const months = Array.from({ length: 6 }, (_, i) => addMonths(m, i - 5)), cash = months.map(monthCash);
    const max = Math.max(1, ...cash.flatMap(c => [c.inc, c.out]));
    const short = ym => new Date(+ym.slice(0, 4), +ym.slice(5) - 1, 1).toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
    // 3) cartões por pessoa
    const byP = new Map(); tots.forEach(t => t.by.forEach((v, p) => byP.set(p, (byP.get(p) || 0) + v)));
    const ppl = [...byP].map(([p, v]) => ({ label: get(p)?.name || '?', v })).filter(r => r.v > 0).sort((a, b) => b.v - a.v);
    const cardTot = sum(ppl, r => r.v);
    // 4) maiores gastos do mês
    const big = [...txs.map(x => ({ d: x.date, desc: x.desc, v: x.amount, where: get(x.categoryId)?.name || '' })),
      ...invs.flatMap(i => itemsOf(i.id).map(it => ({ d: it.date, desc: it.desc, v: it.amount, where: get(i.cardId)?.name || 'Cartão' })))].sort((a, b) => b.v - a.v).slice(0, 5);
    view(`<div class="row between head"><h1>Relatórios</h1></div>${monthBar()}
      <section class="card"><div class="row between"><h2>Para onde foi o dinheiro</h2><span class="small muted num">${fmt(catTot)}</span></div>
        <p class="small muted">Despesas do mês por categoria. Compras no cartão entram pela sua parte.</p>
        ${barsHTML(cats, catTot)}${cats.length ? tableHTML(['Categoria', 'Valor', '%'], cats.map(r => [r.label, fmt(r.v), Math.round(r.v * 100 / (catTot || 1)) + '%'])) : ''}</section>
      <section class="card"><div class="row between"><h2>Entradas x saídas</h2><span class="small muted">últimos 6 meses</span></div>
        <div class="legend"><span><i class="sw s-in"></i>Entradas</span><span><i class="sw s-out"></i>Saídas</span></div>
        <div class="cols" role="img" aria-label="Entradas e saídas dos últimos 6 meses; detalhes na tabela abaixo">
          ${months.map((ym, i) => { const c = cash[i], bal = c.inc - c.out; return `<div class="col ${ym === m ? 'cur' : ''}" tabindex="0"
            data-tip="${esc(monthLabel(ym))}: entradas ${esc(fmt(c.inc))} · saídas ${esc(fmt(c.out))} · saldo ${esc(fmt(bal))}">
            <div class="pair"><span class="b s-in" style="height:${(c.inc * 100 / max).toFixed(1)}%"></span><span class="b s-out" style="height:${(c.out * 100 / max).toFixed(1)}%"></span></div>
            <span class="cl">${esc(short(ym))}</span><span class="cb num ${bal < 0 ? 'out' : ''}">${bal < 0 ? '−' : '+'}${esc(fmt(Math.abs(bal)).replace('R$', '').trim())}</span></div>`; }).join('')}
        </div><p class="small muted">Embaixo de cada mês: o saldo (entradas − saídas). Saídas contam as faturas inteiras.</p>
        ${tableHTML(['Mês', 'Entradas', 'Saídas', 'Saldo'], months.map((ym, i) => [monthLabel(ym), fmt(cash[i].inc), fmt(cash[i].out), fmt(cash[i].inc - cash[i].out)]))}</section>
      <section class="card"><div class="row between"><h2>Quem usou os cartões</h2><span class="small muted num">${fmt(cardTot)}</span></div>
        <p class="small muted">Faturas de ${esc(monthLabel(m))}, somando todos os cartões.</p>
        ${barsHTML(ppl, cardTot, 'alt')}${ppl.length ? tableHTML(['Pessoa', 'Valor', '%'], ppl.map(r => [r.label, fmt(r.v), Math.round(r.v * 100 / (cardTot || 1)) + '%'])) : ''}</section>
      <section class="card"><h2>Maiores gastos do mês</h2>${big.length ? `<ul class="list">${big.map(b => `<li><div class="main"><div class="title">${esc(b.desc)}</div>
        <div class="small muted">${fmtDate(b.d)}${b.where ? ' · ' + esc(b.where) : ''}</div></div><span class="num">${fmt(b.v)}</span></li>`).join('')}</ul>` : '<div class="empty">Sem gastos neste mês.</div>'}</section>`);
  },

  faturas() {
    const invs = invoicesSorted().reverse(), caps = list('capture');
    view(`<div class="row between head"><h1>Faturas de cartão</h1>
        <div class="row"><button class="btn primary" data-act="importInvoice">${ic('upload')}Importar fatura</button><button class="btn" data-act="newInvoice">${ic('plus')}Fatura manual</button></div></div>
      ${caps.length ? inboxCard(caps) : ''}
      <section class="card">${invs.length ? `<ul class="list">${invs.map(inv => {
        const t = invoiceTotals(inv), mine = t.by.get('me') || 0, todo = itemsOf(inv.id).filter(i => !isAssigned(i)).length;
        return `<li class="clickable" data-act="go" data-href="#fatura/${esc(inv.id)}"><div class="main"><div class="title">${esc(invoiceName(inv))}</div>
          <div class="small muted">${dueText(inv.due, inv.paid)}${todo ? ` · <span class="todo-tag">${todo} a atribuir</span>` : ''}</div>
          <div class="small muted">minha parte ${fmt(mine)} · outros ${fmt(t.total - mine)}</div></div>
          <span class="num">${fmt(t.total)}</span>${ic('chevR')}</li>`;
      }).join('')}</ul>` : `<div class="empty"><p>Nenhuma fatura ainda.</p><button class="btn primary" data-act="importInvoice">${ic('upload')}Importar a primeira fatura</button></div>`}</section>`);
  },

  fatura(id) {
    const inv = get(id); if (!inv) { location.hash = '#faturas'; return; }
    const t = invoiceTotals(inv), all = itemsOf(id), todo = all.filter(i => !isAssigned(i)), caps = list('capture');
    const items = ui.onlyTodo && todo.length ? todo : all;
    const justDone = (ui.todoPrev?.[id] || 0) > 0 && !todo.length; ui.todoPrev = { ...ui.todoPrev, [id]: todo.length };
    const pct = all.length ? Math.round((all.length - todo.length) / all.length * 100) : 0;
    view(`<a href="#faturas" class="back">${ic('chevL')}Faturas</a>
      <div class="row between head"><div><h1>${esc(invoiceName(inv))}</h1><div class="muted small">${dueText(inv.due, inv.paid)}</div></div>
        <div class="row"><button class="btn" data-act="importInvoice" data-id="${esc(id)}">${ic('upload')}Importar itens</button>
        <button class="btn" data-act="newItem" data-id="${esc(id)}">${ic('plus')}Item</button><button class="btn" data-act="editInvoice" data-id="${esc(id)}">Editar</button></div></div>
      <div class="grid">${stat('Total', fmt(t.total), '', 'tot')}${people().filter(p => t.by.get(p.id)).map(p => p.id === 'me' ? stat(p.name, fmt(t.by.get(p.id)), '', 'p-me')
        : `<a class="stat link" href="#pessoa/${esc(p.id)}"><div class="label">${esc(p.name)}${ic('chevR')}</div><div class="value recv" data-bump="p-${esc(p.id)}">${fmt(t.by.get(p.id))}</div></a>`).join('')}</div>
      <section class="card">
        ${all.length ? `<div class="assign-head">${todo.length ? `<div><b>${all.length - todo.length} de ${all.length}</b> compras atribuídas</div>`
          : `<div class="done-msg ${justDone ? 'celebrate' : ''}">${ic('check')}Todas as compras atribuídas${others().some(p => t.by.get(p.id)) ? ' · pronto para cobrar' : ''}</div>`}
          <div class="bar" aria-hidden="true"><span data-grow="bar-${esc(id)}" style="width:${pct}%"></span></div>
          ${todo.length ? `<div class="bulk"><label class="check"><input type="checkbox" data-act="onlyTodo" ${ui.onlyTodo ? 'checked' : ''}> Mostrar só as que faltam</label>
            <div class="row"><span class="small muted">Atribuir as ${todo.length} que faltam a:</span><div class="chips">${people().map(p => `<button type="button" class="chip" data-act="bulkAssign" data-id="${esc(id)}" data-p="${esc(p.id)}">${esc(p.name)}</button>`).join('')}</div></div></div>`
          : ''}</div>` : ''}
        ${items.length ? items.map(it => itemRow(it, caps)).join('') : '<div class="empty">Sem compras. Importe a fatura ou adicione um item.</div>'}</section>`);
  },

  cobrancas() {
    const rows = others().map(p => ({ p, s: personSummary(p.id) }));
    view(`<div class="row between head"><h1>Cobranças</h1><div class="row">${rows.length ? `<button class="btn" data-act="newDebt">${ic('plus')}Cobrança avulsa</button>` : ''}<button class="btn primary" data-act="newPerson">${ic('plus')}Pessoa</button></div></div>
      <section class="card">${rows.length ? `<ul class="list">${rows.map(({ p, s }) => `<li class="clickable" data-act="go" data-href="#pessoa/${esc(p.id)}">
        <div class="main"><div class="title">${esc(p.name)}</div><div class="small muted">devido ${fmt(s.owed)} · recebido ${fmt(s.paid)}${p.lastCharge ? ` · cobrado em ${fmtDate(p.lastCharge)}` : ''}</div></div>
        <span class="num ${s.balance > 0 ? 'recv' : 'muted'}">${s.balance > 0 ? fmt(s.balance) : s.balance < 0 ? 'crédito ' + fmt(-s.balance) : 'em dia'}</span>${ic('chevR')}</li>`).join('')}</ul>`
        : `<div class="empty"><p>Cadastre as pessoas que compram nos seus cartões.</p><button class="btn primary" data-act="newPerson">${ic('plus')}Cadastrar pessoa</button></div>`}</section>`);
  },

  pessoa(id) {
    const p = get(id); if (!p || id === 'me') { location.hash = '#cobrancas'; return; }
    const s = personSummary(id);
    view(`<a href="#cobrancas" class="back">${ic('chevL')}Cobranças</a>
      <div class="row between head"><div><h1>${esc(p.name)}</h1>${p.lastCharge ? `<div class="small muted">cobrado em ${fmtDate(p.lastCharge)}</div>` : ''}</div>
        <div class="row"><button class="btn primary" data-act="charge" data-id="${esc(id)}">${ic('send')}Enviar cobrança</button>
        <button class="btn" data-act="newDebt" data-id="${esc(id)}">${ic('plus')}Cobrança avulsa</button>
        <button class="btn" data-act="newPayment" data-id="${esc(id)}">${ic('arrowDown')}Pagamento recebido</button><button class="btn" data-act="editPerson" data-id="${esc(id)}">Editar</button></div></div>
      <div class="grid">${stat('Total devido', fmt(s.owed))}${stat('Recebido', fmt(s.paid))}${stat(s.balance < 0 ? 'Crédito dela(e)' : 'A receber', fmt(Math.abs(s.balance)), s.balance > 0 ? 'recv' : 'zero', 'bal')}</div>
      ${s.perInv.slice().reverse().map(x => `<section class="card"><div class="row between"><h2><a href="#fatura/${esc(x.inv.id)}">${esc(invoiceName(x.inv))}</a></h2>
          <span class="small">${fmt(x.s)}${x.paid ? ` · recebido ${fmt(x.paid)}` : ''} ${x.paid >= x.s ? '<span class="badge ok">quitado</span>' : ''}</span></div>
        <ul class="list">${x.lines.map(({ it, v }) => `<li><span class="day">${fmtDay(it.date)}</span><div class="main">${esc(it.desc)}
          ${personReceiptLines(it, id).length ? `<div class="small muted">${esc(personReceiptLines(it, id).join(', '))}</div>` : ''}</div><span class="num">${fmt(v)}</span></li>`).join('')}</ul></section>`).join('')}
      ${s.avulsas ? `<section class="card"><div class="row between"><h2>Cobranças avulsas</h2>
          <span class="small">${fmt(s.avulsas.s)}${s.avulsas.paid ? ` · recebido ${fmt(s.avulsas.paid)}` : ''} ${s.avulsas.paid >= s.avulsas.s ? '<span class="badge ok">quitado</span>' : ''}</span></div>
        <ul class="list">${s.avulsas.debts.map(d => `<li class="clickable" data-act="editDebt" data-id="${esc(d.id)}"><span class="day">${fmtDay(d.date)}</span>
          <div class="main title">${esc(d.desc)}</div><span class="num">${fmt(d.amount)}</span>${ic('chevR')}</li>`).join('')}</ul></section>` : ''}
      <section class="card"><h2>Pagamentos recebidos</h2>${s.pays.length ? `<ul class="list">${s.pays.sort((a, b) => b.date.localeCompare(a.date)).map(pay => `<li>
        <div class="main"><div class="title">${fmt(pay.amount)}</div><div class="small muted">${fmtDate(pay.date)} · ${esc(payRefName(pay.invoiceId))}${pay.note ? ' · ' + esc(pay.note) : ''}</div></div>
        <button class="btn sm danger" data-act="delPayment" data-id="${esc(pay.id)}">Excluir</button></li>`).join('')}</ul>` : '<div class="empty">Nenhum pagamento ainda.</div>'}</section>`);
  },

  ajustes() {
    const accs = list('account').sort((a, b) => a.name.localeCompare(b.name));
    const cats = list('category').sort((a, b) => a.name.localeCompare(b.name));
    const ago = k => { const v = +localStorage.getItem(k); return v ? new Date(v).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'nunca'; };
    const n = dirty(), me = get('me');
    view(`<h1>Ajustes</h1>
      <section class="card"><h2>${ic('sync')}Sincronização</h2>
        <p class="small muted measure">Para levar as alterações de um aparelho ao outro: <b>exporte</b> aqui, envie o arquivo (WhatsApp, e-mail, cabo, pasta do Drive…) e no outro aparelho use <b>Importar e mesclar</b>. Nada é perdido: cada registro fica com a versão mais recente. O arquivo vai criptografado com a sua senha.</p>
        <p class="sync-state ${n ? 'pending' : ''}">${n ? `<b>${n} alteraç${n > 1 ? 'ões' : 'ão'}</b> ainda não ${n > 1 ? 'foram exportadas' : 'foi exportada'} deste aparelho.` : 'Tudo exportado deste aparelho.'}</p>
        <label class="f"><span>Nome deste aparelho</span><input type="text" id="devName" value="${esc(deviceName())}"></label>
        <label class="check"><input type="checkbox" id="syncFiles" checked> Incluir fotos dos cupons (arquivo maior)</label>
        <div class="row"><button class="btn primary" data-act="export" data-mode="download">${ic('download')}Exportar arquivo</button>
          ${navigator.canShare ? `<button class="btn" data-act="export" data-mode="share">${ic('share')}Compartilhar arquivo</button>` : ''}
          <label class="btn">${ic('upload')}Importar e mesclar<input type="file" id="importFile" class="vh" accept=".json,.txt,application/json,text/plain"></label></div>
        <p class="small muted">Última exportação: ${ago('carteira.lastExport')} · Última importação: ${ago('carteira.lastImport')}</p>
        ${localStorage.getItem('carteira.lastImportMsg') ? `<p class="small">${esc(localStorage.getItem('carteira.lastImportMsg'))}</p>` : ''}</section>
      <section class="card"><div class="row between"><h2>${ic('users')}Pessoas</h2><button class="btn sm" data-act="newPerson">${ic('plus')}Pessoa</button></div>
        <ul class="list">${people().map(p => `<li class="clickable" data-act="editPerson" data-id="${esc(p.id)}"><div class="main"><div class="title">${esc(p.name)}${p.id === 'me' ? ' <span class="badge">você</span>' : ''}</div>
          ${p.id === 'me' ? `<div class="small muted">${me.pix ? 'Chave Pix: ' + esc(me.pix) : 'Toque para cadastrar sua chave Pix: ela vai junto nas cobranças.'}</div>` : ''}</div>
          <span class="small muted">${esc(p.phone || '')}</span>${ic('chevR')}</li>`).join('')}</ul></section>
      <section class="card"><div class="row between"><h2>${ic('card')}Cartões e contas</h2><button class="btn sm" data-act="newAccount">${ic('plus')}Novo</button></div>
        ${accs.length ? `<ul class="list">${accs.map(a => `<li class="clickable" data-act="editAccount" data-id="${esc(a.id)}"><div class="main title">${esc(a.name)}</div>
          <span class="small muted">${a.kind === 'card' ? `cartão · vence dia ${a.dueDay || '?'}` : 'conta'}</span>${ic('chevR')}</li>`).join('')}</ul>` : '<div class="empty">Nenhum cadastrado.</div>'}</section>
      <section class="card"><div class="row between"><h2>Categorias</h2><button class="btn sm" data-act="newCategory">${ic('plus')}Nova</button></div>
        <div class="chips">${cats.map(c => `<button class="chip" data-act="editCategory" data-id="${esc(c.id)}">${esc(c.name)}</button>`).join('')}</div></section>
      <section class="card"><h2>${ic('moon')}Aparência</h2><div class="seg" role="radiogroup" aria-label="Tema">
        ${[['auto', 'Automático'], ['light', 'Claro'], ['dark', 'Escuro']].map(([v, l]) => `<button type="button" role="radio" aria-checked="${(localStorage.getItem('carteira.theme') || 'auto') === v}" data-act="setTheme" data-v="${v}">${l}</button>`).join('')}</div>
        <p class="small muted">Automático segue o tema do celular ou do computador.</p></section>
      <section class="card"><h2>${ic('lock')}Segurança</h2><p class="small muted">Os dados deste aparelho ficam criptografados com a sua senha. Sem ela não há como recuperá-los.</p>
        <div class="row"><button class="btn" data-act="changePw">Trocar senha</button><button class="btn" data-act="lock">Bloquear agora</button></div>
        <p class="small muted" id="storageInfo"></p></section>`);
    $('#devName').onchange = e => { localStorage.setItem('carteira.device', e.target.value.trim() || deviceName()); toast('Nome salvo'); };
    $('#importFile').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (f) await importSync(f).catch(err => toast(errMsg(err))); };
    navigator.storage?.estimate?.().then(est => { const el = $('#storageInfo'); if (el) el.textContent = `Espaço usado: ${(est.usage / 1048576).toFixed(1)} MB`; });
  },
};
function personReceiptLines(it, pid) {
  return (it.receipt?.lines || []).filter(l => linePeople(l, it).includes(pid)).map(l => l.desc);
}

/** Tema claro/escuro: segue o aparelho até o usuário escolher no botão do topo. */
function applyTheme() {
  const pref = localStorage.getItem('carteira.theme') || 'auto';
  const dark = pref === 'dark' || (pref === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  $('meta[name=theme-color]').content = dark ? '#0b0e14' : '#f4f7fb';
  const b = $('#themeBtn'); if (b) { b.innerHTML = ic(dark ? 'sun' : 'moon'); b.setAttribute('aria-label', dark ? 'Usar tema claro' : 'Usar tema escuro'); }
}
let lastView = '';
function render() {
  if (!Crypt.key) return;
  const [v, arg] = (location.hash.slice(1) || 'resumo').split('/');
  const name = views[v] ? v : 'resumo';
  $$('#nav a').forEach(a => a.setAttribute('aria-current', a.getAttribute('href') === '#' + ({ fatura: 'faturas', pessoa: 'cobrancas' }[name] || name) ? 'page' : 'false'));
  views[name](arg);
  // animação de entrada só ao trocar de tela (não a cada toque num chip)
  const key = name + '/' + (arg || ''), main = $('#view');
  if (key !== lastView) { main.classList.remove('enter'); void main.offsetWidth; main.classList.add('enter'); if (lastView) scrollTo(0, 0); lastView = key; }
  else main.classList.remove('enter');
  const n = dirty(), le = +localStorage.getItem('carteira.lastExport'), h = $('#syncHint');
  h.textContent = n ? `${n} alteraç${n > 1 ? 'ões' : 'ão'} para exportar` : le ? `exportado em ${new Date(le).toLocaleDateString('pt-BR')}` : '';
  h.classList.toggle('pending', !!n);
  loadThumbs();
}

// ============================================================ ações (cliques)
const acts = {
  go: el => { location.hash = el.dataset.href; },
  month: el => { const d = +el.dataset.d; ui.month = d ? addMonths(ui.month, d) : today().slice(0, 7); ui.noBump = true; render(); },
  lock: () => lockNow(),
  theme: () => { localStorage.setItem('carteira.theme', document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'); applyTheme(); },
  quick: () => quickSheet(),
  async pay(el) {
    const r = get(el.dataset.id); if (!r) return;
    const prev = { paid: r.paid, paidAt: r.paidAt };
    r.paid = true; if (r.t === 'tx') r.paidAt = today();
    await save(r); render();
    toast(r.t === 'tx' && r.kind === 'in' ? 'Marcado como recebido' : 'Marcado como pago', async () => { Object.assign(r, prev); await save(r); });
  },
  async togglePaid(el) { const r = get(el.dataset.id); r.paid = el.checked; r.paidAt = el.checked ? today() : null; await save(r); render(); },
  newTx: el => txModal({ kind: el.dataset.kind === 'in' ? 'in' : 'out', paid: el.dataset.kind === 'spend' }),
  editTx: el => txModal(get(el.dataset.id)),
  openPay: el => el.dataset.kind === 'inv' ? (location.hash = '#fatura/' + el.dataset.id) : txModal(get(el.dataset.id)),
  setF(el) { ui.f[el.dataset.k] = ui.f[el.dataset.k] === el.dataset.v ? 'all' : el.dataset.v; drawTx(); },
  clearF() { ui.f = { ...F0 }; render(); },
  setTheme(el) { localStorage.setItem('carteira.theme', el.dataset.v); applyTheme(); render(); },
  importInvoice: el => importModal(el.dataset.id),
  newInvoice: () => invoiceModal(),
  editInvoice: el => invoiceModal(get(el.dataset.id)),
  newItem: el => itemModal({ invoiceId: el.dataset.id }),
  editItem: el => itemModal(get(el.dataset.id)),
  receipt: el => receiptModal(get(el.dataset.id)),
  async itemPerson(el) { const it = get(el.dataset.id); it.people = togglePerson(assignedPeople(it), el.dataset.p); await save(it); render(); },
  onlyTodo: el => { ui.onlyTodo = el.checked; render(); },
  async bulkAssign(el) {
    const todo = itemsOf(el.dataset.id).filter(i => !isAssigned(i)); if (!todo.length) return;
    todo.forEach(i => { i.people = [el.dataset.p]; }); await save(...todo); render();
    toast(`${todo.length} compra${todo.length > 1 ? 's' : ''} para ${get(el.dataset.p).name}`, async () => { todo.forEach(i => { i.people = []; }); await save(...todo); });
  },
  capture: () => { const i = $('#capInput'); i.setAttribute('capture', 'environment'); i.click(); },
  capGallery: () => { const i = $('#capInput'); i.removeAttribute('capture'); i.click(); },
  capEdit: el => captureModal(get(el.dataset.id)),
  capLink: el => capLinkModal(get(el.dataset.id)),
  async capAttach(el) { const it = get(el.dataset.item); await attachCapture(get(el.dataset.id), it); render(); receiptModal(it); },
  newPerson: () => personModal(),
  editPerson: el => personModal(get(el.dataset.id)),
  newPayment: el => paymentModal(el.dataset.id),
  newDebt: el => debtModal({ personId: el.dataset.id || null }),
  editDebt: el => debtModal(get(el.dataset.id)),
  async delPayment(el) { if (await confirmDel('este pagamento')) { await remove(el.dataset.id); render(); } },
  charge: el => chargeModal(el.dataset.id),
  newAccount: () => accountModal(),
  editAccount: el => accountModal(get(el.dataset.id)),
  newCategory: () => categoryModal(),
  editCategory: el => categoryModal(get(el.dataset.id)),
  export: el => exportSync(el.dataset.mode).catch(err => { if (err.name !== 'AbortError') toast(errMsg(err)); }),
  changePw: () => changePwModal(),
};
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el || el.closest('dialog')) return;
  if (el.tagName === 'A' && el.getAttribute('href')) return;
  Promise.resolve(acts[el.dataset.act]?.(el, e)).catch(err => toast(errMsg(err)));
});
window.addEventListener('hashchange', render);
// dica dos gráficos: passar o mouse, tocar ou focar com o teclado
function setupTips() {
  const tip = document.createElement('div'); tip.id = 'vtip'; tip.setAttribute('role', 'tooltip'); document.body.appendChild(tip);
  const show = (el, x, y) => { tip.textContent = el.dataset.tip; tip.classList.add('show');
    const w = tip.offsetWidth, h = tip.offsetHeight; tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, x - w / 2)) + 'px'; tip.style.top = Math.max(8, y - h - 12) + 'px'; };
  const hide = () => tip.classList.remove('show');
  document.addEventListener('pointermove', e => { const el = e.target.closest?.('[data-tip]'); el ? show(el, e.clientX, e.clientY) : hide(); });
  document.addEventListener('focusin', e => { const el = e.target.closest?.('[data-tip]'); if (!el) return hide(); const r = el.getBoundingClientRect(); show(el, r.left + r.width / 2, r.top); });
  document.addEventListener('scroll', hide, { passive: true });
}

// ============================================================ formulários
const field = (label, input) => `<label class="f"><span>${esc(label)}</span>${input}</label>`;
const delBtn = '<button type="button" class="btn danger" data-del>Excluir</button>';
function onDelete(d, fn) { const b = $('[data-del]', d); if (b) b.onclick = async () => { if (await fn() !== false) { d.close(); render(); } }; }
const amountInput = (v, name = 'amount', req = true) => `<input type="text" inputmode="decimal" name="${name}" ${req ? 'required' : ''} value="${esc(moneyInput(v))}" placeholder="0,00">`;

/** Gasto (já pago, data = quando aconteceu), conta a pagar (vencimento) ou receita. Valor vem primeiro para lançar rápido. */
function txModal(tx) {
  const isNew = !tx.id, kind = tx.kind, isIn = kind === 'in', spend = !isIn && !!tx.paid;
  const what = isIn ? 'receita' : isNew ? (spend ? 'gasto' : 'conta a pagar') : 'despesa';
  const cats = list('category').sort((a, b) => a.name.localeCompare(b.name)), accs = list('account').sort((a, b) => a.name.localeCompare(b.name));
  const d = openModal({
    title: (isNew ? (spend ? 'Novo ' : 'Nova ') : 'Editar ') + what, extra: isNew ? '' : delBtn,
    body: `<div class="grid">${field('Valor (R$)', amountInput(tx.amount))}
        ${field(isIn ? 'Data' : tx.paid ? 'Data' : 'Vencimento', `<input type="date" name="date" required value="${esc(tx.date || today())}">`)}</div>
      ${field('Descrição', `<input type="text" name="desc" required value="${esc(tx.desc || '')}" placeholder="${isIn ? 'Ex.: Salário' : spend ? 'Ex.: Padaria' : 'Ex.: Conta de luz'}">`)}
      ${field('Categoria', `<select name="cat">${options(cats, tx.categoryId, undefined, 'Sem categoria')}</select>`)}
      <label class="check"><input type="checkbox" name="paid" ${tx.paid ? 'checked' : ''}> ${isIn ? 'Já recebido' : 'Já pago'}</label>
      ${isNew ? `<div class="f"><span class="flabel">Repetir</span><div class="seg" role="radiogroup" aria-label="Repetir">
          <label><input type="radio" name="rmode" value="no" checked><span>Não</span></label>
          <label><input type="radio" name="rmode" value="open"><span>Todo mês</span></label>
          <label><input type="radio" name="rmode" value="n"><span>Por N meses</span></label></div>
        <label class="f rep-n hidden"><span>Quantos meses (contando este)</span><input type="number" inputmode="numeric" name="rep" min="2" max="120" value="3"></label>
        <p class="small muted rep-hint hidden">Ideal para aluguel, luz, internet: o app cria os próximos 12 meses e vai renovando. Se o valor mudar num mês, edite só aquele.</p></div>`
      : seriesOf(tx) ? `<p class="series-tag">${ic('repeat')}${esc(seriesInfo(tx))}</p>` : ''}
      ${tx.fileId ? `<div data-photo><button type="button" class="btn sm" data-viewfile>${ic('receipt')}Ver foto do cupom</button></div>` : ''}
      <details class="more" ${tx.note || tx.accountId ? 'open' : ''}><summary>Mais opções</summary>
        ${field('Conta / cartão', `<select name="acc">${options(accs, tx.accountId, undefined, '—')}</select>`)}
${isNew ? '' : ''}
        ${field('Observação', `<textarea name="note" rows="2">${esc(tx.note || '')}</textarea>`)}</details>`,
    async onSave(f) {
      const amount = parseMoney(f.amount.value);
      if (amount == null || amount <= 0) return fieldErr(f.amount, 'Informe um valor maior que zero. Ex.: 25,90');
      const base = { ...tx, t: 'tx', kind, desc: f.desc.value.trim(), amount, date: f.date.value, categoryId: f.cat.value || null, accountId: f.acc.value || null, paid: f.paid.checked, note: f.note.value.trim() };
      const fromCapture = base.fromCapture; delete base.fromCapture;
      if (base.paid && !tx.paid) base.paidAt = today();
      if (!isNew) return saveSeriesEdit(tx, base);
      const mode = f.rmode.value;
      if (mode === 'open') {
        const sid = uid(), ym = base.date.slice(0, 7);
        await save({ ...base, id: occId(sid, ym), seriesId: sid, seriesOpen: true, seriesDay: +base.date.slice(8) });
        await extendSeries();
        toast('Conta fixa criada para os próximos 12 meses.');
      } else {
        const n = mode === 'n' ? Math.max(2, Math.min(120, +f.rep.value || 2)) : 1, sid = n > 1 ? uid() : null;
        await save(...Array.from({ length: n }, (_, i) => ({ ...base, id: uid(), seriesId: sid, date: addMonthsDate(base.date, i), paid: i === 0 && base.paid,
          fileId: i === 0 ? base.fileId : undefined, desc: n > 1 ? `${base.desc} (${i + 1}/${n})` : base.desc })));
      }
      if (fromCapture) await remove(fromCapture);
    },
    onOpen: (dd, f) => {
      if (isNew) {
        f.amount.focus();
        $$('[name=rmode]', f).forEach(r => r.onchange = () => { $('.rep-n', f).classList.toggle('hidden', f.rmode.value !== 'n'); $('.rep-hint', f).classList.toggle('hidden', f.rmode.value !== 'open'); });
      }
      if (!isIn) f.paid.onchange = () => { $('span', f.date.closest('label')).textContent = f.paid.checked ? 'Data' : 'Vencimento'; };
      const vb = $('[data-viewfile]', f);
      if (vb) vb.onclick = async () => { const fl = await DB.getFile(tx.fileId); $('[data-photo]', f).innerHTML = isImageUrl(fl?.data) ? `<img class="receipt-img" src="${esc(fl.data)}" alt="Foto do cupom">` : '<span class="small muted">A foto não está neste aparelho.</span>'; };
    },
  });
  onDelete(d, async () => {
    const sid = seriesOf(tx), next = sid ? seriesItems(sid).filter(x => x.date > tx.date && !x.paid) : [];
    if (next.length) {
      const k = await choose({ title: 'Excluir conta fixa', msg: `"${tx.desc}" se repete. O que excluir?`, opts: [
        { k: 'one', label: 'Só este mês' }, { k: 'next', label: `Este e os próximos (${next.length})`, cls: 'danger-solid' }] });
      if (!k) return false;
      await removeFile(tx.fileId);
      if (k === 'one') { await remove(tx.id); return; }
      await remove(tx.id, ...next.map(x => x.id));
      const keep = seriesItems(sid); if (keep.length) await save(...keep.map(x => ({ ...x, seriesOpen: false })));
      toast('Recorrência encerrada.'); return;
    }
    if (!(await confirmDel('este lançamento'))) return false;
    await removeFile(tx.fileId); await remove(tx.id);
  });
}
/** Salva a edição; numa série pergunta se vale só para este mês ou também para os próximos. */
async function saveSeriesEdit(old, upd) {
  const sid = seriesOf(old), next = sid ? seriesItems(sid).filter(x => x.date > old.date && !x.paid) : [];
  const changed = ['desc', 'amount', 'categoryId', 'accountId', 'note'].some(k => (old[k] || null) !== (upd[k] || null)) || old.date.slice(8) !== upd.date.slice(8);
  if (!next.length || !changed) return save(upd);
  const k = await choose({ title: 'Alterar conta fixa', msg: 'Aplicar a mudança a quais meses?', opts: [
    { k: 'one', label: 'Só este mês' }, { k: 'next', label: `Este e os próximos (${next.length})`, cls: 'primary' }] });
  if (!k) return false;
  if (k === 'one') return save(upd);
  const day = +upd.date.slice(8), strip = d => d.replace(/ \(\d+\/\d+\)$/, ''), suf = d => (d.match(/ \(\d+\/\d+\)$/) || [''])[0];
  await save({ ...upd, seriesDay: old.seriesOpen ? day : upd.seriesDay }, ...next.map(x => ({ ...x, amount: upd.amount, categoryId: upd.categoryId, accountId: upd.accountId, note: upd.note,
    desc: strip(upd.desc) + suf(x.desc), date: withDay(x.date.slice(0, 7), day), seriesDay: old.seriesOpen ? day : x.seriesDay })));
  toast(`Atualizado este e mais ${next.length} ${next.length > 1 ? 'meses' : 'mês'}.`);
}

function invoiceModal(inv = {}) {
  const isNew = !inv.id;
  const d = openModal({
    title: isNew ? 'Nova fatura' : 'Editar fatura', extra: isNew ? '' : delBtn,
    body: cardFields(inv.cardId, inv.month, inv.due) + (isNew ? '' : `<label class="check"><input type="checkbox" name="paid" ${inv.paid ? 'checked' : ''}> Fatura paga</label>`),
    async onSave(f) {
      const r = { ...inv, t: 'invoice', ...(await readCardFields(f)) };
      if (!isNew) r.paid = f.paid.checked;
      const dup = list('invoice').find(i => i.id !== inv.id && i.cardId === r.cardId && i.month === r.month);
      if (dup) return fieldErr(f.month, 'Já existe fatura deste cartão neste mês.');
      if (isNew) r.id = uid();
      await save(r); if (isNew) location.hash = '#fatura/' + r.id;
    },
    onOpen: (dd, f) => bindCardFields(f),
  });
  onDelete(d, async () => {
    if (!(await confirmDel('a fatura', 'Todas as compras e pagamentos ligados a ela também serão excluídos.'))) return false;
    const its = itemsOf(inv.id);
    for (const it of its) await removeFile(it.receipt?.fileId);
    await remove(inv.id, ...its.map(i => i.id), ...list('payment').filter(p => p.invoiceId === inv.id).map(p => p.id));
    location.hash = '#faturas';
  });
}
function cardFields(cardId, month, due) {
  const cs = cards(); month = month || addMonths(today().slice(0, 7), 0);
  return `${field('Cartão', `<select name="card">${options(cs, cardId || cs[0]?.id)}<option value="__new">+ Novo cartão…</option></select>`)}
    <label class="f ${cs.length ? 'hidden' : ''}" data-newcard><span>Nome do novo cartão</span><input type="text" name="newcard" placeholder="Ex.: Nubank, Itaú Visa"></label>
    <div class="grid">${field('Mês da fatura', `<input type="month" name="month" required value="${esc(month)}">`)}${field('Vencimento', `<input type="date" name="due" required value="${esc(due || '')}">`)}</div>`;
}
function bindCardFields(f) {
  const sync = () => {
    const isNew = f.card.value === '__new' || !cards().length;
    $('[data-newcard]', f).classList.toggle('hidden', !isNew);
    const c = get(f.card.value);
    if (c?.dueDay && f.month.value && !f.due.dataset.touched) { const [y, m] = f.month.value.split('-').map(Number); f.due.value = `${y}-${pad(m)}-${pad(Math.min(c.dueDay, new Date(y, m, 0).getDate()))}`; }
  };
  if (!cards().length) f.card.value = '__new';
  f.card.addEventListener('change', sync); f.month.addEventListener('change', sync); f.due.oninput = () => { f.due.dataset.touched = 1; };
  sync();
}
async function readCardFields(f) {
  let cardId = f.card.value;
  if (cardId === '__new' || !cardId) {
    const name = f.newcard.value.trim(); if (!name) { fieldErr(f.newcard, 'Informe o nome do cartão.'); throw uerr('Informe o nome do cartão.'); }
    const c = { id: uid(), t: 'account', kind: 'card', name, dueDay: +f.due.value.slice(8, 10) || null }; await save(c); cardId = c.id;
  }
  return { cardId, month: f.month.value, due: f.due.value };
}

const normDesc = s => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
function importModal(invoiceId) {
  const inv = invoiceId ? get(invoiceId) : null;
  let rows = null;
  const d = openModal({
    title: inv ? 'Importar itens para ' + invoiceName(inv) : 'Importar fatura', wide: true, saveLabel: 'Importar compras',
    body: `${inv ? '' : cardFields(null, null, null)}
      ${fileField('Arquivo da fatura (PDF, foto, CSV ou OFX)', '.pdf,.csv,.txt,.ofx,application/pdf,image/*')}
      <div class="progress" data-prog role="status"></div><div data-preview></div>`,
    isDirty: () => !!rows?.length,
    async onSave(f) {
      if (!rows) { toast('Escolha o arquivo da fatura primeiro.'); return false; }
      for (const tr of $$('[data-row]', f)) {
        const r = rows[+tr.dataset.row], q = k => $(`[data-k=${k}]`, tr);
        r.include = q('inc').checked; r.date = q('date').value; r.desc = q('desc').value.trim(); r.amount = parseMoney(q('amount').value);
        if (r.include && !r.desc) return fieldErr(q('desc'), 'Descrição vazia');
        if (r.include && r.amount == null) return fieldErr(q('amount'), 'Valor inválido');
      }
      const sel = rows.filter(r => r.include);
      let target = inv;
      if (!target) {
        const cf = await readCardFields(f);
        target = list('invoice').find(i => i.cardId === cf.cardId && i.month === cf.month);
        if (!target) { target = { id: uid(), t: 'invoice', ...cf, paid: false }; await save(target); }
      }
      const items = sel.map(r => ({ id: uid(), t: 'item', invoiceId: target.id, date: r.date, desc: r.desc, amount: r.amount, people: [], receipt: null }));
      await save(...items);
      let linked = 0;
      for (const it of items) { const c = it.amount > 0 && capMatch(it, list('capture')); if (c) { await attachCapture(c, it); linked++; } }
      toast(`${items.length} compras importadas${linked ? ` e ${linked} cupom${linked > 1 ? 'ns' : ''} vinculado${linked > 1 ? 's' : ''}` : ''}. Agora marque de quem é cada uma.`);
      location.hash = '#fatura/' + target.id;
    },
    onOpen: (dd, f) => {
      if (!inv) bindCardFields(f);
      bindDrop(f);
      f.file.onchange = async () => {
        const file = f.file.files[0]; if (!file) return;
        const prog = $('[data-prog]', f), month = inv ? inv.month : f.month.value;
        prog.textContent = 'Lendo arquivo…'; $('[data-preview]', f).innerHTML = '';
        try { rows = await readStatement(file, month, m => { prog.textContent = m; }); }
        catch (err) { prog.textContent = errMsg(err); rows = null; return; }
        const target = inv || list('invoice').find(i => i.cardId === f.card.value && i.month === f.month.value);
        const have = new Set(itemsOf(target?.id).map(i => `${i.date}|${i.amount}|${normDesc(i.desc)}`));
        rows.forEach(r => { r.dup = have.has(`${r.date}|${r.amount}|${normDesc(r.desc)}`); if (r.dup) r.include = false; });
        const nd = rows.filter(r => r.dup).length;
        prog.textContent = rows.length ? `${rows.length} lançamentos encontrados${nd ? `, ${nd} já importado${nd > 1 ? 's' : ''} antes` : ''}. Confira e desmarque o que não for compra (pagamentos, totais…).`
          : 'Nenhum lançamento reconhecido. Tente o CSV ou OFX do banco, ou adicione as compras manualmente.';
        $('[data-preview]', f).innerHTML = rows.length ? `<table class="edit rows"><thead><tr><th><span class="vh">Importar</span></th><th>Data</th><th>Descrição</th><th>Valor</th></tr></thead><tbody>
          ${rows.map((r, i) => `<tr data-row="${i}" class="${r.dup ? 'dup' : ''}"><td class="lc"><input type="checkbox" data-k="inc" ${r.include ? 'checked' : ''} aria-label="Importar ${esc(r.desc)}">${r.dup ? '<span class="badge">já importado</span>' : ''}</td>
            <td class="lc"><input type="date" data-k="date" value="${esc(r.date)}" aria-label="Data"></td><td class="lc wide"><input type="text" data-k="desc" value="${esc(r.desc)}" aria-label="Descrição"></td>
            <td class="lc"><input type="text" inputmode="decimal" data-k="amount" value="${esc(moneyInput(r.amount))}" aria-label="Valor"></td></tr>`).join('')}</tbody></table>` : '';
      };
    },
  });
}

function itemModal(it) {
  const isNew = !it.id;
  const d = openModal({
    title: isNew ? 'Nova compra' : 'Editar compra', extra: isNew ? '' : delBtn,
    body: field('Descrição', `<input type="text" name="desc" required value="${esc(it.desc || '')}">`)
      + `<div class="grid">${field('Data', `<input type="date" name="date" required value="${esc(it.date || today())}">`)}
        ${field('Valor (R$, negativo para estorno)', amountInput(it.amount))}</div>`,
    async onSave(f) {
      const amount = parseMoney(f.amount.value); if (amount == null) return fieldErr(f.amount, 'Valor inválido. Ex.: 25,90 ou -10,00');
      await save({ people: [], receipt: null, ...it, id: it.id || uid(), t: 'item', desc: f.desc.value.trim(), date: f.date.value, amount });
    },
  });
  onDelete(d, async () => { if (!(await confirmDel('esta compra'))) return false; await removeFile(it.receipt?.fileId); await remove(it.id); });
}

/** Cupom/NF de uma compra: anexar (câmera, foto, PDF ou XML), ler os produtos e dividir cada um entre pessoas. */
function receiptModal(item) {
  const st = { fileId: item.receipt?.fileId || null, lines: structuredClone(item.receipt?.lines || []), people: validPeople(item.people), image: null, newFile: null, dropFile: false };
  const snap = () => JSON.stringify([st.lines, st.people, !!st.newFile, st.dropFile]), initial = snap();
  const d = openModal({
    title: 'Cupom · ' + item.desc, wide: true,
    body: `<div class="rc-grid"><div class="rc-photo"><div data-img></div>
        <div class="row"><label class="btn primary">${ic('camera')}Câmera<input type="file" class="vh" accept="image/*" capture="environment" data-file></label>
          <label class="btn">${ic('clip')}Foto, PDF ou XML<input type="file" class="vh" accept="image/*,.pdf,.xml,application/pdf,text/xml,application/xml" data-file></label></div>
        <div class="row"><button type="button" class="btn sm" data-ocr>${ic('search')}Ler itens de novo</button><button type="button" class="btn sm danger" data-rmimg>Remover anexo</button></div>
        <div class="progress" data-prog role="status"></div></div>
      <div class="rc-main"><div class="row between rc-head"><div><b>${esc(item.desc)}</b> <span class="muted">${fmtDate(item.date)}</span></div><b class="num">${fmt(item.amount)}</b></div>
        <div data-lines></div><button type="button" class="btn sm" data-addline>${ic('plus')}Linha</button><div data-tot></div></div></div>`,
    isDirty: () => snap() !== initial,
    async onSave(f) {
      for (const tr of $$('tr[data-i]', f)) {
        const l = st.lines[+tr.dataset.i];
        if (!l.desc.trim()) return fieldErr($('[data-k=desc]', tr), 'Descreva o produto');
        if (l.amount == null) return fieldErr($('[data-k=amount]', tr), 'Valor inválido');
      }
      let fileId = st.fileId;
      if (st.newFile) { await removeFile(fileId); fileId = await saveFile(st.newFile); }
      else if (st.dropFile) { await removeFile(fileId); fileId = null; }
      item.receipt = fileId || st.lines.length ? { fileId, lines: st.lines } : null;
      item.people = st.people;
      await save(item);
    },
  });
  const f = $('form', d), prog = $('[data-prog]', d);
  const src = () => st.newFile || (st.dropFile ? null : st.image);
  const showImg = () => {
    const s = src();
    $('[data-img]', d).innerHTML = isImageUrl(s) ? `<button type="button" class="img-btn" data-zoom aria-label="Ampliar foto"><img class="receipt-img" src="${esc(s)}" alt="Foto do cupom"></button>`
      : s ? `<button type="button" class="btn" data-openfile>${ic('receipt')}Abrir ${/pdf/.test(s.slice(0, 30)) ? 'PDF' : 'XML'} da nota</button>`
      : st.fileId && !st.dropFile ? '<p class="small muted">A foto não está neste aparelho. Sincronize com "Incluir fotos" marcado.</p>' : '<p class="small muted empty-photo">Tire uma foto do cupom ou anexe a nota (PDF ou XML) para ler os produtos.</p>';
    $('[data-rmimg]', d).classList.toggle('hidden', !s); $('[data-ocr]', d).classList.toggle('hidden', !s);
    const z = $('[data-zoom]', d); if (z) z.onclick = () => z.classList.toggle('zoom');
    const ob = $('[data-openfile]', d); if (ob) ob.onclick = async () => window.open(URL.createObjectURL(await dataUrlToBlob(s)), '_blank');
  };
  const totals = () => {
    const tmp = { amount: item.amount, people: st.people, receipt: { lines: st.lines } };
    const rest = item.amount - sum(st.lines, l => l.amount || 0), alloc = itemAlloc(tmp);
    $('[data-tot]', d).innerHTML = `<div class="rc-tot"><div class="row between"><span>Soma das linhas <b class="num">${fmt(sum(st.lines, l => l.amount || 0))}</b></span>
        <span class="${rest < 0 ? 'out' : ''}">Restante <b class="num">${fmt(rest)}</b></span></div>
      ${rest < 0 ? '<p class="small out">As linhas somam mais que a compra. Confira os valores ou adicione uma linha negativa de desconto.</p>' : ''}
      <div class="row"><span class="small muted">O restante fica com:</span><div class="chips">${chipsHtml(st.people, p => `data-rest="${esc(p.id)}"`)}</div></div>
      <div class="alloc">${people().filter(p => alloc.get(p.id)).map(p => `<span>${esc(p.name)} <b class="num">${fmt(alloc.get(p.id))}</b></span>`).join('')}</div></div>`;
  };
  const drawLines = () => keepFocus(d, () => {
    $('[data-lines]', d).innerHTML = st.lines.length ? `<table class="edit lines"><thead><tr><th>Produto</th><th>Valor</th><th>Quem dividiu</th><th><span class="vh">Remover</span></th></tr></thead><tbody>
      ${st.lines.map((l, i) => `<tr data-i="${i}"><td class="lc wide"><input type="text" data-k="desc" value="${esc(l.desc)}" aria-label="Produto"></td>
        <td class="lc"><input type="text" inputmode="decimal" data-k="amount" value="${esc(moneyInput(l.amount))}" aria-label="Valor"></td>
        <td class="lc"><div class="chips">${chipsHtml(l.people || [], p => `data-lp="${esc(p.id)}"`)}${l.people?.length ? '' : '<span class="small muted hint">igual ao restante</span>'}</div></td>
        <td class="lc rm"><button type="button" class="btn icon sm danger" data-rm aria-label="Remover ${esc(l.desc || 'linha')}">${ic('x')}</button></td></tr>`).join('')}</tbody></table>`
      : '<p class="small muted">Sem linhas. Leia o cupom ou adicione só os produtos que quer dividir; o resto fica no "restante".</p>';
    totals();
  });
  d.oninput = e => {
    const tr = e.target.closest('tr[data-i]'); if (!tr) return;
    const l = st.lines[+tr.dataset.i];
    if (e.target.dataset.k === 'desc') l.desc = e.target.value; else if (e.target.dataset.k === 'amount') l.amount = parseMoney(e.target.value);
    totals();
  };
  d.onclick = e => {
    const t = e.target.closest('button'); if (!t || !f.contains(t)) return;
    const tr = t.closest('tr[data-i]');
    if (t.dataset.lp && tr) { const l = st.lines[+tr.dataset.i]; l.people = togglePerson(l.people, t.dataset.lp); drawLines(); }
    else if (t.dataset.rest) { st.people = togglePerson(st.people, t.dataset.rest); if (!st.people.length) st.people = ['me']; keepFocus(d, totals); }
    else if (t.hasAttribute('data-rm') && tr) { st.lines.splice(+tr.dataset.i, 1); drawLines(); }
    else if (t.hasAttribute('data-addline')) { st.lines.push({ id: uid(), desc: '', amount: 0, people: [] }); drawLines(); $(`tr[data-i="${st.lines.length - 1}"] [data-k=desc]`, d)?.focus(); }
    else if (t.hasAttribute('data-rmimg')) { st.newFile = null; st.dropFile = true; showImg(); }
  };
  const readItems = async () => {
    if (!src()) { toast('Anexe o cupom ou a nota primeiro.'); return; }
    if (st.lines.length && !(await appDialog({ title: 'Substituir as linhas?', msg: 'As linhas atuais serão trocadas pelas lidas do anexo.', ok: 'Substituir' }))) return;
    try {
      const found = await readReceipt(src(), m => { prog.textContent = m; });
      if (found.length) st.lines = found;
      prog.textContent = found.length ? `${found.length} produtos lidos. Confira os valores e marque quem dividiu cada um.` : 'Não reconheci produtos. Adicione as linhas manualmente.';
      drawLines();
    } catch (err) { prog.textContent = errMsg(err); }
  };
  $$('[data-file]', d).forEach(inp => {
    inp.onchange = async () => {
      const file = inp.files[0]; inp.value = ''; if (!file) return;
      const n = file.name.toLowerCase();
      prog.textContent = 'Processando anexo…';
      try {
        if (file.type.startsWith('image/')) st.newFile = await compressImage(file);
        else if (n.endsWith('.pdf') || file.type === 'application/pdf') st.newFile = await fileToDataUrl(new Blob([file], { type: 'application/pdf' }));
        else if (n.endsWith('.xml') || /xml/.test(file.type)) st.newFile = await fileToDataUrl(new Blob([file], { type: 'text/xml' }));
        else throw uerr('Use foto, PDF ou XML da nota.');
        st.dropFile = false; showImg(); await readItems();
      } catch (err) { prog.textContent = errMsg(err); }
    };
  });
  $('[data-ocr]', d).onclick = readItems;
  if (st.fileId) DB.getFile(st.fileId).then(fl => { if (fl && !fl.deleted) st.image = fl.data; showImg(); });
  showImg(); drawLines();
}

// ---------- caixa de entrada de cupons (captura rápida no celular)
async function attachCapture(c, it) {
  if (it.receipt?.fileId && it.receipt.fileId !== c.fileId) await removeFile(it.receipt.fileId);
  it.receipt = { fileId: c.fileId, lines: it.receipt?.lines || [] };
  await save(it); await remove(c.id);
}
/** Botão "+" do celular: tudo que se faz na rua a um toque. */
function quickSheet() {
  const d = $('#sheet');
  const opt = (act, sym, cls, title, sub, extra = '') => `<button type="button" data-q="${act}" ${extra}><span class="sym ${cls}">${ic(sym)}</span><span>${title}<small>${sub}</small></span></button>`;
  d.innerHTML = `<div class="sheet-in"><h2 id="sheetTitle">Adicionar</h2><div class="qa">
    ${opt('capture', 'camera', '', 'Fotografar cupom', 'Guarda foto e valor para casar com a fatura', 'class="wide"')}
    ${opt('spend', 'minus', 'r', 'Gasto', 'Já pago, sai do saldo')}
    ${opt('in', 'plus', 'g', 'Receita', 'Salário, Pix recebido…')}
    ${opt('bill', 'receipt', 'b', 'Conta a pagar', 'Com vencimento')}
    ${opt('gallery', 'clip', 't', 'Cupom da galeria', 'Foto já tirada')}
    ${opt('import', 'upload', 'b', 'Importar fatura', 'PDF, foto, CSV ou OFX')}
    ${opt('debt', 'users', 'b', 'Cobrança avulsa', 'Alguém te deve (fora da fatura)')}
    ${opt('pay', 'arrowDown', 'g', 'Recebi de alguém', 'Registrar pagamento')}
  </div><button type="button" class="btn sheet-close" data-q="close">Fechar</button></div>`;
  const run = {
    capture: () => acts.capture(), gallery: () => acts.capGallery(), import: () => importModal(),
    spend: () => txModal({ kind: 'out', paid: true }), bill: () => txModal({ kind: 'out', paid: false }), in: () => txModal({ kind: 'in', paid: true }),
    pay: () => { const ps = others(); if (!ps.length) { toast('Cadastre uma pessoa em Cobranças primeiro.'); return; } if (ps.length === 1) return paymentModal(ps[0].id); location.hash = '#cobrancas'; toast('Escolha a pessoa e toque em "Registrar pagamento".'); },
    debt: () => { if (!others().length) { toast('Cadastre uma pessoa em Cobranças primeiro.'); return; } debtModal({}); },
    close: () => {},
  };
  d.onclick = e => { const b = e.target.closest('[data-q]'); if (b) { d.close(); run[b.dataset.q](); } else if (e.target === d) d.close(); };
  d.showModal(); $('[data-q]', d).focus();
}
function captureModal(c) {
  const isNew = !c.id;
  const d = openModal({
    title: isNew ? 'Novo cupom' : 'Cupom ' + (c.desc || fmtDate(c.date)), extra: isNew ? '' : delBtn, saveLabel: isNew ? 'Guardar cupom' : 'Salvar',
    body: `<div class="cap-img" data-img></div>
      <div class="grid">${field('Valor (R$)', amountInput(c.amount, 'amount', false))}${field('Data', `<input type="date" name="date" required value="${esc(c.date || today())}">`)}</div>
      ${field('Onde (opcional)', `<input type="text" name="desc" value="${esc(c.desc || '')}" placeholder="Ex.: Mercado, restaurante">`)}
      <p class="small muted">O cupom fica guardado. Quando você importar a fatura do cartão, ele é vinculado à compra de mesmo valor.</p>
      ${isNew ? '' : `<button type="button" class="btn sm" data-asexp>${ic('plus')}Não foi no cartão: lançar como gasto</button>`}`,
    isDirty: () => isNew,
    async onSave(f) {
      const raw = f.amount.value.trim(), amount = raw ? parseMoney(raw) : null;
      if (raw && (amount == null || amount <= 0)) return fieldErr(f.amount, 'Valor inválido. Ex.: 25,90');
      const rec = { ...c, id: c.id || uid(), t: 'capture', amount, date: f.date.value, desc: f.desc.value.trim() };
      if (isNew) { rec.fileId = await saveFile(c.data); delete rec.data; }
      await save(rec); toast(isNew ? 'Cupom guardado. Ele será vinculado quando a fatura for importada.' : 'Cupom salvo');
    },
    onOpen: (dd, f) => { if (isNew) f.amount.focus(); },
  });
  const put = data => { $('[data-img]', d).innerHTML = isImageUrl(data) ? `<img class="receipt-img" src="${esc(data)}" alt="Foto do cupom">` : ''; };
  if (c.data) put(c.data); else if (c.fileId) DB.getFile(c.fileId).then(fl => put(fl?.data)).catch(() => {});
  onDelete(d, async () => { if (!(await confirmDel('este cupom'))) return false; await removeFile(c.fileId); await remove(c.id); });
  const ax = $('[data-asexp]', d);
  if (ax) ax.onclick = () => { d.close(); txModal({ kind: 'out', paid: true, amount: c.amount, date: c.date, desc: c.desc, fileId: c.fileId, fromCapture: c.id }); };
}
function capLinkModal(c) {
  const cands = list('item').filter(i => !i.receipt?.fileId && i.amount > 0 && get(i.invoiceId))
    .map(i => ({ i, score: (c.amount ? Math.abs(i.amount - c.amount) / 100 : 0) + dayDiff(i.date, c.date) }))
    .sort((a, b) => a.score - b.score).slice(0, 15);
  openModal({
    title: 'Vincular cupom a uma compra', saveLabel: 'Vincular',
    body: `<p class="small muted">Cupom de ${fmtDate(c.date)}${c.amount ? ' · ' + fmt(c.amount) : ''}${c.desc ? ' · ' + esc(c.desc) : ''}. Compras mais parecidas primeiro:</p>
      ${cands.length ? `<fieldset class="pick"><legend class="vh">Compra</legend>${cands.map(({ i }, k) => `<label class="pick-row"><input type="radio" name="it" value="${esc(i.id)}" ${k === 0 ? 'checked' : ''}>
        <span class="main"><span class="title">${esc(i.desc)}</span><span class="small muted">${fmtDate(i.date)} · ${esc(invoiceName(get(i.invoiceId)))}</span></span><span class="num">${fmt(i.amount)}</span></label>`).join('')}</fieldset>`
        : '<div class="empty">Nenhuma compra disponível. Importe a fatura primeiro.</div>'}`,
    async onSave(f) {
      const id = f.it?.value; if (!id) return false;
      await attachCapture(c, get(id)); setTimeout(() => receiptModal(get(id)), 0);
    },
  });
}

function personModal(p = {}) {
  const isNew = !p.id, me = p.id === 'me';
  const d = openModal({
    title: isNew ? 'Nova pessoa' : me ? 'Você' : 'Editar pessoa', extra: isNew || me ? '' : delBtn,
    body: field('Nome', `<input type="text" name="name" required value="${esc(p.name || '')}">`)
      + (me ? field('Sua chave Pix (vai no fim das mensagens de cobrança)', `<input type="text" name="pix" value="${esc(p.pix || '')}" placeholder="CPF, e-mail, celular ou chave aleatória">`)
        : field('WhatsApp (com DDD, opcional)', `<input type="tel" name="phone" value="${esc(p.phone || '')}" placeholder="11 91234-5678">`)),
    onSave: f => save({ ...p, id: p.id || uid(), t: 'person', name: f.name.value.trim(), ...(me ? { pix: f.pix.value.trim() } : { phone: f.phone.value.trim() }) }),
  });
  onDelete(d, async () => {
    const used = list('item').some(i => (i.people || []).includes(p.id) || (i.receipt?.lines || []).some(l => (l.people || []).includes(p.id)))
      || list('payment').some(x => x.personId === p.id);
    if (used) { toast(`${p.name} tem compras ou pagamentos. Remova-os antes de excluir.`); return false; }
    if (!(await confirmDel(p.name))) return false;
    await remove(p.id); if (location.hash.startsWith('#pessoa/')) location.hash = '#cobrancas';
  });
}

/** Cobrança avulsa: algo que alguém te deve fora das faturas (ingresso, Pix emprestado, conta rachada…). */
function debtModal(d) {
  const isNew = !d.id, ps = others();
  const dlg = openModal({
    title: isNew ? 'Nova cobrança avulsa' : 'Cobrança avulsa', extra: isNew ? '' : delBtn,
    body: field('Quem deve', `<select name="person" required>${d.personId ? '' : '<option value="">Escolha…</option>'}${ps.map(p => `<option value="${esc(p.id)}" ${p.id === d.personId ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>`)
      + `<div class="grid">${field('Valor (R$)', amountInput(d.amount))}${field('Data', `<input type="date" name="date" required value="${esc(d.date || today())}">`)}</div>`
      + field('Descrição', `<input type="text" name="desc" required value="${esc(d.desc || '')}" placeholder="Ex.: Ingresso do show, Pix emprestado">`),
    async onSave(f) {
      if (!f.person.value) return fieldErr(f.person, 'Escolha a pessoa.');
      const amount = parseMoney(f.amount.value); if (!amount || amount < 0) return fieldErr(f.amount, 'Informe um valor maior que zero.');
      await save({ ...d, id: d.id || uid(), t: 'debt', personId: f.person.value, amount, date: f.date.value, desc: f.desc.value.trim() });
      toast(isNew ? 'Cobrança registrada' : 'Cobrança atualizada');
    },
    onOpen: (x, f) => { (d.personId ? f.amount : f.person).focus(); },
  });
  onDelete(dlg, async () => { if (!(await confirmDel('esta cobrança'))) return false; await remove(d.id); });
}
function paymentModal(pid) {
  const s = personSummary(pid), open = s.perInv.filter(x => x.s - x.paid > 0);
  const avOpen = s.avulsas ? s.avulsas.s - s.avulsas.paid : 0;
  openModal({
    title: 'Pagamento recebido de ' + get(pid).name,
    body: `<div class="grid">${field('Valor (R$)', amountInput(open[0] ? open[0].s - open[0].paid : avOpen > 0 ? avOpen : Math.max(0, s.balance)))}
      ${field('Data', `<input type="date" name="date" required value="${today()}">`)}</div>
      ${field('Referente a', `<select name="inv"><option value="">Geral (abate do saldo total)</option>${s.avulsas ? `<option value="avulsas" ${!open.length && avOpen > 0 ? 'selected' : ''}>Cobranças avulsas · em aberto ${fmt(avOpen)}</option>` : ''}${s.perInv.slice().reverse().map(x =>
        `<option value="${esc(x.inv.id)}" ${x === open[0] ? 'selected' : ''}>${esc(invoiceName(x.inv))} · em aberto ${fmt(x.s - x.paid)}</option>`).join('')}</select>`)}
      ${field('Observação', '<input type="text" name="note" placeholder="Pix, dinheiro…">')}`,
    async onSave(f) {
      const amount = parseMoney(f.amount.value); if (!amount || amount < 0) return fieldErr(f.amount, 'Informe um valor maior que zero.');
      await save({ id: uid(), t: 'payment', personId: pid, amount, date: f.date.value, invoiceId: f.inv.value || null, note: f.note.value.trim() });
    },
  });
}

const SMALL_WORDS = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'em', 'com', 'para']);
const payRefName = id => id === 'avulsas' ? 'cobranças avulsas' : id && get(id) ? invoiceName(get(id)) : 'geral';
/** "UBER *TRIP" → "Uber Trip": descrições do banco ficam legíveis na mensagem e o * não quebra o negrito do WhatsApp. */
function niceDesc(s) {
  s = String(s).replace(/[*_~]/g, ' ').replace(/\s+/g, ' ').trim();
  if (s !== s.toUpperCase()) return s;
  return s.toLowerCase().replace(/\S+/g, (w, i) => (i && SMALL_WORDS.has(w) ? w : w[0].toUpperCase() + w.slice(1)));
}
function chargeText(pid, invId) {
  const p = get(pid), s = personSummary(pid), pix = get('me')?.pix;
  const parts = invId === 'avulsas' ? [] : invId ? s.perInv.filter(x => x.inv.id === invId) : s.perInv.filter(x => x.s - x.paid > 0);
  const av = s.avulsas && (invId === 'avulsas' || (!invId && s.avulsas.s - s.avulsas.paid > 0)) ? s.avulsas : null;
  let t = `Oi, ${p.name.split(' ')[0]}! Tudo bem? Segue o resumo ${parts.length ? 'das suas compras no meu cartão' : 'do que ficou pendente'}:`;
  for (const x of parts) {
    t += `\n\n💳 ${invoiceName(x.inv)} (vence ${fmtDate(x.inv.due)})`;
    for (const { it, v } of x.lines) { const rl = personReceiptLines(it, pid).map(niceDesc); t += `\n• ${fmtDay(it.date)} ${niceDesc(it.desc)}: ${fmt(v)}${rl.length ? `\n   (${rl.join(', ')})` : ''}`; }
    t += `\nSubtotal: ${fmt(x.s)}${x.paid ? ` · já pago: ${fmt(x.paid)}` : ''}`;
  }
  if (av) {
    t += `\n\n📝 Outras despesas`;
    for (const d of av.debts) t += `\n• ${fmtDay(d.date)} ${niceDesc(d.desc)}: ${fmt(d.amount)}`;
    if (av.paid) t += `\nSubtotal: ${fmt(av.s)} · já pago: ${fmt(av.paid)}`;
  }
  const total = invId === 'avulsas' ? av.s - av.paid : invId ? sum(parts, x => x.s - x.paid) : s.balance;
  return t + `\n\n*Total a pagar: ${fmt(total)}*${pix ? `\nPix: ${pix}` : ''}\nValeu!`;
}
function chargeModal(pid) {
  const p = get(pid), s = personSummary(pid), hasPix = !!get('me')?.pix;
  const d = openModal({
    title: 'Cobrança · ' + p.name,
    body: field('Quais faturas', `<select name="inv"><option value="">Tudo em aberto</option>${s.avulsas ? '<option value="avulsas">Só cobranças avulsas</option>' : ''}${s.perInv.slice().reverse().map(x => `<option value="${esc(x.inv.id)}">${esc(invoiceName(x.inv))}</option>`).join('')}</select>`)
      + '<pre class="msg" data-msg></pre>'
      + (hasPix ? '' : `<p class="small muted">Dica: cadastre sua chave Pix em Ajustes › Pessoas › Eu para ela ir junto na mensagem.</p>`)
      + (p.phone ? '' : `<p class="small muted">${esc(p.name)} não tem WhatsApp cadastrado: o WhatsApp vai pedir para você escolher o contato.</p>`),
    extra: `<button type="button" class="btn" data-copy>${ic('copy')}Copiar</button>${navigator.share ? `<button type="button" class="btn" data-share>${ic('share')}Compartilhar</button>` : ''}<button type="button" class="btn primary" data-wa>${ic('send')}WhatsApp</button>`,
  });
  const f = $('form', d), msg = () => chargeText(pid, f.inv.value || null);
  const show = () => { $('[data-msg]', d).textContent = msg(); };
  const sent = async () => { p.lastCharge = today(); await save(p); render(); };
  f.inv.onchange = show; show();
  $('[data-copy]', d).onclick = () => navigator.clipboard.writeText(msg()).then(() => { toast('Mensagem copiada'); sent(); }, () => toast('Não foi possível copiar. Selecione o texto e copie manualmente.'));
  const sh = $('[data-share]', d); if (sh) sh.onclick = () => navigator.share({ text: msg() }).then(sent, () => {});
  $('[data-wa]', d).onclick = () => {
    let ph = (p.phone || '').replace(/\D/g, ''); if (ph && ph.length <= 11) ph = '55' + ph;
    window.open(`https://wa.me/${ph}?text=${encodeURIComponent(msg())}`, '_blank', 'noopener'); sent();
  };
}

function accountModal(a = { kind: 'card' }) {
  const isNew = !a.id;
  const d = openModal({
    title: isNew ? 'Novo cartão ou conta' : 'Editar ' + a.name, extra: isNew ? '' : delBtn,
    body: field('Nome', `<input type="text" name="name" required value="${esc(a.name || '')}" placeholder="Ex.: Nubank">`)
      + `<div class="grid">${field('Tipo', `<select name="kind"><option value="card" ${a.kind === 'card' ? 'selected' : ''}>Cartão de crédito</option><option value="bank" ${a.kind === 'bank' ? 'selected' : ''}>Conta / carteira</option></select>`)}
        ${field('Dia de vencimento (cartão)', `<input type="number" name="due" min="1" max="31" value="${esc(a.dueDay || '')}">`)}</div>`,
    onSave: f => save({ ...a, id: a.id || uid(), t: 'account', name: f.name.value.trim(), kind: f.kind.value, dueDay: +f.due.value || null }),
  });
  onDelete(d, async () => {
    if (list('invoice').some(i => i.cardId === a.id) || list('tx').some(x => x.accountId === a.id)) { toast(`${a.name} está em uso por faturas ou lançamentos.`); return false; }
    if (!(await confirmDel(a.name))) return false; await remove(a.id);
  });
}
function categoryModal(c = {}) {
  const d = openModal({
    title: c.id ? 'Editar categoria' : 'Nova categoria', extra: c.id ? delBtn : '',
    body: field('Nome', `<input type="text" name="name" required value="${esc(c.name || '')}">`),
    onSave: f => save({ ...c, id: c.id || uid(), t: 'category', name: f.name.value.trim() }),
  });
  onDelete(d, async () => { if (!(await confirmDel('a categoria ' + c.name, 'Os lançamentos dela ficam sem categoria.'))) return false; await remove(c.id); });
}

// ============================================================ sincronização por arquivo
async function exportSync(mode) {
  const withFiles = $('#syncFiles')?.checked ?? true;
  toast('Gerando arquivo…');
  const files = withFiles ? await DB.allFiles() : [];
  const auth = await DB.raw('meta', 'auth');
  const e = await Crypt.enc({ device: deviceName(), exportedAt: Date.now(), records: [...S.values()], files });
  const text = JSON.stringify({ app: 'carteira-sync', v: 1, salt: auth.salt, iter: auth.iter, iv: toB64(e.iv), ct: toB64(e.ct) });
  const name = `carteira-${deviceName().replace(/[^\w-]+/g, '_')}-${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')}`;
  if (mode === 'share') {
    // .txt: Android só compartilha tipos de arquivo conhecidos; a importação aceita os dois.
    await navigator.share({ files: [new File([text], name + '.txt', { type: 'text/plain' })], title: 'Carteira – sincronização' });
  } else {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name + '.json';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  localStorage.setItem('carteira.lastExport', Date.now()); localStorage.setItem('carteira.dirty', 0);
  toast('Arquivo exportado. Importe-o no outro aparelho.'); render();
}
const validRec = r => r && typeof r.id === 'string' && r.id.length < 100 && TYPES.includes(r.t) && Number.isFinite(r.updatedAt);
const validFile = f => f && typeof f.id === 'string' && Number.isFinite(f.updatedAt) && (f.deleted || (typeof f.data === 'string' && /^data:(image\/|application\/pdf|text\/xml|application\/xml)/.test(f.data)));
async function importSync(file) {
  let j;
  try { j = JSON.parse(await file.text()); } catch { j = null; }
  if (j?.app !== 'carteira-sync') { toast('Este arquivo não é uma sincronização da Carteira.'); return; }
  const auth = await DB.raw('meta', 'auth');
  let key = Crypt.key;
  if (j.salt !== auth.salt || j.iter !== auth.iter) {
    const pw = await askPassword('O arquivo foi criado com outra senha. Digite a senha do aparelho que gerou o arquivo.'); if (pw == null) return;
    toast('Verificando senha…'); key = await Crypt.derive(pw, fromB64(j.salt), j.iter);
  }
  let data;
  try { data = await Crypt.dec({ iv: fromB64(j.iv), ct: fromB64(j.ct) }, key); } catch { toast('Senha incorreta ou arquivo corrompido. Nada foi alterado.'); return; }
  const recs = (data.records || []).filter(r => validRec(r) && (!S.has(r.id) || r.updatedAt > S.get(r.id).updatedAt));
  const localFiles = new Map((await DB.rawAll('files')).map(r => [r.id, r.u]));
  const files = (data.files || []).filter(f => validFile(f) && !(localFiles.get(f.id) >= f.updatedAt));
  if (recs.length) { recs.forEach(r => S.set(r.id, r)); await DB.putRecs(recs); }
  if (files.length) await DB.putFiles(files);
  const m = `Mesclado de "${data.device}": ${recs.length} registros e ${files.length} fotos atualizados.`;
  localStorage.setItem('carteira.lastImport', Date.now()); localStorage.setItem('carteira.lastImportMsg', m);
  await extendSeries(); toast(m); render();
}

// ============================================================ senha / bloqueio
async function setAuth(pw) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await Crypt.derive(pw, salt, ITER);
  const check = await Crypt.enc('carteira-ok', key);
  return { key, auth: { id: 'auth', salt: toB64(salt), iter: ITER, iv: check.iv, ct: check.ct } };
}
// Sessão: mantém desbloqueado ao atualizar a página; some ao fechar o app/aba, ao bloquear ou após 5 min em segundo plano.
const SESSION = 'carteira.session';
async function keepSession(key) { try { sessionStorage.setItem(SESSION, toB64(new Uint8Array(await crypto.subtle.exportKey('raw', key)))); } catch { /* sem sessão: pede a senha ao recarregar */ } }
async function sessionKey(auth) {
  const raw = sessionStorage.getItem(SESSION); if (!raw) return null;
  try {
    const key = await crypto.subtle.importKey('raw', fromB64(raw), { name: 'AES-GCM' }, true, ['encrypt', 'decrypt']);
    if ((await Crypt.dec(auth, key)) === 'carteira-ok') return key;
  } catch { /* chave antiga ou inválida */ }
  sessionStorage.removeItem(SESSION); return null;
}
function lockNow() { sessionStorage.removeItem(SESSION); location.reload(); }
async function unlockWith(pw, auth) {
  const key = await Crypt.derive(pw, fromB64(auth.salt), auth.iter);
  try { if ((await Crypt.dec(auth, key)) === 'carteira-ok') return key; } catch { /* senha errada */ }
  return null;
}
function changePwModal() {
  openModal({
    title: 'Trocar senha', saveLabel: 'Trocar',
    body: field('Senha atual', '<input type="password" name="old" required autocomplete="current-password">')
      + field('Nova senha (mín. 6 caracteres)', '<input type="password" name="n1" required minlength="6" autocomplete="new-password">')
      + field('Repita a nova senha', '<input type="password" name="n2" required minlength="6" autocomplete="new-password">')
      + '<p class="small muted">Arquivos de sincronização antigos continuam abrindo com a senha antiga. Use a mesma senha nos dois aparelhos para não precisar digitá-la ao importar.</p>',
    async onSave(f) {
      if (f.n1.value !== f.n2.value) return fieldErr(f.n2, 'As senhas não conferem.');
      if (!(await unlockWith(f.old.value, await DB.raw('meta', 'auth')))) return fieldErr(f.old, 'Senha atual incorreta.');
      toast('Recriptografando dados…');
      const files = await DB.allFiles();
      const { key, auth } = await setAuth(f.n1.value);
      const old = Crypt.key; Crypt.key = key;
      try {
        const recRows = await DB.encRows([...S.values()]), fileRows = await DB.encRows(files, x => ({ u: x.updatedAt }));
        // uma única transação: ou tudo fica com a senha nova, ou nada muda
        await DB.run(['recs', 'files', 'meta'], 'readwrite', t => {
          recRows.forEach(r => t.objectStore('recs').put(r)); fileRows.forEach(r => t.objectStore('files').put(r)); t.objectStore('meta').put(auth);
        });
      } catch (err) { Crypt.key = old; throw err; }
      await keepSession(key); toast('Senha alterada');
    },
  });
}

async function enter() {
  for (const r of await DB.rawAll('recs')) S.set(r.id, await Crypt.dec(r));
  await ensureSeeds(); await extendSeries(); await keepSession(Crypt.key);
  navigator.storage?.persist?.();
  $('#splash').classList.add('hidden'); $('#app').classList.remove('hidden');
  render();
}
async function boot() {
  $$('[data-ic]').forEach(e => { e.innerHTML = ic(e.dataset.ic); });
  setupTips(); applyTheme(); matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
  addEventListener('scroll', () => $('header.top').classList.toggle('scrolled', scrollY > 4), { passive: true });
  const msg = $('#splashMsg'), form = $('#lockForm'), err = $('#lockErr'), btn = $('#lockBtn');
  if (!window.isSecureContext || !crypto.subtle) { msg.textContent = 'Abra o app por https:// (ou pelo arquivo index.html local).'; return; }
  try { await DB.open(); } catch (e) { msg.textContent = 'Não foi possível abrir o armazenamento deste navegador. ' + errMsg(e); return; }
  let auth = await DB.raw('meta', 'auth');
  const creating = !auth;
  if (auth && (Crypt.key = await sessionKey(auth))) { try { await enter(); return; } catch { Crypt.key = null; S.clear(); } }
  msg.textContent = creating ? 'Crie uma senha para proteger seus dados. Use a mesma no PC e no celular.' : 'Digite sua senha';
  $('#splashWarn').classList.toggle('hidden', !creating);
  $('#pw2').classList.toggle('hidden', !creating); $('#pw2').required = creating;
  $('#pw1').autocomplete = creating ? 'new-password' : 'current-password';
  btn.textContent = creating ? 'Criar senha e entrar' : 'Entrar';
  $('#resetBtn').classList.toggle('hidden', creating);
  form.classList.remove('hidden'); $('#pw1').focus();
  $('#pwShow').onclick = () => {
    const show = $('#pw1').type === 'password';
    ['#pw1', '#pw2'].forEach(s => { $(s).type = show ? 'text' : 'password'; });
    $('#pwShow').setAttribute('aria-pressed', show); $('#pwShow').lastChild.textContent = show ? 'Ocultar' : 'Mostrar';
  };
  form.onsubmit = async e => {
    e.preventDefault(); err.textContent = ''; btn.disabled = true; btn.textContent = 'Abrindo…';
    try {
      const pw = $('#pw1').value;
      if (creating) {
        if (pw.length < 6) throw uerr('Use pelo menos 6 caracteres.');
        if (pw !== $('#pw2').value) throw uerr('As senhas não conferem.');
        const r = await setAuth(pw); await DB.run('meta', 'readwrite', t => { t.objectStore('meta').put(r.auth); }); Crypt.key = r.key;
      } else {
        Crypt.key = await unlockWith(pw, auth);
        if (!Crypt.key) throw uerr('Senha incorreta.');
      }
      await enter();
    } catch (ex) {
      err.textContent = errMsg(ex); btn.disabled = false; btn.textContent = creating ? 'Criar senha e entrar' : 'Entrar';
    }
  };
  $('#resetBtn').onclick = async () => {
    const v = await appDialog({ title: 'Apagar os dados deste aparelho?', danger: true, ok: 'Apagar tudo',
      msg: 'Isto apaga todos os dados deste aparelho. Outros aparelhos e arquivos de sincronização não são afetados. Digite APAGAR para confirmar.',
      input: { placeholder: 'APAGAR', label: 'Digite APAGAR' } });
    if (v?.trim().toUpperCase() !== 'APAGAR') return;
    DB.db.close(); await new Promise(r => { const q = indexedDB.deleteDatabase('carteira'); q.onsuccess = q.onerror = q.onblocked = r; });
    localStorage.removeItem('carteira.dirty'); lockNow();
  };
  $('#capInput').onchange = async e => {
    const file = e.target.files[0]; e.target.value = ''; if (!file) return;
    try { captureModal({ date: today(), data: await compressImage(file) }); } catch (ex) { toast(errMsg(ex)); }
  };
}
// bloqueia sozinho após 5 minutos em segundo plano
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenAt = Date.now();
  else if (Crypt.key && hiddenAt && Date.now() - hiddenAt > 5 * 60 * 1000) lockNow();
});
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
boot();
