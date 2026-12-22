'use strict';
/* Carteira — navegação, ações, avisos e entrada (login). */

// ============================================================ tema e valores ocultos
function applyTheme() {
  const pref = localStorage.getItem('carteira.theme') || 'auto';
  const dark = pref === 'dark' || (pref === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  $('meta[name=theme-color]').content = dark ? '#0b0e14' : '#f4f7fb';
  $$('[data-act=theme]').forEach(b => { b.innerHTML = ic(dark ? 'sun' : 'moon') + (b.dataset.label ? `<span>${dark ? 'Tema claro' : 'Tema escuro'}</span>` : ''); b.setAttribute('aria-label', dark ? 'Usar tema claro' : 'Usar tema escuro'); });
}
const applyHidden = () => document.documentElement.classList.toggle('hide-values', localStorage.getItem('carteira.hide') === '1');

// ============================================================ renderização
const ROUTES = { inicio: 'Visão geral', lancamentos: 'Lançamentos', agenda: 'Agenda', relatorios: 'Relatórios', limites: 'Limite de gastos', contas: 'Contas', cartoes: 'Cartões', cartao: 'Cartões', pessoas: 'Pessoas', pessoa: 'Pessoas', categorias: 'Categorias', tags: 'Tags', ajustes: 'Configurações' };
let lastView = '';
function render() {
  if (!Crypt.key) return;
  const [v, ...args] = (location.hash.slice(1) || 'inicio').split('/');
  const name = views[v] ? v : 'inicio';
  const navKey = name === 'cartao' ? 'cartoes' : name === 'pessoa' ? 'pessoas' : name;
  $$('[data-nav]').forEach(a => a.setAttribute('aria-current', a.dataset.nav === navKey ? 'page' : 'false'));
  $('#tabbar [data-nav=mais]').setAttribute('aria-current', ['inicio', 'lancamentos', 'agenda'].includes(navKey) ? 'false' : 'page');
  document.title = `${ROUTES[name]} · Carteira`;
  const main = $('#view'), a = document.activeElement, fid = a && main.contains(a) && a.id, ss = fid && a.selectionStart;
  const prev = new Map($$('[data-bump]', main).map(e => [e.dataset.bump, e.textContent]));
  main.innerHTML = views[name](...args);
  if (fid) { const el = document.getElementById(fid); if (el) { el.focus({ preventScroll: true }); try { el.setSelectionRange(ss, ss); } catch { /* sem cursor */ } } }
  const key = name + '/' + args.join('/');
  if (key !== lastView) { main.classList.remove('enter'); void main.offsetWidth; main.classList.add('enter'); if (lastView) scrollTo(0, 0); lastView = key; }
  else { main.classList.remove('enter'); $$('[data-bump]', main).forEach(e => { if (prev.has(e.dataset.bump) && prev.get(e.dataset.bump) !== e.textContent) e.classList.add('bump'); }); }
  syncHint(); after(name);
  if (ui.flash) { const el = $('.flash', main); if (el) el.scrollIntoView({ block: 'center' }); setTimeout(() => { ui.flash = null; }, 0); }
}
function syncHint() {
  const n = dirty();
  $$('.sync-hint').forEach(h => { h.textContent = n ? `${n} alteraç${n > 1 ? 'ões' : 'ão'} para exportar` : 'Tudo exportado'; h.closest('button')?.classList.toggle('pending', !!n); });
}
/** Partes que dependem de leitura assíncrona. */
async function after(name) {
  if (name !== 'ajustes') return;
  const b = $('#backups');
  if (b) {
    const all = await listBackups();
    b.innerHTML = all.length ? `<ul class="list">${all.map(x => `<li>${ic('history')}<div class="main"><div class="title">${new Date(x.at).toLocaleString('pt-BR')}</div><div class="meta">${esc(x.reason)} · ${x.n} registros</div></div>
      <button class="btn sm" data-act="restore" data-id="${esc(x.id)}">Restaurar</button></li>`).join('')}</ul>` : 'Nenhuma cópia ainda. Ela é criada automaticamente antes de cada importação.';
  }
  const s = $('#storage');
  if (s && navigator.storage?.estimate) {
    const e = await navigator.storage.estimate(), persisted = await navigator.storage.persisted?.();
    s.innerHTML = `<p>${list('tx').length} lançamentos · ${S.size} registros no total. Espaço usado pelo app: <b>${(e.usage / 1048576).toFixed(1).replace('.', ',')} MB</b>${e.quota ? ` de ${(e.quota / 1073741824).toFixed(1).replace('.', ',')} GB disponíveis` : ''}.
      ${persisted ? 'O navegador marcou os dados como persistentes (não serão apagados para liberar espaço).' : ''}</p>`;
  }
}

// ============================================================ folhas (botão + e "Mais")
function sheet(title, html) {
  const d = $('#sheet');
  d.innerHTML = `<div class="sheet-in"><h2 id="sheetTitle">${esc(title)}</h2>${html}<button class="btn sheet-close" data-x>Fechar</button></div>`;
  d.onclick = e => { if (e.target === d || e.target.closest('[data-x]') || e.target.closest('a,[data-act]')) d.close(); };
  d.showModal();
}
const quickSheet = () => sheet('Adicionar', `<div class="qa">
  <button data-act="newTx" data-kind="out"><span class="sym r">${ic('up')}</span>Despesa<small>Gasto ou conta a pagar</small></button>
  <button data-act="newTx" data-kind="in"><span class="sym g">${ic('down')}</span>Receita<small>Salário, venda, reembolso</small></button>
  <button data-act="newTx" data-kind="transfer"><span class="sym b">${ic('transfer')}</span>Transferência<small>Entre suas contas</small></button>
  <button data-act="newEvent"><span class="sym t">${ic('calendar')}</span>Compromisso<small>Lembrete na agenda</small></button>
  <button class="wide" data-act="importInv"><span class="sym">${ic('upload')}</span><span>Importar fatura ou extrato<small>PDF, foto, CSV ou OFX</small></span></button></div>`);
const moreSheet = () => sheet('Mais', `<div class="more-grid">${[['relatorios', 'chart', 'Relatórios'], ['limites', 'target', 'Limite de gastos'], ['pessoas', 'users', 'Pessoas'], ['contas', 'bank', 'Contas'], ['cartoes', 'card', 'Cartões'],
  ['categorias', 'shapes', 'Categorias'], ['tags', 'tag', 'Tags'], ['ajustes', 'settings', 'Configurações']].map(([h, i, l]) => `<a href="#${h}">${dot(i, 'var(--brand)')}<span>${l}</span></a>`).join('')}
  <button data-act="theme" data-label="1"></button><button data-act="lock">${ic('lock')}<span>Bloquear</span></button></div>`);
function moreSheetOpen() { moreSheet(); applyTheme(); }

// ============================================================ ações
async function exportSync(mode) {
  toast('Gerando e verificando arquivo…');
  const { text, count, bytes } = await buildSyncFile();
  const name = `carteira-${deviceName().replace(/[^\w-]+/g, '_')}-${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')}`;
  if (mode === 'share') {
    // .txt: o Android só compartilha tipos de arquivo conhecidos; a importação aceita os dois.
    await navigator.share({ files: [new File([text], name + '.txt', { type: 'text/plain' })], title: 'Carteira – sincronização' });
  } else {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name + '.json';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  localStorage.setItem('carteira.lastExport', Date.now()); localStorage.setItem('carteira.dirty', 0);
  toast(`Arquivo verificado ✓ ${count} registros, ${(bytes / 1024).toFixed(0)} KB. Importe-o no outro aparelho.`); render();
}
async function importSync(file) {
  const text = await file.text(); let data;
  try { data = await openSyncText(text, Crypt.key); }
  catch (e) {
    if (!e.badKey) throw e;
    const j = JSON.parse(text);
    const pw = await askPassword('O arquivo foi criado com outra senha. Digite a senha do aparelho que gerou o arquivo.'); if (pw == null) return;
    toast('Verificando senha…');
    data = await openSyncText(text, await Crypt.derive(pw, fromB64(j.salt), j.iter));
  }
  const { changed, bad } = await mergeRecords(data.records);
  await migrate(); await ensureSeeds(); await extendSeries();
  localStorage.setItem('carteira.lastImport', Date.now());
  toast(`Importado de "${data.device}": ${changed} registro${changed !== 1 ? 's' : ''} atualizado${changed !== 1 ? 's' : ''}${bad ? ` (${bad} inválido${bad > 1 ? 's' : ''} ignorado${bad > 1 ? 's' : ''})` : ''}.`); render();
}
const acts = {
  go: el => { location.hash = el.dataset.href; },
  month: el => { const d = +el.dataset.d; ui.month = d ? addMonths(ui.month, d) : today().slice(0, 7); render(); },
  lock: () => lockNow(),
  theme: () => { localStorage.setItem('carteira.theme', document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'); applyTheme(); render(); },
  eye: () => { localStorage.setItem('carteira.hide', hidden() ? '0' : '1'); applyHidden(); render(); },
  side: () => { const m = !$('#app').classList.contains('mini'); $('#app').classList.toggle('mini', m); localStorage.setItem('carteira.side', m ? 'mini' : ''); },
  quick: () => quickSheet(),
  more: () => moreSheetOpen(),
  print: () => print(),
  newTx: el => {
    if (!accounts().length) { toast('Cadastre uma conta primeiro.'); return accountModal(); }
    const k = el.dataset.kind || 'out';
    if (k === 'transfer' && accounts().length < 2) { toast('Transferências precisam de duas contas. Cadastre a segunda.'); return accountModal(); }
    txModal({ kind: k, cardId: el.dataset.card || undefined });
  },
  editTx: el => { const x = get(el.dataset.id); if (x) txModal({ ...x }); },
  async togglePaid(el, e) {
    e?.stopPropagation();
    const r = get(el.dataset.id); if (!r) return;
    const prev = { ...r }, early = !r.paid && r.date > today();
    // pago/recebido antes do vencimento: o dinheiro mexeu hoje, então a data vira hoje (senão o saldo de hoje não muda)
    await save({ ...r, paid: !r.paid, ...(early ? { date: today(), dueDate: r.date } : {}), ...(r.paid && r.dueDate ? { date: r.dueDate, dueDate: undefined } : {}) }); render();
    toast(!r.paid ? `${r.kind === 'in' ? 'Recebido' : 'Pago'}${early ? ' hoje' : ''}: ${r.desc} · ${fmt(r.amount)}` : 'Voltou para pendente', async () => { await save(prev); });
  },
  payInv: (el, e) => { e?.stopPropagation(); invPayModal(get(el.dataset.id), el.dataset.ym); },
  importInv: el => importModal({ card: el.dataset.card, ym: el.dataset.ym }),
  filterGo: el => { ui.f = { ...F0, [el.dataset.k]: el.dataset.none != null ? '' : el.dataset.v }; ui.sel = null; location.hash = '#lancamentos'; render(); },
  clearF: () => { ui.f = { ...F0 }; render(); },
  selMode: () => { ui.sel = ui.sel ? null : new Set(); render(); },
  pick: el => { const id = el.dataset.id; ui.sel.has(id) ? ui.sel.delete(id) : ui.sel.add(id); render(); },
  selAll: () => { const ids = $$('#view li.tx').map(li => li.dataset.id); const all = ids.every(id => ui.sel.has(id)); ui.sel = new Set(all ? [] : ids); render(); },
  async bulkPaid() {
    const items = [...ui.sel].map(get).filter(x => x && !x.cardId && (x.kind === 'out' || x.kind === 'in') && !x.paid);
    if (!items.length) { toast('Os selecionados já estão pagos.'); return; }
    await save(...items.map(x => ({ ...x, paid: true }))); ui.sel = null; render();
    toast(`${items.length} marcado(s) como pago/recebido.`, async () => { await save(...items); });
  },
  bulkCat: () => bulkCatModal([...ui.sel]),
  async bulkDel() {
    const ids = [...ui.sel].filter(get); if (!ids.length) return;
    if (!(await confirmDel(`${ids.length} lançamento(s)`))) return;
    const snap = ids.map(id => ({ ...get(id) })); await remove(...ids); ui.sel = null; render();
    toast(`${ids.length} excluído(s).`, async () => { await save(...snap); });
  },
  dashCustom: () => dashModal(),
  newAccount: () => accountModal(),
  newPerson: () => personModal(),
  editPerson: el => personModal(get(el.dataset.id)),
  personMove: el => personMoveModal(get(el.dataset.id), el.dataset.kind),
  charge: el => chargePerson(get(el.dataset.id)),
  editAccount: (el, e) => { e?.stopPropagation(); accountModal(get(el.dataset.id)); },
  newCard: () => { if (!accounts().length) { toast('Cadastre uma conta primeiro (de onde a fatura será paga).'); return accountModal(); } cardModal(); },
  editCard: el => cardModal(get(el.dataset.id)),
  newCat: el => catModal({ kind: ui.ctab, parentId: el.dataset.parent || null }),
  editCat: el => catModal(get(el.dataset.id)),
  async archCat(el) { const c = get(el.dataset.id); await save({ ...c, archived: !c.archived }); render(); toast(c.archived ? 'Categoria restaurada.' : 'Categoria arquivada.'); },
  ctab: el => { ui.ctab = el.dataset.v; render(); },
  newTag: () => tagModal(),
  editTag: el => tagModal(get(el.dataset.id)),
  setBudget: el => budgetModal(el.dataset.id),
  rtab: el => { ui.rtab = el.dataset.v; render(); },
  rkind: el => { ui.rkind = el.dataset.v; render(); },
  runpaid: el => { ui.runpaid = el.checked; render(); },
  racc: el => { ui.racc = el.dataset.v || null; render(); },
  cfg: el => { ui.cfg = el.dataset.v; render(); },
  syncPage: () => { ui.cfg = 'sync'; if (location.hash === '#ajustes') render(); else location.hash = '#ajustes'; },
  agF: el => { ui.ag[el.dataset.v] = !ui.ag[el.dataset.v]; render(); },
  agDay: el => { ui.agDay = el.dataset.v; if (!el.dataset.v.startsWith(ui.month)) ui.month = el.dataset.v.slice(0, 7); render(); if (matchMedia('(max-width: 899px)').matches) $('.dayp')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); },
  newEvent: el => eventModal({ date: el.dataset.date || ui.agDay }),
  editEvent: el => eventModal(get(el.dataset.id)),
  async doneEvent(el, e) { e?.stopPropagation(); const ev = get(el.dataset.id); await save({ ...ev, done: !ev.done }); render(); },
  export: el => exportSync(el.dataset.mode).catch(err => { if (err.name !== 'AbortError') toast(errMsg(err)); }),
  async restore(el) {
    if (!(await appDialog({ title: 'Restaurar esta cópia?', msg: 'Os dados atuais deste aparelho serão trocados pelos da cópia. Antes disso, o app guarda uma cópia do estado atual.', ok: 'Restaurar' }))) return;
    await restoreBackup(el.dataset.id); await ensureSeeds(); markDirty(1); toast('Cópia restaurada.'); render();
  },
  changePw: () => changePwModal(),
  async notify() { const p = await Notification.requestPermission(); setPref('notify', p === 'granted'); render(); if (p === 'granted') checkAlerts(true); },
  async wipeTx() {
    const v = await appDialog({ title: 'Excluir todos os lançamentos?', danger: true, ok: 'Excluir tudo', msg: 'Lançamentos e compromissos serão excluídos (contas, cartões, categorias e tags ficam). Digite EXCLUIR para confirmar.', input: { placeholder: 'EXCLUIR' } });
    if (v?.trim().toUpperCase() !== 'EXCLUIR') return;
    await snapshot('antes de começar do zero');
    await remove(...[...list('tx'), ...list('event')].map(x => x.id)); toast('Lançamentos excluídos. Uma cópia foi guardada em Sincronização.'); render();
  },
  async wipeAll() {
    const v = await appDialog({ title: 'Apagar os dados deste aparelho?', danger: true, ok: 'Apagar tudo', msg: 'Isto apaga todos os dados e a senha deste navegador. Outros aparelhos e arquivos exportados não são afetados. Digite APAGAR para confirmar.', input: { placeholder: 'APAGAR' } });
    if (v?.trim().toUpperCase() !== 'APAGAR') return;
    await wipeDevice();
  },
};
async function wipeDevice() {
  DB.db?.close(); await new Promise(r => { const q = indexedDB.deleteDatabase('carteira'); q.onsuccess = q.onerror = q.onblocked = r; });
  ['carteira.dirty', 'carteira.lastExport', 'carteira.lastImport', 'carteira.fails'].forEach(k => localStorage.removeItem(k)); lockNow();
}
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el || (el.closest('dialog') && !el.closest('#sheet'))) return;
  if (el.tagName === 'A' && el.getAttribute('href')) return;
  if (el.tagName === 'INPUT' && el.type !== 'checkbox') return;
  Promise.resolve(acts[el.dataset.act]?.(el, e)).catch(err => toast(errMsg(err)));
});
document.addEventListener('change', e => {
  const el = e.target;
  if (el.dataset.fk) { ui.f[el.dataset.fk] = el.value; render(); }
  else if (el.dataset.log) { ui[el.dataset.log] = el.value; render(); }
  else if (el.dataset.pref) {
    const k = el.dataset.pref, v = el.value;
    if (k === 'theme') { localStorage.setItem('carteira.theme', v); applyTheme(); }
    else if (k === 'device') localStorage.setItem('carteira.device', v.trim() || deviceName());
    else setPref(k, v === 'true' ? true : v === 'false' ? false : /^\d+$/.test(v) ? +v : v.trim());
    toast('Preferência salva.'); render();
  } else if (el.id === 'syncIn') { const f = el.files[0]; el.value = ''; if (f) importSync(f).catch(err => toast(errMsg(err))); }
});
document.addEventListener('input', e => {
  if (e.target.id !== 'txq') return;
  clearTimeout(acts.qT); acts.qT = setTimeout(() => { ui.f.q = e.target.value; render(); }, 180);
});
document.addEventListener('submit', async e => {
  const f = e.target; if (f.dataset.form !== 'quickEvent') return;
  e.preventDefault();
  const p = parseQuick(f.q.value); if (!p.title) return f.q.focus();
  await save({ id: uid(), t: 'event', title: p.title, date: p.date, time: p.time, note: '', done: false });
  ui.agDay = p.date; ui.month = p.date.slice(0, 7); render();
  toast(`“${p.title}” em ${fmtDate(p.date)}${p.time ? ' às ' + p.time : ''}.`);
});
// atalhos de teclado no PC: N = novo lançamento, / = buscar
document.addEventListener('keydown', e => {
  if (!Crypt.key || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) return;
  if (e.key === 'n' || e.key === 'N') { e.preventDefault(); acts.newTx({ dataset: { kind: 'out' } }); }
  else if (e.key === '/') { e.preventDefault(); if (location.hash !== '#lancamentos') location.hash = '#lancamentos'; setTimeout(() => $('#txq')?.focus(), 60); }
});
window.addEventListener('hashchange', () => { ui.sel = null; render(); });
function setupTips() {
  const tip = document.createElement('div'); tip.id = 'vtip'; tip.setAttribute('role', 'tooltip'); document.body.appendChild(tip);
  const show = (el, x, y) => { tip.textContent = el.dataset.tip; tip.classList.add('show');
    const w = tip.offsetWidth, h = tip.offsetHeight; tip.style.left = Math.max(8, Math.min(innerWidth - w - 8, x - w / 2)) + 'px'; tip.style.top = Math.max(8, y - h - 12) + 'px'; };
  const hide = () => tip.classList.remove('show');
  document.addEventListener('pointermove', e => { const el = e.target.closest?.('[data-tip]'); el ? show(el, e.clientX, e.clientY) : hide(); });
  document.addEventListener('focusin', e => { const el = e.target.closest?.('[data-tip]'); if (!el) return hide(); const r = el.getBoundingClientRect(); show(el, r.left + r.width / 2, r.top); });
  document.addEventListener('scroll', hide, { passive: true });
}

// ============================================================ avisos de vencimento
function checkAlerts(force = false) {
  const p = prefs(), lim = addDays(today(), +p.notifyDays || 0);
  const due = [...pending('out', lim.slice(0, 7)).filter(r => r.date <= lim), ...list('event').filter(e => !e.done && e.date === today()).map(e => ({ desc: e.title, date: e.date, ev: true }))];
  if (!due.length) return;
  const late = due.filter(r => r.date < today()).length;
  const msg = late ? `${late} conta${late > 1 ? 's' : ''} vencida${late > 1 ? 's' : ''} e ${due.length - late} para os próximos dias.` : `${due.length} ${due.length > 1 ? 'itens' : 'item'} para hoje ou os próximos dias: ${due.slice(0, 2).map(r => r.desc).join(', ')}${due.length > 2 ? '…' : ''}`;
  toast(msg);
  if (window.Notification?.permission === 'granted' && (force || localStorage.getItem('carteira.notified') !== today())) {
    localStorage.setItem('carteira.notified', today());
    try { new Notification('Carteira', { body: msg, icon: 'icons/icon-192.png', tag: 'carteira-due' }); } catch { /* alguns celulares só permitem via service worker */ navigator.serviceWorker?.ready.then(r => r.showNotification('Carteira', { body: msg, icon: 'icons/icon-192.png', tag: 'carteira-due' })).catch(() => {}); }
  }
}

// ============================================================ entrada
async function enter() {
  for (const r of await DB.rawAll('recs')) { try { S.set(r.id, await Crypt.dec(r)); } catch { console.warn('registro ilegível ignorado', r.id); } }
  ACT = (await DB.getMeta('activity')) || [];
  await migrate(); await ensureSeeds(); await extendSeries(); await keepSession(Crypt.key);
  navigator.storage?.persist?.();
  localStorage.removeItem('carteira.fails');
  $('#splash').classList.add('hidden'); $('#app').classList.remove('hidden');
  if (!location.hash) location.hash = '#inicio';
  render(); setTimeout(checkAlerts, 800);
}
function pwStrength(pw) {
  let s = 0; if (pw.length >= 8) s++; if (pw.length >= 12) s++; if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++; if (/\d/.test(pw)) s++; if (/[^\w\s]/.test(pw)) s++;
  return pw.length < 6 ? 0 : Math.min(4, Math.max(1, s));
}
async function boot() {
  $$('[data-ic]').forEach(e => { e.innerHTML = ic(e.dataset.ic); });
  setupTips(); applyTheme(); applyHidden(); matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
  if (localStorage.getItem('carteira.side') === 'mini') $('#app').classList.add('mini');
  addEventListener('scroll', () => $('header.top').classList.toggle('scrolled', scrollY > 4), { passive: true });
  const msg = $('#splashMsg'), form = $('#lockForm'), err = $('#lockErr'), btn = $('#lockBtn'), pw1 = $('#pw1'), pw2 = $('#pw2');
  if (!window.isSecureContext || !crypto.subtle) { msg.textContent = 'Abra o app por https:// (ou pelo arquivo index.html local).'; return; }
  try { await DB.open(); } catch (e) { msg.textContent = 'Não foi possível abrir o armazenamento deste navegador. ' + errMsg(e); return; }
  const auth = await DB.raw('meta', 'auth');
  const creating = !auth;
  if (auth && (Crypt.key = await sessionKey(auth))) { try { await enter(); return; } catch { Crypt.key = null; S.clear(); } }
  $('#splash').classList.add('ready');
  $('#lockTitle').textContent = creating ? 'Crie sua senha' : 'Bem-vindo de volta';
  msg.textContent = creating ? 'Ela protege seus dados neste aparelho. Use a mesma no PC e no celular.' : 'Digite sua senha para abrir a Carteira.';
  $('#splashWarn').classList.toggle('hidden', !creating); $('#pw2f').classList.toggle('hidden', !creating); pw2.required = creating;
  $('#pwMeter').classList.toggle('hidden', !creating); $('#importFirst').classList.toggle('hidden', !creating); $('#resetBtn').classList.toggle('hidden', creating);
  pw1.autocomplete = creating ? 'new-password' : 'current-password';
  const label = creating ? 'Criar senha e entrar' : 'Entrar';
  btn.querySelector('span').textContent = label;
  form.classList.remove('hidden'); pw1.focus();
  $('#pwShow').onclick = () => {
    const show = pw1.type === 'password';
    [pw1, pw2].forEach(i => { i.type = show ? 'text' : 'password'; });
    $('#pwShow').setAttribute('aria-pressed', show); $('#pwShow').innerHTML = ic(show ? 'eyeOff' : 'eye'); $('#pwShow').setAttribute('aria-label', show ? 'Ocultar senha' : 'Mostrar senha');
  };
  const caps = e => { if (e.getModifierState) $('#capsWarn').classList.toggle('hidden', !e.getModifierState('CapsLock')); };
  [pw1, pw2].forEach(i => { i.addEventListener('keyup', caps); i.addEventListener('keydown', caps); });
  if (creating) pw1.addEventListener('input', () => {
    const s = pwStrength(pw1.value), m = $('#pwMeter');
    m.dataset.s = s; $('#pwHint').textContent = ['Mínimo de 6 caracteres', 'Fraca — use mais caracteres', 'Razoável', 'Boa', 'Forte'][s];
  });
  const fails = () => JSON.parse(localStorage.getItem('carteira.fails') || '{"n":0,"t":0}');
  const busy = on => { btn.disabled = on; btn.classList.toggle('loading', on); btn.querySelector('span').textContent = on ? 'Abrindo…' : label; };
  const shake = () => { form.classList.remove('shake'); void form.offsetWidth; form.classList.add('shake'); };
  form.onsubmit = async e => {
    e.preventDefault(); err.textContent = '';
    const fl = fails(), wait = fl.n >= 5 ? Math.ceil((fl.t + 30000 * 2 ** Math.min(4, fl.n - 5) - Date.now()) / 1000) : 0;
    if (wait > 0) { err.textContent = `Muitas tentativas. Aguarde ${wait} s.`; return; }
    busy(true);
    try {
      const pw = pw1.value;
      if (creating) {
        if (pw.length < 6) throw uerr('Use pelo menos 6 caracteres.');
        if (pw !== pw2.value) throw uerr('As senhas não conferem.');
        const r = await makeAuth(pw); await DB.run('meta', 'readwrite', t => { t.objectStore('meta').put(r.auth); }); Crypt.key = r.key;
      } else {
        Crypt.key = await unlockWith(pw, auth);
        if (!Crypt.key) { localStorage.setItem('carteira.fails', JSON.stringify({ n: fl.n + 1, t: Date.now() })); throw uerr(fl.n + 1 >= 5 ? 'Senha incorreta. Aguarde alguns segundos para tentar de novo.' : 'Senha incorreta.'); }
      }
      await enter();
    } catch (ex) { err.textContent = errMsg(ex); busy(false); shake(); pw1.select(); }
  };
  // primeiro acesso neste aparelho: importar o arquivo do outro aparelho, com a senha de lá
  $('#importFirst').onclick = () => $('#firstFile').click();
  $('#firstFile').onchange = async e => {
    const file = e.target.files[0]; e.target.value = ''; if (!file) return;
    err.textContent = '';
    const pw = pw1.value || await askPassword('Digite a senha usada no aparelho que gerou o arquivo.'); if (!pw) return;
    busy(true);
    try {
      const text = await file.text(); let j; try { j = JSON.parse(text); } catch { throw uerr('Arquivo inválido ou danificado.'); }
      if (j?.app !== 'carteira-sync') throw uerr('Este arquivo não é uma sincronização da Carteira.');
      const r = await makeAuth(pw, fromB64(j.salt), j.iter);
      const data = await openSyncText(text, r.key);
      await DB.run('meta', 'readwrite', t => { t.objectStore('meta').put(r.auth); }); Crypt.key = r.key;
      await mergeRecords(data.records); localStorage.setItem('carteira.lastImport', Date.now()); localStorage.setItem('carteira.dirty', 0);
      await enter(); toast(`Bem-vindo! Dados de "${data.device}" importados. Sua senha aqui é a mesma de lá.`);
    } catch (ex) { Crypt.key = null; S.clear(); err.textContent = ex.badKey ? 'Senha incorreta para este arquivo (use a senha do outro aparelho).' : errMsg(ex); busy(false); shake(); }
  };
  $('#resetBtn').onclick = async () => {
    const v = await appDialog({ title: 'Esqueceu a senha?', danger: true, ok: 'Apagar e recomeçar',
      msg: 'Sem a senha não há como abrir os dados deste aparelho. Você pode apagá-los e recomeçar — se tiver um arquivo de sincronização ou outro aparelho com os dados, importe depois. Digite APAGAR para confirmar.',
      input: { placeholder: 'APAGAR', label: 'Digite APAGAR' } });
    if (v?.trim().toUpperCase() === 'APAGAR') await wipeDevice();
  };
}
// bloqueia sozinho após o tempo escolhido em segundo plano
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hiddenAt = Date.now();
  else if (Crypt.key && hiddenAt && Date.now() - hiddenAt > (prefs().lockMin || 5) * 60 * 1000) lockNow();
});
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
boot();
