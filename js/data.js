'use strict';
/* Carteira — modelo de dados: padrões, migração, saldos, faturas de cartão, recorrências e leitura de extratos.

   account  { name, icon, color, initial, excludeTotal, archived }
   card     { name, color, limit, closeDay, dueDay, payAccountId, archived }
   category { name, kind:'out'|'in', color, icon, parentId, archived }
   tag      { name }
   tx       { kind:'out'|'in'|'transfer'|'invpay', desc, amount>0, date, paid,
              accountId | cardId (+invoice 'AAAA-MM'), toAccountId (transferência), categoryId, tags[], note,
              seriesId, seriesOpen, seriesDay, inst:{i,n} }
              invpay = pagamento de fatura: sai de accountId, abate a fatura cardId/invoice.
   event    { title, date, time, note, done }   (compromissos da agenda)
   budget   { categoryId, amount }              (limite mensal de gastos)  */

const OLD_TYPES = ['invoice', 'item', 'payment', 'capture', 'debt'];

// ============================================================ padrões
const CAT_OUT = [
  ['Alimentação', '#e0487f', 'food'], ['Assinaturas e serviços', '#6b5bd6', 'sub'], ['Bares e restaurantes', '#5a35c4', 'bar'],
  ['Casa', '#3f8ddb', 'home'], ['Compras', '#c43d7a', 'bag'], ['Cuidados pessoais', '#ef5b5b', 'person'],
  ['Dívidas e empréstimos', '#f07c7c', 'debt'], ['Educação', '#3d4fb5', 'edu'], ['Família e filhos', '#3fb865', 'family'],
  ['Impostos e taxas', '#ef9a86', 'tax'], ['Investimentos', '#e2709c', 'invest'], ['Lazer e hobbies', '#2f8a4c', 'fun'],
  ['Mercado', '#f07345', 'cart'], ['Outros', '#8c95a3', 'dots'], ['Pets', '#f2a516', 'pet'], ['Presentes e doações', '#4053c2', 'gift'],
  ['Roupas', '#c2410c', 'shirt'], ['Saúde', '#2f9be0', 'health'], ['Trabalho', '#344aa8', 'work'], ['Transporte', '#5f98e0', 'bus'],
  ['Viagem', '#0e9f8e', 'plane'],
];
const CAT_IN = [
  ['Salário', '#0e9f6e', 'money'], ['Renda extra', '#22a55a', 'work'], ['Rendimentos', '#1866d6', 'invest'],
  ['Presentes', '#4053c2', 'gift'], ['Reembolsos', '#0e7f8f', 'sync'], ['Vendas', '#c2410c', 'bag'], ['Outras receitas', '#8c95a3', 'dots'],
];
const SEED = [
  ...CAT_OUT.map(([name, color, icon]) => ({ id: 'c-' + slug(name), t: 'category', kind: 'out', name, color, icon })),
  ...CAT_IN.map(([name, color, icon]) => ({ id: 'ci-' + slug(name), t: 'category', kind: 'in', name, color, icon })),
];
// ids fixos e updatedAt=1: todo aparelho cria os mesmos registros e qualquer edição real prevalece na sincronização.
async function ensureSeeds() {
  const add = SEED.filter(r => !S.has(r.id));
  if (!list('account').length && !S.has('acc-carteira')) add.push({ id: 'acc-carteira', t: 'account', name: 'Carteira', icon: 'wallet', color: '#1866d6', initial: 0 });
  if (add.length) { add.forEach(r => { r.updatedAt = 1; S.set(r.id, r); }); await DB.putRecs(add); }
}

// ============================================================ migração da versão anterior (v6)
const OLD_CAT = { mercado: 'c-mercado', alimentacao: 'c-alimentacao', transporte: 'c-transporte', moradia: 'c-casa', contasdacasa: 'c-casa', saude: 'c-saude',
  lazer: 'c-lazer-e-hobbies', educacao: 'c-educacao', assinaturas: 'c-assinaturas-e-servicos', salario: 'ci-salario', outros: 'c-outros' };
/** Converte dados antigos (gastos/contas a pagar, faturas compartilhadas) para o modelo novo. Idempotente e determinística:
    dois aparelhos migrando o mesmo dado geram os mesmos ids, então a sincronização não duplica nada. */
async function migrate() {
  const upd = [], del = [];
  const oldCards = new Map([...S.values()].filter(r => !r.deleted && r.t === 'account' && r.kind === 'card').map(r => [r.id, r]));
  const cardId = id => oldCards.has(id) ? 'm7-' + id : (get('m7-' + id)?.t === 'card' ? 'm7-' + id : null);
  for (const c of oldCards.values()) {
    const due = +c.dueDay || 10;
    if (!get('m7-' + c.id)) upd.push({ id: 'm7-' + c.id, t: 'card', name: c.name, color: '#1866d6', limit: 0, dueDay: due, closeDay: ((due + 23) % 31) || 31, payAccountId: null });
    del.push(c.id);
  }
  for (const a of list('account')) if (a.kind === 'bank' || a.initial == null) { if (!oldCards.has(a.id)) upd.push({ ...a, kind: undefined, icon: a.icon || 'bank', color: a.color || '#1866d6', initial: a.initial || 0 }); }
  const catMap = id => id && id.startsWith('cat-') ? (OLD_CAT[id.slice(4)] || 'c-outros') : id;
  for (const c of list('category')) {
    if (c.id.startsWith('cat-')) del.push(c.id);
    else if (!c.kind) upd.push({ ...c, kind: list('tx').filter(x => x.categoryId === c.id).every(x => x.kind === 'in') && list('tx').some(x => x.categoryId === c.id) ? 'in' : 'out', color: c.color || '#8c95a3', icon: c.icon || 'dots' });
  }
  for (const x of list('tx')) {
    let y = null; const cid = x.accountId && cardId(x.accountId);
    if (cid) { y = { ...x, accountId: null, cardId: cid, paid: true }; }
    if (x.categoryId?.startsWith('cat-')) { y = y || { ...x }; y.categoryId = catMap(x.categoryId); }
    if (x.fileId || x.group) { y = y || { ...x }; delete y.fileId; if (x.group && !x.seriesId) y.seriesId = x.group; delete y.group; }
    if (y) { if (y.cardId) y.invoice = invoiceMonthFor(get(y.cardId) || upd.find(c => c.id === y.cardId), y.date); upd.push(y); }
  }
  // faturas antigas: as compras viram lançamentos do cartão; a divisão entre pessoas é descartada
  for (const inv of list('invoice')) {
    const cid = cardId(inv.cardId);
    const items = list('item').filter(i => i.invoiceId === inv.id);
    if (cid) {
      for (const it of items) if (!S.has('m7-' + it.id)) upd.push({ id: 'm7-' + it.id, t: 'tx', kind: it.amount < 0 ? 'in' : 'out', amount: Math.abs(it.amount), desc: it.desc, date: it.date || withDay(inv.month, 1), cardId: cid, invoice: inv.month, paid: true, categoryId: null, tags: [] });
      if (inv.paid && !S.has('m7p-' + inv.id)) upd.push({ id: 'm7p-' + inv.id, t: 'tx', kind: 'invpay', amount: Math.max(0, sum(items)), desc: 'Pagamento de fatura', date: inv.due || withDay(inv.month, 10), cardId: cid, invoice: inv.month, accountId: null, paid: true });
    }
    del.push(inv.id, ...items.map(i => i.id));
  }
  // cobranças avulsas e pagamentos de pessoas (v6) viram lançamentos de pessoa sem movimentar conta
  for (const r of S.values()) if (!r.deleted && (r.t === 'debt' || r.t === 'payment') && r.personId && get(r.personId) && r.amount > 0 && !S.has('m7-' + r.id))
    upd.push({ id: 'm7-' + r.id, t: 'tx', kind: r.t === 'debt' ? 'lend' : 'repay', amount: r.amount, desc: r.desc || r.note || (r.t === 'debt' ? 'Cobrança' : 'Pagamento recebido'), date: r.date || today(), personId: r.personId, accountId: null, paid: true });
  for (const r of S.values()) if (!r.deleted && ['payment', 'capture', 'debt', 'item'].includes(r.t)) del.push(r.id);
  for (const r of S.values()) if (!r.deleted && r.t === 'person' && r.id === 'me') del.push(r.id);
  const delSet = [...new Set(del)].filter(id => get(id));
  if (upd.length) await save(...upd);
  if (delSet.length) await remove(...delSet);
  return upd.length + delSet.length;
}

// ============================================================ consultas
const byName = (a, b) => a.name.localeCompare(b.name, 'pt-BR');
const accounts = (all = false) => list('account').filter(a => all || !a.archived).sort(byName);
const cards = (all = false) => list('card').filter(c => all || !c.archived).sort(byName);
const cats = kind => list('category').filter(c => !c.archived && (!kind || c.kind === kind)).sort(byName);
const topCats = kind => cats(kind).filter(c => !c.parentId);
const subCats = pid => cats().filter(c => c.parentId === pid);
const tags = () => list('tag').sort(byName);
const people = () => list('person').sort(byName);
const rootCat = id => { const c = get(id); return c?.parentId ? get(c.parentId) || c : c; };
const catName = id => { const c = get(id); if (!c) return 'Sem categoria'; const p = c.parentId && get(c.parentId); return p ? `${p.name} › ${c.name}` : c.name; };
const originName = x => x.cardId ? get(x.cardId)?.name || 'Cartão' : get(x.accountId)?.name || '—';
const txs = () => list('tx');
const inMonth = (x, ym) => x.date.slice(0, 7) === ym;
/** Despesa/receita "realizada": compras no cartão contam na data da compra; nas contas, só quando pagas. */
const done = x => x.cardId ? true : !!x.paid;
const isExpense = x => x.kind === 'out';
/** Parte da despesa que é sua (o resto alguém te deve). */
const myPart = x => x.kind === 'out' && x.personId ? Math.max(0, x.amount - (x.share || 0)) : x.amount;
const isIncome = x => x.kind === 'in' && !x.cardId;

// ============================================================ saldos
function delta(x, accId) {
  if (x.kind === 'in' && x.accountId === accId) return x.amount;
  if (x.kind === 'out' && x.accountId === accId) return -x.amount;
  if (x.kind === 'transfer') return (x.toAccountId === accId ? x.amount : 0) - (x.accountId === accId ? x.amount : 0);
  if ((x.kind === 'invpay' || x.kind === 'lend') && x.accountId === accId) return -x.amount;
  if (x.kind === 'repay' && x.accountId === accId) return x.amount;
  return 0;
}
/** Saldo da conta até a data (inclusive). Com `forecast`, inclui o que ainda não foi pago/recebido. */
function balance(acc, until = '9999-12-31', forecast = false) {
  let b = acc.initial || 0;
  for (const x of txs()) if (x.date <= until && (forecast || x.paid || x.kind === 'invpay')) b += delta(x, acc.id);
  return b;
}
const totalAccs = () => accounts().filter(a => !a.excludeTotal);

// ============================================================ pessoas (empréstimos e valores a receber)
/** Movimentos de uma pessoa: + ela te deve, − você recebeu/ela te emprestou. */
function personMoves(pid) {
  const out = [];
  for (const x of txs()) {
    if (x.personId !== pid) continue;
    if (x.kind === 'out' && x.share > 0) out.push({ x, v: x.share });
    else if (x.kind === 'lend' && (x.paid || !x.accountId)) out.push({ x, v: x.amount });
    else if (x.kind === 'repay' && (x.paid || !x.accountId)) out.push({ x, v: -x.amount });
  }
  return out.sort((a, b) => a.x.date.localeCompare(b.x.date) || (a.x.createdAt || 0) - (b.x.createdAt || 0));
}
const personBalance = pid => sum(personMoves(pid), m => m.v);
/** Total que os outros te devem (positivo) e que você deve (negativo, em módulo). */
function peopleTotals() {
  let owed = 0, owe = 0;
  for (const p of people()) { const b = personBalance(p.id); if (b > 0) owed += b; else owe -= b; }
  return { owed, owe };
}
const totalBalance = (until, forecast) => sum(totalAccs(), a => balance(a, until, forecast));

// ============================================================ cartões e faturas
/** Data de fechamento da fatura do mês `ym` (mês do vencimento). */
function closeDate(card, ym) { const cm = card.dueDay > card.closeDay ? ym : addMonths(ym, -1); return withDay(cm, card.closeDay); }
/** Fatura em que uma compra cai: a primeira cujo fechamento é depois da data da compra. */
function invoiceMonthFor(card, date) {
  if (!card) return date.slice(0, 7);
  for (let i = -1, ym = date.slice(0, 7); i < 3; i++) { const m = addMonths(ym, i); if (date < closeDate(card, m)) return m; }
  return addMonths(date.slice(0, 7), 1);
}
function invoice(card, ym) {
  const items = txs().filter(x => x.cardId === card.id && x.invoice === ym && (x.kind === 'out' || x.kind === 'in')).sort((a, b) => a.date.localeCompare(b.date));
  const payments = txs().filter(x => x.kind === 'invpay' && x.cardId === card.id && x.invoice === ym);
  const total = sum(items, x => x.kind === 'out' ? x.amount : -x.amount), paid = sum(payments);
  const due = withDay(ym, card.dueDay), close = closeDate(card, ym), t = today();
  const status = total > 0 && paid >= total ? 'paga' : total <= 0 && t >= close ? (items.length ? 'paga' : 'vazia') : t < close ? 'aberta' : t > due ? 'atrasada' : 'fechada';
  return { card, ym, items, payments, total, paid, rest: Math.max(0, total - paid), due, close, status };
}
/** Fatura "atual": a primeira ainda não paga a partir da que está aberta hoje. */
function currentInvoiceMonth(card) {
  const open = invoiceMonthFor(card, today());
  for (let i = -3; i < 0; i++) { const inv = invoice(card, addMonths(open, i)); if (inv.rest > 0) return inv.ym; }
  return open;
}
function cardUsed(card) {
  let u = 0;
  for (const x of txs()) if (x.cardId === card.id) u += x.kind === 'out' ? x.amount : -x.amount;
  return Math.max(0, u);
}
const INV_LABEL = { aberta: 'Aberta', fechada: 'Fechada', atrasada: 'Vencida', paga: 'Paga', vazia: 'Sem compras' };

// ============================================================ contas a pagar / receber
/** Pendências até o fim do mês `ym` (inclui atrasadas de meses anteriores). Faturas entram como uma linha só. */
function pending(kind, ym = today().slice(0, 7)) {
  const end = withDay(ym, 31);
  const rows = txs().filter(x => x.kind === kind && !x.paid && !x.cardId && x.date <= end)
    .map(x => ({ kind: 'tx', id: x.id, desc: x.desc, date: x.date, amount: x.amount, x }));
  if (kind === 'out') for (const c of cards()) for (let i = -6; i <= 0; i++) {
    const inv = invoice(c, addMonths(ym, i));
    if (inv.rest > 0 && inv.due <= end && inv.status !== 'aberta') rows.push({ kind: 'inv', id: c.id, ym: inv.ym, desc: 'Fatura ' + c.name, date: inv.due, amount: inv.rest });
    else if (inv.rest > 0 && inv.ym === ym) rows.push({ kind: 'inv', id: c.id, ym: inv.ym, desc: 'Fatura ' + c.name + ' (aberta)', date: inv.due, amount: inv.rest });
  }
  return rows.sort((a, b) => a.date.localeCompare(b.date));
}
const isLate = (date, paid) => !paid && date < today();

// ============================================================ recorrências (fixas e parceladas)
// Cada ocorrência é um lançamento comum com seriesId. Fixas sem fim têm ids determinísticos (série-AAAA-MM)
// para que dois aparelhos gerando o mesmo mês não dupliquem na sincronização.
const occId = (sid, ym) => `${sid}-${ym}`;
const seriesItems = sid => txs().filter(x => x.seriesId === sid).sort((a, b) => a.date.localeCompare(b.date));
async function extendSeries() {
  const horizon = addMonths(today().slice(0, 7), 11), add = [], last = new Map();
  for (const x of txs()) if (x.seriesOpen && x.seriesId) { const a = last.get(x.seriesId); if (!a || x.date > a.date) last.set(x.seriesId, x); }
  for (const [sid, l] of last) {
    if (seriesItems(sid).some(x => x.seriesOpen === false)) continue;
    for (let ym = addMonths(l.date.slice(0, 7), 1); ym <= horizon; ym = addMonths(ym, 1)) {
      const id = occId(sid, ym); if (S.has(id)) continue; // inclui excluídos: não recria o que o usuário apagou
      const date = withDay(ym, l.seriesDay || +l.date.slice(8));
      add.push({ ...l, id, date, paid: !!l.cardId, invoice: l.cardId ? invoiceMonthFor(get(l.cardId), date) : undefined, updatedAt: 0 });
    }
  }
  if (add.length) await save(...add);
}
const seriesInfo = x => !x.seriesId ? '' : x.seriesOpen ? `Fixa · todo dia ${x.seriesDay || +x.date.slice(8)}` : x.inst ? `Parcela ${x.inst.i} de ${x.inst.n}` : 'Repetida';
/** Divide um total em n parcelas de centavos (a diferença vai na primeira). */
function splitInst(total, n) { const p = Math.floor(total / n); return Array.from({ length: n }, (_, i) => p + (i === 0 ? total - p * n : 0)); }

// ============================================================ agenda: "Dentista sexta 14h", "Reunião amanhã às 9"
function parseQuick(text, base = today()) {
  let s = ' ' + text.trim() + ' ', date = base, time = '';
  const cut = re => { const m = s.match(re); if (m) s = s.replace(m[0], ' '); return m; };
  let m;
  if ((m = cut(/\s(?:às\s|as\s)?([01]?\d|2[0-3])(?::([0-5]\d)|h([0-5]\d)?)(?=\s)/i))) time = `${pad(+m[1])}:${m[2] || m[3] || '00'}`;
  else if ((m = cut(/\s(?:às|as)\s([01]?\d|2[0-3])(?=\s)/i))) time = `${pad(+m[1])}:00`;
  if (cut(/\s(depois de amanhã|depois de amanha)\s/i)) date = addDays(base, 2);
  else if (cut(/\s(amanhã|amanha)\s/i)) date = addDays(base, 1);
  else if (cut(/\s(hoje)\s/i)) date = base;
  else if ((m = cut(/\s(?:dia\s)?(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\s/))) {
    const y = m[3] ? (m[3].length === 2 ? 2000 + +m[3] : +m[3]) : +base.slice(0, 4);
    date = `${y}-${pad(+m[2])}-${pad(+m[1])}`; if (!m[3] && date < base) date = `${y + 1}-${pad(+m[2])}-${pad(+m[1])}`;
  } else if ((m = cut(/\s(?:na\s|no\s|dia\s)?(domingo|segunda|ter[çc]a|quarta|quinta|sexta|s[áa]bado)(?:-feira)?\s/i))) {
    const w = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'].indexOf(norm(m[1]));
    const diff = ((w - weekday(base)) + 7) % 7 || 7; date = addDays(base, diff);
  } else if ((m = cut(/\sdia\s(\d{1,2})\s/i))) { const d = +m[1]; date = withDay(base.slice(0, 7), d); if (date < base) date = withDay(addMonths(base.slice(0, 7), 1), d); }
  const title = s.replace(/\s+/g, ' ').trim().replace(/^(na|no|às|as)\s|\s(na|no|às|as)$/gi, '').trim();
  return { title: title ? title[0].toUpperCase() + title.slice(1) : '', date, time };
}

// ============================================================ leitura de extratos/faturas (PDF, foto, CSV, OFX)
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
async function compressImage(file, maxPixels = 6e6, q = 0.9) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(uerr('Não consegui abrir esta imagem.')); i.src = url; });
    const sc = Math.min(1, Math.sqrt(maxPixels / (img.naturalWidth * img.naturalHeight)));
    const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * sc); c.height = Math.round(img.naturalHeight * sc);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', q);
  } finally { URL.revokeObjectURL(url); }
}
async function readText(file) {
  const buf = await file.arrayBuffer();
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('windows-1252').decode(buf); }
}
const MES = { JAN: 1, FEV: 2, MAR: 3, ABR: 4, MAI: 5, JUN: 6, JUL: 7, AGO: 8, SET: 9, OUT: 10, NOV: 11, DEZ: 12 };
/** "05/11", "05/11/24", "05 NOV", "2024-11-05" → ISO; ano inferido pelo mês de referência quando ausente. */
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
  for (const line of lines) for (const m of line.matchAll(re)) {
    const date = parseDate(m[1], month); const desc = m[2].trim(); const amount = parseMoney(m[4] || m[3]);
    if (!date || amount == null || !/[a-zà-ú]{2}/i.test(desc)) continue;
    rows.push({ date, desc, amount });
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
/** Faturas: compras positivas. Se a maioria vier negativa (padrão de OFX/alguns CSV), inverte tudo. */
function normalizeSigns(rows, forCard) {
  if (forCard && rows.filter(r => r.amount < 0).length > rows.length / 2) rows.forEach(r => { r.amount = -r.amount; });
  return rows.map(r => ({ ...r, include: !(forCard && SKIP_INV.test(r.desc)) }));
}
/** Lê um arquivo de fatura (cartão) ou extrato (conta). Valores: positivo = despesa no cartão; no extrato, negativo = saída. */
async function readStatement(file, month, forCard, onProgress) {
  const n = file.name.toLowerCase();
  let rows;
  if (n.endsWith('.ofx')) rows = parseOFX(await readText(file), month);
  else if (/\.(csv|txt)$/.test(n)) rows = parseCSV(await readText(file), month);
  else if (n.endsWith('.pdf') || file.type === 'application/pdf') { onProgress('Lendo PDF…'); rows = parseInvoiceLines(await pdfToLines(file), month); }
  else if (file.type.startsWith('image/')) rows = parseInvoiceLines(await ocrLines(await compressImage(file), onProgress), month);
  else throw uerr('Formato não suportado. Use PDF, foto, CSV ou OFX.');
  return normalizeSigns(rows, forCard);
}
/** Sugere a categoria pelo histórico: a mais usada em lançamentos com a mesma primeira palavra da descrição. */
function guessCategory(desc, kind) {
  const w = norm(desc).split(/[^a-z0-9]+/).filter(x => x.length > 2)[0]; if (!w) return null;
  const count = new Map();
  for (const x of txs()) if (x.kind === kind && x.categoryId && norm(x.desc).includes(w)) count.set(x.categoryId, (count.get(x.categoryId) || 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
}
