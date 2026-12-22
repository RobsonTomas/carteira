'use strict';
/* Carteira — componentes de interface: ícones, diálogos, avisos, campos e gráficos. */

// ============================================================ ícones (SVG de traço único, cor do texto)
const ICONS = {
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M21.5 20a6.5 6.5 0 0 0-3.5-5.8"/>',
  send: '<path d="M21 3 10 14"/><path d="M21 3l-6.5 18-4.5-7-7-4.5z"/>',
  grid: '<rect x="3.5" y="3.5" width="7" height="9" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="5" rx="1.5"/><rect x="13.5" y="11.5" width="7" height="9" rx="1.5"/><rect x="3.5" y="15.5" width="7" height="5" rx="1.5"/>',
  list: '<rect x="3.5" y="4" width="17" height="16" rx="2.5"/><path d="M8 9h8M8 12.5h8M8 16h5"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01"/>',
  chart: '<path d="M5 20V12M10 20V5M15 20v-9M20 20v-5"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r=".6"/>',
  bank: '<path d="M3.5 9.5 12 4.5l8.5 5"/><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3.5 20.5h17"/>',
  card: '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19M6.5 15h4"/>',
  shapes: '<circle cx="7.5" cy="7.5" r="3.5"/><circle cx="16.5" cy="7.5" r="3.5"/><circle cx="7.5" cy="16.5" r="3.5"/><path d="M16.5 13v7M13 16.5h7"/>',
  tag: '<path d="M3.5 12.2V5a1.5 1.5 0 0 1 1.5-1.5h7.2l8.3 8.3a1.5 1.5 0 0 1 0 2.1l-7 7a1.5 1.5 0 0 1-2.1 0z"/><circle cx="8" cy="8" r="1.3"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  lock: '<rect x="4.5" y="10.5" width="15" height="10.5" rx="2"/><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M10.6 5.6A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-2.6 3.4M6.5 6.6C3.9 8.3 2.5 12 2.5 12S6 18.5 12 18.5c1.8 0 3.3-.5 4.6-1.3"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2M3 3l18 18"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  chevL: '<path d="M15 5l-7 7 7 7"/>',
  chevR: '<path d="M9 5l7 7-7 7"/>',
  chevD: '<path d="M6 9l6 6 6-6"/>',
  check: '<path d="M4.5 12.5 9.5 17.5 19.5 7"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.3-4.3"/>',
  filter: '<path d="M3 5h18l-7 8.5V19l-4 2v-7.5z"/>',
  repeat: '<path d="M17 2l3 3-3 3"/><path d="M4 11V9a4 4 0 0 1 4-4h12"/><path d="M7 22l-3-3 3-3"/><path d="M20 13v2a4 4 0 0 1-4 4H4"/>',
  note: '<path d="M20 15.5a2 2 0 0 1-2 2H8l-4.5 3.5V6a2 2 0 0 1 2-2H18a2 2 0 0 1 2 2z"/><path d="M8 9h8M8 12.5h5"/>',
  more: '<circle cx="12" cy="5.5" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="12" cy="18.5" r="1.2"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6"/><path d="M6 7l1 13a1.5 1.5 0 0 0 1.5 1.5h7A1.5 1.5 0 0 0 17 20l1-13M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7"/>',
  edit: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>',
  upload: '<path d="M12 15V4M7.5 8.5 12 4l4.5 4.5"/><path d="M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>',
  download: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5"/><path d="M4 15v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>',
  share: '<circle cx="18" cy="5.5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/><path d="m8.2 10.8 7.6-4.1M8.2 13.2l7.6 4.1"/>',
  sync: '<path d="M20 11.5A8 8 0 0 0 5.6 7M4 3.5V7.5h4"/><path d="M4 12.5A8 8 0 0 0 18.4 17M20 20.5v-4h-4"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4"/>',
  side: '<rect x="3.5" y="4" width="17" height="16" rx="2.5"/><path d="M9.5 4v16"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  transfer: '<path d="M4 8h15M15 4l4 4-4 4"/><path d="M20 16H5M9 12l-4 4 4 4"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  print: '<path d="M7 9V3.5h10V9"/><rect x="3.5" y="9" width="17" height="8" rx="2"/><path d="M7 14h10v6.5H7z"/>',
  bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  shield: '<path d="M12 3 4.5 6v5.5c0 4.5 3.2 8.2 7.5 9.5 4.3-1.3 7.5-5 7.5-9.5V6z"/><path d="m9 12 2 2 4-4"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8h.01"/>',
  archive: '<rect x="3.5" y="4" width="17" height="4.5" rx="1"/><path d="M5 8.5V19a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19V8.5M10 12.5h4"/>',
  alert: '<path d="M12 4 2.5 20h19z"/><path d="M12 10v4.5M12 17.2h.01"/>',
  history: '<path d="M3.5 12a8.5 8.5 0 1 0 2.5-6L3.5 8.5"/><path d="M3.5 3.5v5h5M12 8v4.5l3 1.5"/>',
  drag: '<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>',
  // categorias / contas
  food: '<path d="M7 3v8M4.5 3v5a2.5 2.5 0 0 0 5 0V3M7 11v10"/><path d="M17 21V3c-2 1-3 3.5-3 7v3h3"/>',
  sub: '<rect x="3.5" y="5" width="17" height="12" rx="2"/><path d="M8 20.5h8M10.5 9.5l4 2-4 2z"/>',
  bar: '<path d="M6 3.5h12l-6 8z"/><path d="M12 11.5v8M8 20.5h8"/>',
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9v12h14V9"/><path d="M10 21v-6h4v6"/>',
  bag: '<path d="M5 8h14l-1 12.5H6z"/><path d="M9 10V6.5a3 3 0 0 1 6 0V10"/>',
  person: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5a7.5 7.5 0 0 1 15 0"/>',
  debt: '<rect x="4.5" y="3" width="15" height="18" rx="2"/><path d="M8.5 8h7M8.5 12h7M8.5 16h4"/>',
  edu: '<path d="M2.5 9 12 4.5 21.5 9 12 13.5z"/><path d="M6.5 11v5c0 1.5 2.5 3 5.5 3s5.5-1.5 5.5-3v-5M21.5 9v5"/>',
  family: '<circle cx="8" cy="7" r="2.8"/><circle cx="16.5" cy="9" r="2.2"/><path d="M3 20a5 5 0 0 1 10 0M13 20a3.6 3.6 0 0 1 7.2 0"/>',
  tax: '<path d="M18 6 6 18"/><circle cx="7.5" cy="7.5" r="2.5"/><circle cx="16.5" cy="16.5" r="2.5"/>',
  invest: '<path d="M3.5 17.5 9 12l4 4 7.5-8"/><path d="M15 8h5.5v5.5"/>',
  fun: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 14a4 4 0 0 0 7 0M9 9.5h.01M15 9.5h.01"/>',
  cart: '<path d="M3 4h2.5l2.2 10.5h10.6L20.5 7H6.6"/><circle cx="9" cy="19" r="1.4"/><circle cx="17" cy="19" r="1.4"/>',
  dots: '<path d="M5 7h14M5 12h14M5 17h14"/>',
  pet: '<circle cx="6" cy="10" r="1.8"/><circle cx="10" cy="6" r="1.8"/><circle cx="14" cy="6" r="1.8"/><circle cx="18" cy="10" r="1.8"/><path d="M12 11.5c-3 0-5.5 4-5.5 6.5 0 1.5 1.5 2 3 1.5 1-.3 1.7-.5 2.5-.5s1.5.2 2.5.5c1.5.5 3 0 3-1.5 0-2.5-2.5-6.5-5.5-6.5z"/>',
  gift: '<rect x="3.5" y="8" width="17" height="4" rx="1"/><path d="M5 12v8.5h14V12M12 8v12.5"/><path d="M12 8C10.5 4 7 4 7 6s3 2 5 2c2 0 5 0 5-2s-3.5-2-5 2z"/>',
  shirt: '<path d="M8.5 3.5 3.5 7l2.5 3.5 2-1.2V20.5h8V9.3l2 1.2L20.5 7l-5-3.5a3.5 3.5 0 0 1-7 0z"/>',
  health: '<path d="M9.5 3.5h5v6h6v5h-6v6h-5v-6h-6v-5h6z"/>',
  work: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 5v2M3 12.5h18"/>',
  bus: '<rect x="4.5" y="3.5" width="15" height="14" rx="2.5"/><path d="M4.5 11h15M7 17.5V20M17 17.5V20M8 14.5h.01M16 14.5h.01"/>',
  plane: '<path d="M10.5 13.5 3 11l1.5-1.5 7.5 1L16.5 6c1-1 2.5-1.5 3-1s0 2-1 3l-4.5 4.5 1 7.5L13.5 21.5 11 14z"/>',
  money: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.8"/><path d="M6 9.5v5M18 9.5v5"/>',
  wallet: '<path d="M4 7.5V6a2 2 0 0 1 2-2h11v3.5"/><rect x="3.5" y="7.5" width="17" height="12.5" rx="2"/><path d="M16 13.8h.01"/>',
  piggy: '<path d="M19 11c0-3.3-3.1-6-7-6s-7 2.7-7 6c0 2 1 3.7 2.5 4.8V19h3v-1.6a8 8 0 0 0 3 0V19h3v-3.2c.8-.6 1.5-1.4 1.9-2.3H21v-3h-1.5"/><path d="M8.5 9.5h.01M10 5.3C10.3 4 11 3 12.5 3"/>',
  coin: '<ellipse cx="12" cy="7" rx="7.5" ry="3"/><path d="M4.5 7v5c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3V7M4.5 12v5c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3v-5"/>',
};
const ic = n => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ICONS.dots}</svg>`;
const ICON_CHOICES = ['wallet', 'bank', 'piggy', 'coin', 'money', 'card', 'invest', 'home', 'work', 'food', 'cart', 'bag', 'bar', 'bus', 'plane', 'health', 'edu', 'family', 'pet', 'gift', 'shirt', 'fun', 'sub', 'tax', 'debt', 'person', 'dots'];
const COLORS = ['#1866d6', '#0e9f6e', '#0e7f8f', '#6b5bd6', '#c43d7a', '#e0487f', '#ef5b5b', '#f07345', '#f2a516', '#2f8a4c', '#3d4fb5', '#8c95a3', '#111827'];
/** Bolinha colorida com o ícone (categoria, conta, cartão). */
const dot = (icon, color, cls = '') => `<span class="dot ${cls}" style="--c:${esc(color || '#8c95a3')}">${ic(icon)}</span>`;
const catDot = id => { const c = get(id), r = rootCat(id); return dot(c?.icon || r?.icon || 'dots', c?.color || r?.color); };

// ============================================================ valores (com opção de ocultar)
const hidden = () => document.documentElement.classList.contains('hide-values');
const fmt = c => hidden() ? 'R$ •••••' : fmtRaw(c);
const PCOLORS = ['#1866d6', '#0e9f6e', '#7c3aed', '#db2777', '#ea580c', '#0891b2', '#65a30d', '#c026d3'];
const avatar = (p, cls = '') => { const n = (p?.name || '?').trim(), c = PCOLORS[[...n].reduce((a, ch) => a + ch.charCodeAt(0), 0) % PCOLORS.length];
  return `<span class="dot av ${cls}" style="--c:${c}" aria-hidden="true">${esc(n.split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase())}</span>`; };
const money = (c, cls = '') => `<span class="num ${c ? cls : 'zero'}">${fmt(c)}</span>`;
const signed = (c, kind) => kind === 'in' ? money(c, 'in') : kind === 'out' ? money(-c, 'out') : money(c);

// ============================================================ avisos
/** Aviso rápido. Com `undo`, mostra o botão Desfazer por 6 s. */
/** Aviso rápido. `undo` vira botão "Desfazer"; `{ label, fn }` vira um botão com outro rótulo (ex.: "Ver"). */
function toast(msg, undo) {
  const t = $('#toast'); t.replaceChildren(Object.assign(document.createElement('span'), { textContent: msg }));
  if (undo) {
    const a = typeof undo === 'function' ? { label: 'Desfazer', fn: undo } : undo;
    const b = Object.assign(document.createElement('button'), { type: 'button', textContent: a.label });
    b.onclick = async () => { t.classList.remove('show'); await a.fn(); render(); };
    t.append(b);
  }
  // popover: fica na camada superior, acima de janelas abertas (showModal)
  if (t.showPopover) { try { t.hidePopover(); } catch { /* já oculto */ } t.showPopover(); }
  t.classList.toggle('act', !!undo); t.classList.toggle('top', !!document.querySelector('dialog[open]')); t.classList.remove('show'); void t.offsetWidth; t.classList.add('show'); clearTimeout(toast.t);
  toast.t = setTimeout(() => { t.classList.remove('show'); setTimeout(() => { if (!t.classList.contains('show')) try { t.hidePopover?.(); } catch { /* ok */ } }, 300); }, undo ? 6000 : Math.min(8000, Math.max(3000, msg.length * 60)));
}

// ============================================================ diálogos
/** Confirmação/pergunta no estilo do app. Resolve true/false, ou o texto digitado/null com `input`. */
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
/** Diálogo com várias opções; resolve com a chave escolhida ou null. */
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
const askPassword = msg => appDialog({ title: 'Senha', msg, input: { type: 'password', label: 'Senha' }, ok: 'Continuar' });

/** Janela de formulário. `onSave` devolve false para manter aberta. `head` vai entre o título e o corpo (abas). */
function openModal({ title, sub = '', head = '', body, wide = false, saveLabel = 'Salvar', onSave, extra = '', foot, onOpen, isDirty, cls = '' }) {
  const d = $('#modal'); d.className = (wide ? 'wide ' : '') + cls;
  d.innerHTML = `<form novalidate><div class="dh"><div class="dt"><h2>${esc(title)}</h2>${sub ? `<p class="small muted">${esc(sub)}</p>` : ''}</div><button type="button" class="btn icon ghost" data-close aria-label="Fechar">${ic('x')}</button></div>
    ${head}<div class="db">${body}</div>
    <div class="df">${foot ?? `${extra}<span class="spacer"></span><button type="button" class="btn" data-close>${onSave ? 'Cancelar' : 'Fechar'}</button>${onSave ? `<button type="submit" class="btn primary">${esc(saveLabel)}</button>` : ''}`}</div></form>`;
  const f = $('form', d);
  f.onsubmit = async e => {
    e.preventDefault();
    const btn = e.submitter || $('button[type=submit]', f); $$('button[type=submit]', f).forEach(b => { b.disabled = true; });
    try {
      for (const el of $$('[required]', f)) if (!el.closest('.hidden') && !String(el.value).trim()) return fieldErr(el, 'Preencha este campo.');
      if ((await onSave(f, btn?.value)) !== false) { if (d.open && !d.keep) d.close(); d.keep = false; render(); }
    } catch (err) { toast(errMsg(err)); }
    finally { $$('button[type=submit]', f).forEach(b => { b.disabled = false; }); }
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
  const box = input.closest('label.f, .f, td, .lc') || input.parentElement;
  let e = $('.ferr', box);
  if (!e) { e = Object.assign(document.createElement('small'), { className: 'ferr' }); box.append(e); }
  e.textContent = msg; input.id ||= 'f' + uid().slice(0, 8); e.id = input.id + '-err';
  input.setAttribute('aria-invalid', 'true'); input.setAttribute('aria-describedby', e.id);
  input.addEventListener('input', () => { input.removeAttribute('aria-invalid'); e.remove(); }, { once: true });
  input.focus(); return false;
}

// ============================================================ campos
const field = (label, input, cls = '') => `<label class="f ${cls}"><span>${label}</span>${input}</label>`;
const options = (arr, sel, label = x => x.name, empty) =>
  (empty != null ? `<option value="">${esc(empty)}</option>` : '') + arr.map(x => `<option value="${esc(x.id)}" ${x.id === sel ? 'selected' : ''}>${esc(label(x))}</option>`).join('');
const amountInput = (v, name = 'amount', req = true) => `<div class="money-in"><span>R$</span><input type="text" inputmode="decimal" name="${name}" ${req ? 'required' : ''} value="${esc(moneyInput(v))}" placeholder="0,00" autocomplete="off"></div>`;
const toggle = (name, label, on, hint = '') => `<label class="tgl"><span class="tl">${label}${hint ? `<small>${hint}</small>` : ''}</span><input type="checkbox" role="switch" name="${name}" ${on ? 'checked' : ''}><span class="sw" aria-hidden="true"></span></label>`;
/** Categoria com subcategorias agrupadas. */
function catOptions(kind, sel, empty = 'Sem categoria') {
  return `<option value="">${esc(empty)}</option>` + topCats(kind).map(c => {
    const subs = subCats(c.id);
    return `<option value="${esc(c.id)}" ${c.id === sel ? 'selected' : ''}>${esc(c.name)}</option>` + subs.map(s => `<option value="${esc(s.id)}" ${s.id === sel ? 'selected' : ''}>  ↳ ${esc(s.name)}</option>`).join('');
  }).join('');
}
/** Origem do lançamento: contas e cartões no mesmo seletor (valor "a:id" ou "c:id"). */
function originOptions(sel, withCards = true) {
  const a = accounts(), c = withCards ? cards() : [];
  return `<optgroup label="Contas">${a.map(x => `<option value="a:${esc(x.id)}" ${sel === 'a:' + x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</optgroup>`
    + (c.length ? `<optgroup label="Cartões de crédito">${c.map(x => `<option value="c:${esc(x.id)}" ${sel === 'c:' + x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</optgroup>` : '');
}
const iconPicker = (sel, color) => `<div class="ipick" role="radiogroup" aria-label="Ícone">${ICON_CHOICES.map(n => `<label title="${n}"><input type="radio" name="icon" value="${n}" ${n === sel ? 'checked' : ''}><span class="dot" style="--c:${esc(color)}">${ic(n)}</span></label>`).join('')}</div>`;
const colorPicker = sel => `<div class="cpick" role="radiogroup" aria-label="Cor">${COLORS.map(c => `<label><input type="radio" name="color" value="${c}" ${c === sel ? 'checked' : ''}><span style="background:${c}"></span><span class="vh">${c}</span></label>`).join('')}</div>`;
function bindPickers(f) {
  const upd = () => { const c = f.color?.value; if (c) $$('.ipick .dot', f).forEach(d => d.style.setProperty('--c', c)); };
  $$('[name=color]', f).forEach(r => r.addEventListener('change', upd));
}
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

// ============================================================ blocos de tela
const monthNav = (ym, act = 'month') => `<div class="mnav"><button class="btn icon ghost" data-act="${act}" data-d="-1" aria-label="Mês anterior">${ic('chevL')}</button>
  <button class="mtitle" data-act="${act}" data-d="0" title="Voltar para o mês atual">${esc(monthLabel(ym))}</button>
  <button class="btn icon ghost" data-act="${act}" data-d="1" aria-label="Próximo mês">${ic('chevR')}</button></div>`;
const pageHead = (title, right = '', center = '') => `<div class="phead"><h1>${title}</h1>${center ? `<div class="pc">${center}</div>` : ''}<div class="pr">${right}</div></div>`;
const empty = (icon, title, msg = '', action = '') => `<div class="empty">${dot(icon, 'var(--brand)', 'lg')}<h3>${esc(title)}</h3>${msg ? `<p>${esc(msg)}</p>` : ''}${action}</div>`;
const tabs = (items, cur, act) => `<div class="tabs" role="tablist">${items.map(([k, l]) => `<button role="tab" class="tab" aria-selected="${k === cur}" data-act="${act}" data-v="${k}">${l}</button>`).join('')}</div>`;
const bar = (pct, cls = '') => `<div class="bar ${cls}"><span style="width:${Math.max(0, Math.min(100, pct)).toFixed(1)}%"></span></div>`;

/** Rosca em SVG (fatias por valor). */
function donut(rows, total, center = '') {
  if (!total) return '';
  let a = 0; const R = 42, C = 2 * Math.PI * R;
  const segs = rows.map(r => {
    const len = (r.value / total) * C, s = `<circle r="${R}" cx="60" cy="60" fill="none" stroke="${esc(r.color)}" stroke-width="16" stroke-dasharray="${Math.max(0, len - 1.2)} ${C}" stroke-dashoffset="${-a}" data-tip="${esc(r.label)}: ${fmt(r.value)} (${Math.round(r.value / total * 100)}%)" tabindex="0"><title>${esc(r.label)}</title></circle>`;
    a += len; return s;
  }).join('');
  return `<div class="donut"><svg viewBox="0 0 120 120" role="img" aria-label="Gráfico de rosca"><g transform="rotate(-90 60 60)">${segs}</g></svg><div class="dc">${center}</div></div>`;
}
/** Barras horizontais com rótulo e valor. */
const hbars = (rows, max) => rows.length ? `<ul class="hbars">${rows.map(r => `<li tabindex="0" data-tip="${esc(r.label)}: ${fmt(r.value)}">
  <span class="hl">${r.icon || ''}${esc(r.label)}</span><span class="track"><span class="fill" style="width:${max ? Math.max(1, r.value / max * 100).toFixed(1) : 0}%;${r.color ? `background:${esc(r.color)}` : ''}"></span></span><span class="hv num">${fmt(r.value)}${r.pct != null ? `<small>${r.pct}%</small>` : ''}</span></li>`).join('')}</ul>` : '';
