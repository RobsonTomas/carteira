'use strict';
/* Carteira — telas. Cada função devolve o HTML da área principal; as ações ficam em main.js (data-act). */

const F0 = { q: '', origin: '', kind: '', cat: '', tag: '', status: '' };
const ui = { month: today().slice(0, 7), f: { ...F0 }, sel: null, rtab: 'cat', rkind: 'out', runpaid: false, racc: null, ctab: 'out', cfg: 'pref', ag: { ev: true, bill: true, inc: true, done: true }, agDay: today(), inv: {} };
const PREF0 = { name: '', order: 'desc', daily: false, lockMin: 5, notify: false, notifyDays: 3,
  dash: [['accounts', 1], ['pay', 1], ['recv', 1], ['people', 1], ['cards', 1], ['top', 1], ['limits', 1], ['agenda', 1]] };
const prefs = () => { try {
  const p = { ...PREF0, ...JSON.parse(localStorage.getItem('carteira.prefs') || '{}') };
  // blocos novos entram no painel de quem já personalizou
  for (const [k] of PREF0.dash) if (!p.dash.some(([x]) => x === k)) p.dash = [...p.dash, [k, 1]];
  return p; } catch { return { ...PREF0 }; } };
const setPref = (k, v) => localStorage.setItem('carteira.prefs', JSON.stringify({ ...prefs(), [k]: v }));
const DASH = { accounts: 'Minhas contas', cards: 'Cartões de crédito', pay: 'Despesas a pagar', recv: 'Receitas a receber', top: 'Maiores gastos do mês', limits: 'Limite de gastos', agenda: 'Próximos compromissos', people: 'Pessoas (a receber)' };

// ============================================================ blocos compartilhados
function monthTotals(ym, forecast = false) {
  const m = txs().filter(x => inMonth(x, ym) && (forecast || done(x)));
  return { inc: sum(m.filter(isIncome)), out: sum(m.filter(isExpense), myPart) };
}
function spendByCat(ym, kind = 'out', forecast = false) {
  const map = new Map();
  for (const x of txs()) if (x.kind === kind && inMonth(x, ym) && (forecast || done(x)) && (kind === 'out' || !x.cardId)) {
    const r = rootCat(x.categoryId), k = r?.id || '';
    map.set(k, (map.get(k) || 0) + myPart(x));
  }
  return [...map].map(([id, value]) => ({ id, value, label: get(id)?.name || 'Sem categoria', color: get(id)?.color || '#8c95a3', icon: get(id)?.icon || 'dots' })).sort((a, b) => b.value - a.value);
}
const statusBtn = x => {
  if (x.cardId) return `<span class="st card" title="Compra no cartão">${ic('card')}</span>`;
  const lbl = x.kind === 'in' ? (x.paid ? 'Recebido' : 'Marcar como recebido') : (x.paid ? 'Pago' : 'Marcar como pago');
  return `<button type="button" class="st ${x.paid ? 'on' : isLate(x.date, x.paid) ? 'late' : ''}" data-act="togglePaid" data-id="${esc(x.id)}" aria-pressed="${!!x.paid}" aria-label="${lbl}: ${esc(x.desc)}" title="${lbl}">${ic('check')}</button>`;
};
function txRow(x, { sel = null, showDate = false } = {}) {
  const tr = x.kind === 'transfer' || x.kind === 'invpay', pm = x.kind === 'lend' || x.kind === 'repay', who = x.personId && get(x.personId);
  const meta = pm ? `${esc(who?.name || 'Pessoa')} · ${x.accountId ? esc(get(x.accountId)?.name || '—') : 'sem mexer em conta'}`
    : x.kind === 'transfer' ? `${esc(get(x.accountId)?.name || '—')} → ${esc(get(x.toAccountId)?.name || '—')}`
    : x.kind === 'invpay' ? `${esc(get(x.accountId)?.name || 'Conta não informada')} → fatura ${esc(get(x.cardId)?.name || '')} ${esc(monthShort(x.invoice))}`
    : `${esc(catName(x.categoryId))} · ${esc(originName(x))}`;
  const tagsH = (x.tags || []).map(t => get(t)).filter(Boolean).map(t => `<span class="tg">#${esc(t.name)}</span>`).join('');
  const info = [showDate ? fmtDate(x.date) : '', seriesInfo(x)].filter(Boolean).map(esc).join(' · ');
  return `<li class="tx clickable ${sel?.has(x.id) ? 'picked' : ''} ${ui.flash === x.id ? 'flash' : ''}" data-act="${sel ? 'pick' : 'editTx'}" data-id="${esc(x.id)}">
    ${sel ? `<input type="checkbox" class="pk" ${sel.has(x.id) ? 'checked' : ''} aria-label="Selecionar ${esc(x.desc)}" tabindex="-1">` : ''}
    ${pm ? avatar(who) : tr ? dot('transfer', '#8c95a3') : catDot(x.categoryId)}
    <div class="main"><div class="title">${esc(x.desc)}${x.note ? ` <span class="rep-ic" title="${esc(x.note)}">${ic('note')}</span>` : ''}</div>
      <div class="meta">${meta}${info ? ` · ${info}` : ''}${x.kind === 'out' && who && x.share ? ` · <span class="owes">${esc(who.name)} deve ${fmt(x.share)}</span>` : ''} ${tagsH}</div></div>
    <div class="amt">${tr ? money(x.amount) : pm ? signed(x.amount, x.kind === 'repay' ? 'in' : 'out') : signed(x.amount, x.kind)}${!x.paid && !x.cardId && !tr && !pm ? `<small class="${isLate(x.date, x.paid) ? 'late' : 'muted'}">${isLate(x.date, x.paid) ? 'atrasado' : 'pendente'}</small>` : ''}</div>
    ${tr || pm ? '<span class="st none"></span>' : statusBtn(x)}</li>`;
}
function pendRow(r, kind) {
  const late = isLate(r.date, false);
  const act = r.kind === 'inv' ? `data-act="go" data-href="#cartao/${esc(r.id)}/${esc(r.ym)}"` : `data-act="editTx" data-id="${esc(r.id)}"`;
  return `<li class="clickable" ${act}>${r.kind === 'inv' ? dot('card', get(r.id)?.color) : catDot(r.x.categoryId)}
    <div class="main"><div class="title">${esc(r.desc)}</div><div class="meta ${late ? 'late' : ''}">${late ? 'Venceu' : kind === 'in' ? 'Previsto para' : 'Vence'} ${fmtDay(r.date)}</div></div>
    <div class="amt pend"><span class="num ${kind === 'in' ? 'in' : ''}">${fmt(r.amount)}</span>
    ${r.kind === 'tx' ? `<button class="btn xs" data-act="togglePaid" data-id="${esc(r.id)}">${ic('check')}${kind === 'in' ? 'Receber' : 'Pagar'}</button>` : `<button class="btn xs" data-act="payInv" data-id="${esc(r.id)}" data-ym="${esc(r.ym)}">${ic('check')}Pagar</button>`}</div></li>`;
}
function cardSummary(c) {
  const ym = currentInvoiceMonth(c), inv = invoice(c, ym), used = cardUsed(c);
  return `<li class="clickable" data-act="go" data-href="#cartao/${esc(c.id)}/${esc(ym)}">${dot('card', c.color)}
    <div class="main"><div class="title">${esc(c.name)}</div><div class="meta">Fatura de ${esc(monthShort(ym))} · <span class="badge s-${inv.status}">${INV_LABEL[inv.status]}</span> · vence ${fmtDay(inv.due)}</div>
    ${c.limit ? `<div class="lim">${bar(used / c.limit * 100, used > c.limit ? 'over' : '')}<span class="small muted">Disponível ${fmt(c.limit - used)} de ${fmt(c.limit)}</span></div>` : ''}</div>
    <span class="num">${fmt(inv.total)}</span></li>`;
}
function budgetRows(ym, forecast = false) {
  const spent = new Map(spendByCat(ym, 'out', forecast).map(r => [r.id, r.value]));
  return list('budget').map(b => ({ b, c: get(b.categoryId), spent: spent.get(b.categoryId) || 0 })).filter(r => r.c && !r.c.archived && r.b.amount > 0)
    .sort((a, b) => b.spent / b.b.amount - a.spent / a.b.amount);
}
const limitRow = r => `<li class="clickable" data-act="setBudget" data-id="${esc(r.c.id)}">${dot(r.c.icon, r.c.color)}<div class="main"><div class="row between"><span class="title">${esc(r.c.name)}</span>
  <span class="small ${r.spent > r.b.amount ? 'late' : 'muted'}">${fmt(r.spent)} de ${fmt(r.b.amount)}</span></div>${bar(r.spent / r.b.amount * 100, r.spent > r.b.amount ? 'over' : r.spent > r.b.amount * .8 ? 'near' : '')}</div></li>`;
function agendaItems(from, to) {
  const out = [];
  for (const e of list('event')) if (e.date >= from && e.date <= to) out.push({ type: 'ev', date: e.date, time: e.time || '', title: e.title, done: !!e.done, id: e.id });
  for (const x of txs()) if (!x.cardId && (x.kind === 'out' || x.kind === 'in') && x.date >= from && x.date <= to)
    out.push({ type: x.kind === 'in' ? 'inc' : 'bill', date: x.date, title: x.desc, amount: x.amount, done: !!x.paid, id: x.id });
  for (const c of cards()) for (let ym = from.slice(0, 7); ym <= addMonths(to.slice(0, 7), 1); ym = addMonths(ym, 1)) {
    const inv = invoice(c, ym);
    if (inv.due >= from && inv.due <= to && (inv.total > 0)) out.push({ type: 'bill', inv: true, date: inv.due, title: 'Fatura ' + c.name, amount: inv.total, done: inv.rest === 0, id: c.id, ym });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || (a.time || '99').localeCompare(b.time || '99'));
}

// ============================================================ telas
const views = {
  // ---------------------------------------------------------- visão geral
  inicio() {
    const p = prefs(), ym = ui.month, cur = ym === today().slice(0, 7);
    const endM = withDay(ym, 31), real = totalBalance(cur ? today() : endM), fc = totalBalance(endM, true);
    const t = monthTotals(ym, true), td = monthTotals(ym), owedT = peopleTotals().owed - peopleTotals().owe;
    const h = new Date().getHours(), hi = h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
    const blocks = {
      accounts: () => `<section class="card"><div class="ch"><h2>${ic('bank')}Minhas contas</h2><a class="btn sm ghost" href="#contas">Ver todas</a></div>
        <div class="kv"><span class="muted">Saldo geral</span><b class="num">${fmt(real)}</b></div>
        <ul class="list">${accounts().map(a => `<li class="clickable" data-act="filterGo" data-k="origin" data-v="a:${esc(a.id)}">${dot(a.icon || 'wallet', a.color)}<div class="main"><div class="title">${esc(a.name)}</div><div class="meta">${a.excludeTotal ? 'Fora do saldo geral' : 'Conta manual'}</div></div>${money(balance(a, cur ? today() : endM))}</li>`).join('')}</ul>
        <button class="btn sm add" data-act="newAccount">${ic('plus')}Adicionar conta</button></section>`,
      cards: () => `<section class="card"><div class="ch"><h2>${ic('card')}Cartões de crédito</h2><a class="btn sm ghost" href="#cartoes">Ver todos</a></div>
        ${cards().length ? `<ul class="list">${cards().map(cardSummary).join('')}</ul>` : '<p class="muted small">Cadastre seus cartões para acompanhar faturas e limite.</p>'}
        <button class="btn sm add" data-act="newCard">${ic('plus')}Adicionar cartão</button></section>`,
      pay: () => { const r = pending('out', ym); return `<section class="card"><div class="ch"><h2>${ic('alert')}Despesas a pagar</h2><span class="num out">${fmt(sum(r))}</span></div>
        ${r.length ? `<ul class="list">${r.slice(0, 6).map(x => pendRow(x, 'out')).join('')}</ul>${r.length > 6 ? `<button class="btn sm ghost" data-act="filterGo" data-k="status" data-v="open">Ver todas (${r.length})</button>` : ''}` : `<p class="muted small">${ic('check')} Nada a pagar até o fim de ${esc(MONTHS[+ym.slice(5) - 1])}.</p>`}</section>`; },
      recv: () => { const r = pending('in', ym); return `<section class="card"><div class="ch"><h2>${ic('download')}Receitas a receber</h2><span class="num in">${fmt(sum(r))}</span></div>
        ${r.length ? `<ul class="list">${r.slice(0, 6).map(x => pendRow(x, 'in')).join('')}</ul>` : '<p class="muted small">Nenhuma receita pendente.</p>'}
        <button class="btn sm ghost" data-act="filterGo" data-k="kind" data-v="in">Ver todas as receitas do mês</button></section>`; },
      top: () => { const rows = spendByCat(ym), tot = sum(rows, r => r.value); return `<section class="card"><div class="ch"><h2>${ic('chart')}Maiores gastos do mês</h2><a class="btn sm ghost" href="#relatorios">Relatório</a></div>
        ${tot ? `<div class="donut-row">${donut(rows, tot, `<small>Total</small><b>${fmt(tot)}</b>`)}<ul class="legend-list">${rows.slice(0, 5).map(r => `<li>${dot(r.icon, r.color, 'sm')}<span>${esc(r.label)}</span><b class="num">${Math.round(r.value / tot * 100)}%</b></li>`).join('')}</ul></div>` : '<p class="muted small">Sem despesas neste mês.</p>'}</section>`; },
      limits: () => { const r = budgetRows(ym); return `<section class="card"><div class="ch"><h2>${ic('target')}Limite de gastos</h2><a class="btn sm ghost" href="#limites">Definir</a></div>
        ${r.length ? `<ul class="list">${r.slice(0, 4).map(limitRow).join('')}</ul>` : '<p class="muted small">Defina quanto quer gastar por categoria e acompanhe aqui.</p>'}</section>`; },
      people: () => { const ps = people().map(p => ({ p, b: personBalance(p.id) })).filter(r => r.b).sort((a, b) => b.b - a.b), { owed } = peopleTotals();
        return `<section class="card"><div class="ch"><h2>${ic('users')}Pessoas</h2><a class="btn sm ghost" href="#pessoas">Ver todas</a></div>
        ${ps.length ? `<div class="kv"><span class="muted">Te devem</span><b class="num in">${fmt(owed)}</b></div><ul class="list">${ps.slice(0, 5).map(({ p, b }) => `<li class="clickable" data-act="go" data-href="#pessoa/${esc(p.id)}">${avatar(p)}<div class="main"><div class="title">${esc(p.name)}</div><div class="meta">${b > 0 ? 'te deve' : 'você deve'}</div></div>${money(Math.abs(b), b > 0 ? 'in' : 'out')}</li>`).join('')}</ul>`
          : '<p class="muted small">Ninguém te deve nada. Numa despesa, toque em “Alguém deve” para registrar a parte de outra pessoa.</p>'}
        <button class="btn sm add" data-act="newPerson">${ic('plus')}Adicionar pessoa</button></section>`; },
      agenda: () => { const it = agendaItems(today(), addDays(today(), 7)).filter(i => !i.done); return `<section class="card"><div class="ch"><h2>${ic('calendar')}Próximos 7 dias</h2><a class="btn sm ghost" href="#agenda">Agenda</a></div>
        ${it.length ? `<ul class="list compact">${it.slice(0, 6).map(i => `<li><span class="when">${i.date === today() ? 'Hoje' : WDAYS[weekday(i.date)].slice(0, 3) + ' ' + fmtDay(i.date)}</span><span class="pill p-${i.type}"></span><div class="main">${esc(i.title)}${i.time ? ` <span class="muted small">${i.time}</span>` : ''}</div>${i.amount ? money(i.amount, i.type === 'inc' ? 'in' : '') : ''}</li>`).join('')}</ul>` : '<p class="muted small">Nada marcado para os próximos dias.</p>'}</section>`; },
    };
    const order = p.dash.filter(([k, on]) => on && blocks[k]).map(([k]) => k);
    return `<div class="greet"><div><h1>${hi}${p.name ? ', ' + esc(p.name) : ''}</h1><p class="muted">${monthNav(ym)}</p></div>
        <button class="btn sm" data-act="dashCustom">${ic('grid')}<span>Personalizar</span></button></div>
      <section class="hero"><div class="hero-top"><span class="label">${cur ? 'Saldo geral hoje' : ym > today().slice(0, 7) ? `Saldo previsto no fim de ${esc(MONTHS[+ym.slice(5) - 1])}` : `Saldo no fim de ${esc(MONTHS[+ym.slice(5) - 1])}`}</span>
        <button class="eye" data-act="eye" aria-label="${hidden() ? 'Mostrar valores' : 'Ocultar valores'}">${ic(hidden() ? 'eyeOff' : 'eye')}</button></div>
        <div class="big num" data-bump="bal">${fmt(ym > today().slice(0, 7) ? fc : real)}</div>
        <div class="hero-row"><div><dt>Receitas do mês</dt><dd class="num">${fmt(td.inc)}${t.inc !== td.inc ? `<span class="sub">previsto ${fmt(t.inc)}</span>` : ''}</dd></div>
          <div><dt>Despesas do mês</dt><dd class="num">${fmt(td.out)}${t.out !== td.out ? `<span class="sub">previsto ${fmt(t.out)}</span>` : ''}</dd></div>
          ${ym > today().slice(0, 7) ? `<div><dt>Saldo hoje</dt><dd class="num">${fmt(totalBalance(today()))}</dd></div>` : `<div><dt>Previsto no fim do mês</dt><dd class="num">${fmt(fc)}</dd></div>`}
          ${owedT ? `<div class="clickable" data-act="go" data-href="#pessoas"><dt>Com outras pessoas</dt><dd class="num">${fmt(owedT)}<span class="sub">em mãos + a receber ${fmt(real + owedT)}</span></dd></div>` : ''}</div>
        <div class="quick"><button data-act="newTx" data-kind="out">${ic('up')}Despesa</button><button data-act="newTx" data-kind="in">${ic('down')}Receita</button>
          <button data-act="newTx" data-kind="transfer">${ic('transfer')}Transferência</button><button data-act="importInv">${ic('upload')}Importar</button></div></section>
      <div class="dash">${order.map(k => blocks[k]()).join('') || '<p class="muted">Todos os cartões do painel estão ocultos. Use “Personalizar”.</p>'}</div>`;
  },

  // ---------------------------------------------------------- lançamentos
  lancamentos() {
    const f = ui.f, ym = ui.month, q = norm(f.q.trim()), p = prefs(), sel = ui.sel;
    const match = x => (!f.kind || x.kind === f.kind || (f.kind === 'transfer' && x.kind === 'invpay'))
      && (!f.origin || (f.origin[0] === 'a' ? x.accountId === f.origin.slice(2) || x.toAccountId === f.origin.slice(2) : x.cardId === f.origin.slice(2)))
      && (!f.cat || x.categoryId === f.cat || get(x.categoryId)?.parentId === f.cat)
      && (!f.tag || (x.tags || []).includes(f.tag))
      && (!f.status || (f.status === 'paid' ? done(x) : !done(x)))
      && (!q || norm(x.desc + ' ' + (x.note || '') + ' ' + catName(x.categoryId)).includes(q) || moneyInput(x.amount).includes(f.q.trim()));
    const all = txs().filter(x => (q || inMonth(x, ym)) && match(x)).sort((a, b) => (p.order === 'asc' ? 1 : -1) * (a.date.localeCompare(b.date) || (a.createdAt || 0) - (b.createdAt || 0)));
    const groups = new Map(); for (const x of all) { const k = q ? x.date.slice(0, 7) : x.date; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(x); }
    const nf = Object.entries(f).filter(([k, v]) => k !== 'q' && v).length;
    const sel_ = (k, label, opts) => `<label class="fsel ${f[k] ? 'on' : ''}"><span class="vh">${label}</span><select data-fk="${k}" aria-label="${label}"><option value="">${label}</option>${opts}</select></label>`;
    const head = pageHead('Lançamentos', `<button class="btn sm ${sel ? 'on' : ''}" data-act="selMode">${ic('check')}<span>${sel ? 'Cancelar seleção' : 'Selecionar'}</span></button>
      <button class="btn sm only-desk" data-act="importInv" title="Importar extrato ou fatura">${ic('upload')}<span>Importar</span></button>
      <button class="btn primary sm only-desk" data-act="newTx" data-kind="out">${ic('plus')}Lançamento</button>`, q ? '' : monthNav(ym));
    const filters = `<div class="filters"><label class="search">${ic('search')}<input id="txq" type="search" placeholder="Buscar em todos os meses" value="${esc(f.q)}" aria-label="Buscar lançamentos" autocomplete="off"></label>
      ${sel_('origin', 'Origem', originOptions(f.origin))}
      ${sel_('kind', 'Tipo', [['out', 'Despesas'], ['in', 'Receitas'], ['transfer', 'Transferências']].map(([v, l]) => `<option value="${v}" ${f.kind === v ? 'selected' : ''}>${l}</option>`).join(''))}
      ${sel_('cat', 'Categoria', catOptions(f.kind === 'in' ? 'in' : f.kind === 'out' ? 'out' : '', f.cat, '').replace('<option value=""></option>', ''))}
      ${tags().length ? sel_('tag', 'Tag', options(tags(), f.tag)) : ''}
      ${sel_('status', 'Situação', [['paid', 'Pagos / recebidos'], ['open', 'Pendentes']].map(([v, l]) => `<option value="${v}" ${f.status === v ? 'selected' : ''}>${l}</option>`).join(''))}
      ${nf || f.q ? `<button class="chip clear" data-act="clearF">${ic('x')}Limpar</button>` : ''}</div>`;
    let body = '';
    if (!all.length) body = empty('list', q ? 'Nada encontrado' : 'Nenhum lançamento no período', q || nf ? 'Tente outros filtros.' : 'Use o botão + para registrar despesas e receitas.',
      q || nf ? `<button class="btn" data-act="clearF">Limpar filtros</button>` : `<button class="btn primary" data-act="newTx" data-kind="out">${ic('plus')}Novo lançamento</button>`);
    else for (const [k, items] of groups) {
      const label = q ? monthLabel(k) : `${WDAYS[weekday(k)]}, ${+k.slice(8)} de ${MONTHS[+k.slice(5, 7) - 1]}${k === today() ? ' · hoje' : ''}`;
      const daily = !q && p.daily && !nf ? `<span class="num small muted">saldo ${fmt(totalBalance(k, true))}</span>` : '';
      body += `<section class="day"><h3 class="dh"><span>${esc(label)}</span>${daily}</h3><ul class="list">${items.map(x => txRow(x, { sel, showDate: !!q })).join('')}</ul></section>`;
    }
    const mt = monthTotals(ym, true), endM = withDay(ym, 31);
    const foot = q ? `<p class="small muted rcount">${all.length} resultado${all.length !== 1 ? 's' : ''} em todos os meses</p>`
      : `<div class="tfoot"><div><dt>Receitas</dt><dd class="num in">${fmt(mt.inc)}</dd></div><div><dt>Despesas</dt><dd class="num out">${fmt(mt.out)}</dd></div>
        <div><dt>Balanço do mês</dt><dd class="num">${fmt(mt.inc - mt.out)}</dd></div><div><dt>Saldo ${ym === today().slice(0, 7) ? 'atual' : 'realizado'}</dt><dd class="num">${fmt(totalBalance(ym === today().slice(0, 7) ? today() : endM))}</dd></div>
        <div><dt>Saldo previsto</dt><dd class="num">${fmt(totalBalance(endM, true))}</dd></div></div>`;
    const selBar = sel ? `<div class="selbar" role="toolbar" aria-label="Ações para selecionados"><span><b>${sel.size}</b> selecionado${sel.size !== 1 ? 's' : ''}</span>
      <button class="btn sm" data-act="selAll">${all.every(x => sel.has(x.id)) && all.length ? 'Nenhum' : 'Todos'}</button><span class="spacer"></span>
      <button class="btn sm" data-act="bulkPaid" ${sel.size ? '' : 'disabled'}>${ic('check')}Pago</button><button class="btn sm" data-act="bulkCat" ${sel.size ? '' : 'disabled'}>${ic('shapes')}Categoria</button>
      <button class="btn sm danger" data-act="bulkDel" ${sel.size ? '' : 'disabled'}>${ic('trash')}Excluir</button></div>` : '';
    return head + filters + `<div class="card flush">${body}</div>` + foot + selBar;
  },

  // ---------------------------------------------------------- agenda
  agenda() {
    const ym = ui.month, first = `${ym}-01`, start = addDays(first, -weekday(first)), end = addDays(withDay(ym, 31), 6 - weekday(withDay(ym, 31)));
    const items = agendaItems(start, end), F = ui.ag;
    const vis = i => F[i.type] && (F.done || !i.done);
    const inM = items.filter(i => i.date.startsWith(ym));
    const cnt = t => inM.filter(i => i.type === t && !i.done).length;
    const td = items.filter(i => i.date === today() && !i.done);
    const payM = inM.filter(i => i.type === 'bill' && !i.done), recM = inM.filter(i => i.type === 'inc' && !i.done);
    const chip = (k, l) => `<button class="chip fchip c-${k}" aria-pressed="${F[k]}" data-act="agF" data-v="${k}"><span class="pill p-${k}"></span>${l} <b>${k === 'done' ? inM.filter(i => i.done).length : cnt(k)}</b></button>`;
    let cells = '';
    for (let d = start; d <= end; d = addDays(d, 1)) {
      const di = items.filter(i => i.date === d && vis(i)), other = !d.startsWith(ym);
      cells += `<button class="cell ${other ? 'other' : ''} ${d === today() ? 'today' : ''} ${d === ui.agDay ? 'sel' : ''}" data-act="agDay" data-v="${d}" aria-label="${+d.slice(8)} de ${MONTHS[+d.slice(5, 7) - 1]}: ${di.length} itens">
        <span class="dn">${+d.slice(8)}</span>${di.slice(0, 3).map(i => `<span class="ev p-${i.type} ${i.done ? 'done' : ''}">${i.time ? i.time + ' ' : ''}${esc(i.title)}</span>`).join('')}${di.length > 3 ? `<span class="more">+${di.length - 3}</span>` : ''}
        ${di.length ? `<span class="dots">${di.slice(0, 4).map(i => `<i class="p-${i.type}"></i>`).join('')}</span>` : ''}</button>`;
    }
    const day = ui.agDay, dItems = agendaItems(day, day).filter(vis);
    const dayPanel = `<section class="card dayp"><div class="ch"><h2>${esc(WDAYS[weekday(day)])}, ${+day.slice(8)} de ${esc(MONTHS[+day.slice(5, 7) - 1])}</h2>
        <button class="btn sm" data-act="newEvent" data-date="${day}">${ic('plus')}Compromisso</button></div>
      ${dItems.length ? `<ul class="list">${dItems.map(i => `<li class="${i.done ? 'is-done' : ''}"><span class="pill p-${i.type}"></span>
        <div class="main clickable" data-act="${i.type === 'ev' ? 'editEvent' : i.inv ? 'go' : 'editTx'}" data-id="${esc(i.id)}" ${i.inv ? `data-href="#cartao/${esc(i.id)}/${esc(i.ym)}"` : ''}><div class="title">${esc(i.title)}</div>
        <div class="meta">${i.type === 'ev' ? (i.time || 'Dia todo') : i.type === 'inc' ? (i.done ? 'Receita recebida' : 'Receita a receber') : i.inv ? (i.done ? 'Fatura paga' : 'Fatura do cartão') : (i.done ? 'Conta paga' : 'Conta a pagar')}${i.done && i.type === 'ev' ? ' · concluído' : ''}</div></div>
        ${i.amount ? money(i.amount, i.type === 'inc' ? 'in' : '') : ''}
        ${i.type === 'ev' ? `<button class="st ${i.done ? 'on' : ''}" data-act="doneEvent" data-id="${esc(i.id)}" aria-pressed="${i.done}" aria-label="Concluir ${esc(i.title)}">${ic('check')}</button>`
          : i.inv ? (i.done ? '<span class="st on">' + ic('check') + '</span>' : `<button class="btn sm" data-act="payInv" data-id="${esc(i.id)}" data-ym="${esc(i.ym)}">Pagar</button>`)
          : `<button class="st ${i.done ? 'on' : ''}" data-act="togglePaid" data-id="${esc(i.id)}" aria-pressed="${i.done}" aria-label="${i.type === 'inc' ? 'Recebido' : 'Pago'}: ${esc(i.title)}">${ic('check')}</button>`}</li>`).join('')}</ul>`
        : '<p class="muted small">Nada neste dia.</p>'}</section>`;
    return pageHead('Agenda', `<button class="btn primary sm" data-act="newEvent">${ic('plus')}Compromisso</button>`, monthNav(ym))
      + `<form class="qadd" data-form="quickEvent"><span class="qi">${ic('plus')}</span><input name="q" placeholder='Adicionar rápido… ex.: "Dentista sexta 14h" ou "Reunião amanhã às 9"' aria-label="Adicionar compromisso rápido" autocomplete="off"><button class="btn sm primary">Adicionar</button></form>
      <div class="chips fchips">${chip('ev', 'Compromissos')}${chip('bill', 'Contas e faturas')}${chip('inc', 'Receitas previstas')}${chip('done', 'Concluídos')}</div>
      <div class="grid3"><div class="stat"><div class="label">Hoje · ${esc(WDAYS[weekday(today())])}, ${+today().slice(8)}</div><div class="value sm">${td.filter(i => i.type === 'ev').length} compromisso${td.filter(i => i.type === 'ev').length !== 1 ? 's' : ''}, ${td.filter(i => i.type === 'bill').length} conta${td.filter(i => i.type === 'bill').length !== 1 ? 's' : ''} vence${td.filter(i => i.type === 'bill').length !== 1 ? 'm' : ''}</div></div>
        <div class="stat"><div class="label">Ainda a pagar em ${esc(MONTHS[+ym.slice(5) - 1])}</div><div class="value">${fmt(sum(payM))}</div><div class="small muted">${payM.length} contas e faturas</div></div>
        <div class="stat"><div class="label">A receber em ${esc(MONTHS[+ym.slice(5) - 1])}</div><div class="value in">${fmt(sum(recM))}</div><div class="small muted">${recM.length ? recM.length + ' receitas previstas' : 'Nenhuma receita prevista pendente'}</div></div></div>
      <div class="cal-wrap"><div class="cal card flush"><div class="wd">${['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map(w => `<span>${w}</span>`).join('')}</div><div class="cells">${cells}</div></div>${dayPanel}</div>`;
  },

  // ---------------------------------------------------------- relatórios
  relatorios() {
    const ym = ui.month, t = ui.rtab, fc = ui.runpaid;
    const unpaid = `<label class="check small"><input type="checkbox" data-act="runpaid" ${fc ? 'checked' : ''}> Considerar lançamentos não pagos</label>`;
    let body = '';
    if (t === 'cat') {
      const rows = spendByCat(ym, ui.rkind, fc), tot = sum(rows, r => r.value);
      body = `<div class="row between rtools"><div class="seg">${[['out', 'Despesas'], ['in', 'Receitas']].map(([k, l]) => `<button aria-checked="${ui.rkind === k}" data-act="rkind" data-v="${k}">${l}</button>`).join('')}</div>${unpaid}</div>
        ${tot ? `<div class="rep-cat">${donut(rows, tot, `<small>${ui.rkind === 'out' ? 'Despesas' : 'Receitas'}</small><b>${fmt(tot)}</b>`)}
        <ul class="list">${rows.map(r => `<li class="clickable" data-act="filterGo" data-k="cat" data-v="${esc(r.id)}" ${r.id ? '' : 'data-none'}>${dot(r.icon, r.color)}<div class="main"><div class="title">${esc(r.label)}</div>${bar(r.value / rows[0].value * 100)}</div>
          <div class="amt"><span class="num">${fmt(r.value)}</span><small class="muted">${(r.value / tot * 100).toFixed(1).replace('.', ',')}%</small></div></li>`).join('')}</ul></div>`
        : empty('chart', 'Nenhum lançamento no período', 'Adicione lançamentos para ver seus relatórios.')}`;
    } else if (t === 'io') {
      const months = Array.from({ length: 12 }, (_, i) => addMonths(ym, i - 11)), data = months.map(m => ({ m, ...monthTotals(m, fc) }));
      const max = Math.max(1, ...data.map(d => Math.max(d.inc, d.out))), ti = sum(data, d => d.inc), to = sum(data, d => d.out);
      body = `<div class="row between rtools"><div class="legend"><span><i class="sw s-in"></i>Entradas</span><span><i class="sw s-out"></i>Saídas</span></div>${unpaid}</div>
        <div class="grid3"><div class="stat"><div class="label">Entradas (12 meses)</div><div class="value in">${fmt(ti)}</div></div><div class="stat"><div class="label">Saídas (12 meses)</div><div class="value out">${fmt(to)}</div></div>
          <div class="stat"><div class="label">Resultado · média mensal</div><div class="value">${fmt(ti - to)}</div><div class="small muted">${fmt(Math.round((ti - to) / 12))} por mês</div></div></div>
        <div class="cols c12">${data.map(d => `<div class="col ${d.m === ym ? 'cur' : ''}" tabindex="0" data-tip="${esc(monthLabel(d.m))} — entradas ${fmt(d.inc)}, saídas ${fmt(d.out)}, resultado ${fmt(d.inc - d.out)}">
          <div class="pair"><span class="b s-in" style="height:${(d.inc / max * 100).toFixed(1)}%"></span><span class="b s-out" style="height:${(d.out / max * 100).toFixed(1)}%"></span></div><span class="cl">${esc(monthShort(d.m))}</span></div>`).join('')}</div>
        <details class="tview"><summary>Ver tabela</summary><table class="dtable"><thead><tr><th>Mês</th><th class="num">Entradas</th><th class="num">Saídas</th><th class="num">Resultado</th></tr></thead>
          <tbody>${data.map(d => `<tr><td>${esc(monthShort(d.m))}/${d.m.slice(2, 4)}</td><td class="num">${fmt(d.inc)}</td><td class="num">${fmt(d.out)}</td><td class="num">${fmt(d.inc - d.out)}</td></tr>`).join('')}</tbody></table></details>`;
    } else if (t === 'acc') {
      const a = get(ui.racc);
      if (!a) body = `<div class="pickacc"><h3>Escolha uma conta</h3><p class="muted small">Veja entradas, saídas e a evolução do saldo no período.</p>
        <ul class="list">${accounts().map(x => `<li class="clickable" data-act="racc" data-v="${esc(x.id)}">${dot(x.icon, x.color)}<div class="main"><div class="title">${esc(x.name)}</div><div class="meta">Conta manual</div></div><span class="chev">${ic('chevR')}</span></li>`).join('')}</ul></div>`;
      else {
        const first = `${ym}-01`, last = withDay(ym, 31), n = lastDay(ym), b0 = balance(a, addDays(first, -1), fc);
        const mv = txs().filter(x => inMonth(x, ym) && (fc || x.paid || x.kind === 'invpay') && delta(x, a.id));
        const inS = sum(mv.filter(x => delta(x, a.id) > 0), x => delta(x, a.id)), outS = -sum(mv.filter(x => delta(x, a.id) < 0), x => delta(x, a.id));
        const pts = Array.from({ length: n }, (_, i) => balance(a, withDay(ym, i + 1), fc));
        const lo = Math.min(0, ...pts, b0), hi = Math.max(1, ...pts, b0), y = v => (100 - (v - lo) / (hi - lo || 1) * 92 - 4).toFixed(1);
        const path = pts.map((v, i) => `${i ? 'L' : 'M'}${(i / (n - 1) * 300).toFixed(1)} ${y(v)}`).join(' ');
        body = `<div class="row rtools"><button class="btn sm ghost" data-act="racc" data-v="">${ic('chevL')}Contas</button>${dot(a.icon, a.color, 'sm')}<b>${esc(a.name)}</b><span class="spacer"></span>${unpaid}</div>
          <div class="grid3"><div class="stat"><div class="label">Saldo inicial</div><div class="value">${fmt(b0)}</div></div><div class="stat"><div class="label">Entradas · saídas</div><div class="value sm"><span class="in">${fmt(inS)}</span> · <span class="out">${fmt(outS)}</span></div></div>
            <div class="stat"><div class="label">Saldo final${fc ? ' previsto' : ''}</div><div class="value">${fmt(balance(a, last, fc))}</div></div></div>
          <div class="card line"><svg viewBox="0 0 300 100" preserveAspectRatio="none" role="img" aria-label="Evolução do saldo"><line x1="0" x2="300" y1="${y(0)}" y2="${y(0)}" class="zero-l"/><path d="${path}" class="ln"/><path d="${path} L300 100 L0 100 Z" class="ar"/></svg>
            <div class="row between small muted"><span>1</span><span>${Math.ceil(n / 2)}</span><span>${n}</span></div></div>
          <ul class="list">${mv.sort((p, q) => p.date.localeCompare(q.date)).map(x => txRow(x, { showDate: true })).join('') || '<li class="muted">Sem movimentações.</li>'}</ul>`;
      }
    } else {
      const map = new Map();
      for (const x of txs()) if (x.kind === 'out' && inMonth(x, ym) && (fc || done(x))) for (const tg of x.tags || []) map.set(tg, (map.get(tg) || 0) + myPart(x));
      const rows = [...map].filter(([id]) => get(id)).map(([id, value]) => ({ label: '#' + get(id).name, value })).sort((a, b) => b.value - a.value);
      body = `<div class="row between rtools"><span class="muted small">Despesas por tag</span>${unpaid}</div>` + (rows.length ? hbars(rows, rows[0].value) : empty('tag', 'Nenhum lançamento com tags no período', 'Marque lançamentos com tags para comparar gastos por assunto (ex.: #viagem, #reforma).'));
    }
    return pageHead('Relatórios', `<button class="btn sm icon" data-act="print" aria-label="Imprimir" title="Imprimir">${ic('print')}</button>`, monthNav(ym))
      + tabs([['cat', 'Categorias'], ['io', 'Entradas x Saídas'], ['acc', 'Contas'], ['tag', 'Tags']], t, 'rtab') + `<div class="card rep">${body}</div>`;
  },

  // ---------------------------------------------------------- limite de gastos
  limites() {
    const ym = ui.month, fc = ui.runpaid, spent = new Map(spendByCat(ym, 'out', fc).map(r => [r.id, r.value]));
    const budgets = new Map(list('budget').map(b => [b.categoryId, b.amount]));
    const tl = sum([...budgets].filter(([c]) => get(c) && !get(c).archived), ([, v]) => v), ts = sum([...budgets.keys()], c => spent.get(c) || 0);
    const cur = ym === today().slice(0, 7), dayPct = cur ? (+today().slice(8) / lastDay(ym)) * 100 : ym < today().slice(0, 7) ? 100 : 0;
    const rows = topCats('out').map(c => {
      const lim = budgets.get(c.id) || 0, s = spent.get(c.id) || 0;
      return `<li>${dot(c.icon, c.color)}<div class="main"><div class="row between"><span class="title">${esc(c.name)}</span><span class="small ${lim && s > lim ? 'late' : 'muted'}">${lim ? `${fmt(s)} de ${fmt(lim)}` : s ? `${fmt(s)} · sem limite` : ''}</span></div>
        ${lim ? bar(s / lim * 100, s > lim ? 'over' : s > lim * .8 ? 'near' : '') : '<div class="bar nolim"></div>'}</div>
        <button class="btn icon sm ghost" data-act="setBudget" data-id="${esc(c.id)}" aria-label="${lim ? 'Alterar' : 'Definir'} limite de ${esc(c.name)}">${ic(lim ? 'edit' : 'plus')}</button></li>`;
    }).join('');
    return pageHead('Limite de gastos', `<label class="check small"><input type="checkbox" data-act="runpaid" ${fc ? 'checked' : ''}> Incluir não pagos</label>`, monthNav(ym))
      + `<section class="card"><div class="lim-top"><span class="out">despesas</span><b>${fmt(ts)}</b> <span class="muted">de ${fmt(tl)}</span></div>
        <div class="limbar">${bar(tl ? ts / tl * 100 : 0, tl && ts > tl ? 'over' : '')}${dayPct > 0 && dayPct < 100 ? `<span class="todaymk" style="left:${dayPct.toFixed(1)}%"><span>Hoje</span></span>` : ''}</div>
        <p class="small muted">${tl ? (ts > tl ? `Você passou ${fmt(ts - tl)} do total planejado.` : `Ainda pode gastar ${fmt(tl - ts)} este mês.`) : 'Toque no + de uma categoria para definir quanto quer gastar por mês.'}</p></section>
      <section class="card"><ul class="list">${rows}</ul></section>`;
  },

  // ---------------------------------------------------------- contas
  contas() {
    const act = accounts(), arch = list('account').filter(a => a.archived).sort(byName);
    const row = a => `<li class="clickable" data-act="filterGo" data-k="origin" data-v="a:${esc(a.id)}">${dot(a.icon || 'wallet', a.color)}<div class="main"><div class="title">${esc(a.name)}</div>
      <div class="meta">Conta manual${a.excludeTotal ? ' · fora do saldo geral' : ''}${a.archived ? ' · arquivada' : ''}</div></div>
      <div class="amt">${money(balance(a, today()))}<small class="muted">previsto ${fmt(balance(a, withDay(today().slice(0, 7), 31), true))}</small></div>
      <button class="btn icon sm ghost" data-act="editAccount" data-id="${esc(a.id)}" aria-label="Editar ${esc(a.name)}">${ic('edit')}</button></li>`;
    return pageHead('Contas', `<button class="btn primary sm" data-act="newAccount">${ic('plus')}Nova conta</button>`)
      + `<section class="card"><div class="kv"><span class="muted">Saldo geral hoje</span><b class="num">${fmt(totalBalance(today()))}</b></div><ul class="list">${act.map(row).join('')}</ul></section>`
      + (arch.length ? `<details class="card arch"><summary>Arquivadas (${arch.length})</summary><ul class="list">${arch.map(row).join('')}</ul></details>` : '');
  },

  // ---------------------------------------------------------- pessoas
  pessoas() {
    const ps = people(), { owed, owe } = peopleTotals();
    const row = p => { const b = personBalance(p.id);
      return `<li class="clickable" data-act="go" data-href="#pessoa/${esc(p.id)}">${avatar(p)}<div class="main"><div class="title">${esc(p.name)}</div>
        <div class="meta">${b > 0 ? 'te deve' : b < 0 ? 'você deve' : 'quitado'}</div></div><div class="amt">${money(Math.abs(b), b > 0 ? 'in' : b < 0 ? 'out' : '')}</div><span class="chev">${ic('chevR')}</span></li>`; };
    return pageHead('Pessoas', `<button class="btn primary sm" data-act="newPerson">${ic('plus')}Nova pessoa</button>`)
      + `<div class="stats3"><div class="stat"><div class="label">Os outros te devem</div><div class="value in">${fmt(owed)}</div></div>
        <div class="stat"><div class="label">Você deve</div><div class="value out">${fmt(owe)}</div></div>
        <div class="stat"><div class="label">Em mãos + a receber</div><div class="value">${fmt(totalBalance(today()) + owed - owe)}</div></div></div>`
      + (ps.length ? `<section class="card"><ul class="list">${ps.sort((a, b) => personBalance(b.id) - personBalance(a.id)).map(row).join('')}</ul></section>`
        : `<section class="card">${empty('users', 'Ninguém cadastrado ainda', 'Cadastre quem usa seu cartão, quem te deve ou de quem você pegou emprestado. O saldo de cada um entra no seu “em mãos + a receber”.', `<button class="btn primary" data-act="newPerson">${ic('plus')}Nova pessoa</button>`)}</section>`);
  },
  pessoa(id) {
    const p = get(id); if (!p || p.t !== 'person') { location.hash = '#pessoas'; return ''; }
    const mv = personMoves(id), b = sum(mv, m => m.v);
    let run = 0; const rows = mv.map(m => { run += m.v; return { ...m, run }; }).reverse();
    const what = m => m.x.kind === 'out' ? `Parte dela em “${esc(m.x.desc)}”` + (m.x.share < m.x.amount ? ` <span class="muted">(de ${fmt(m.x.amount)})</span>` : '')
      : esc(m.x.desc || (m.x.kind === 'lend' ? 'Empréstimo' : 'Pagamento'));
    const meta = m => [fmtDate(m.x.date), m.x.kind === 'out' ? originName(m.x) : m.x.accountId ? (m.x.kind === 'lend' ? 'saiu de ' : 'entrou em ') + (get(m.x.accountId)?.name || '—') : 'sem movimentar conta'].map(esc).join(' · ');
    return `<a class="back" href="#pessoas">${ic('chevL')}Pessoas</a>`
      + pageHead(`${avatar(p)} ${esc(p.name)}`, `<button class="btn sm" data-act="editPerson" data-id="${esc(id)}">${ic('edit')}<span>Editar</span></button>`)
      + `<section class="hero"><div class="hero-top"><span class="label">${b > 0 ? `${esc(p.name)} te deve` : b < 0 ? `Você deve a ${esc(p.name)}` : 'Tudo quitado'}</span></div>
        <div class="big num">${fmt(Math.abs(b))}</div>
        <div class="quick">${b > 0 ? `<button data-act="personMove" data-id="${esc(id)}" data-kind="repay">${ic('down')}Recebi</button>` : ''}
          <button data-act="personMove" data-id="${esc(id)}" data-kind="lend">${ic('up')}Emprestei</button>
          ${b <= 0 ? `<button data-act="personMove" data-id="${esc(id)}" data-kind="repay">${ic('down')}Peguei emprestado</button>` : ''}
          ${b > 0 ? `<button data-act="charge" data-id="${esc(id)}">${ic('send')}Cobrar</button>` : ''}</div></section>`
      + `<section class="card"><div class="ch"><h2>Histórico</h2></div>${rows.length ? `<ul class="list">${rows.map(m => `<li class="clickable" data-act="editTx" data-id="${esc(m.x.id)}">
          ${dot(m.v > 0 ? 'up' : 'down', m.v > 0 ? 'var(--out)' : 'var(--in)')}<div class="main"><div class="title">${what(m)}</div><div class="meta">${meta(m)}</div></div>
          <div class="amt">${money(Math.abs(m.v), m.v > 0 ? 'out' : 'in')}<small class="muted">saldo ${fmt(m.run)}</small></div><span class="chev">${ic('chevR')}</span></li>`).join('')}</ul>`
        : `<p class="muted small">Sem movimentos. Use “Emprestei”, ou numa despesa toque em “Alguém deve” para dizer quanto ${esc(p.name)} te deve.</p>`}</section>`;
  },

  // ---------------------------------------------------------- cartões
  cartoes() {
    const cs = cards(), arch = list('card').filter(c => c.archived);
    return pageHead('Cartões de crédito', `<button class="btn primary sm" data-act="newCard">${ic('plus')}Adicionar cartão</button>`)
      + (cs.length ? `<section class="card"><ul class="list">${cs.map(cardSummary).join('')}</ul></section>`
        : `<section class="card">${empty('card', 'Lista de cartões de crédito', 'Aqui você verá todos os seus cartões. Entre em um deles para ver a fatura, pagar e importar.', `<button class="btn primary" data-act="newCard">${ic('plus')}Adicionar cartão</button>`)}</section>`)
      + (arch.length ? `<details class="card arch"><summary>Arquivados (${arch.length})</summary><ul class="list">${arch.map(c => `<li class="clickable" data-act="editCard" data-id="${esc(c.id)}">${dot('card', c.color)}<div class="main"><div class="title">${esc(c.name)}</div></div></li>`).join('')}</ul></details>` : '');
  },
  cartao(id, ym) {
    const c = get(id); if (!c) { location.hash = '#cartoes'; return ''; }
    ym = ym || currentInvoiceMonth(c); ui.inv[id] = ym;
    const inv = invoice(c, ym), used = cardUsed(c);
    return `<a class="back" href="#cartoes">${ic('chevL')}Cartões</a>`
      + pageHead(`${dot('card', c.color)} ${esc(c.name)}`, `<button class="btn sm" data-act="editCard" data-id="${esc(c.id)}">${ic('edit')}<span>Editar</span></button>`,
        `<div class="mnav"><a class="btn icon ghost" href="#cartao/${esc(id)}/${addMonths(ym, -1)}" aria-label="Fatura anterior">${ic('chevL')}</a><span class="mtitle">Fatura de ${esc(monthLabel(ym))}</span><a class="btn icon ghost" href="#cartao/${esc(id)}/${addMonths(ym, 1)}" aria-label="Próxima fatura">${ic('chevR')}</a></div>`)
      + `<section class="hero inv"><div class="hero-top"><span class="label">Valor da fatura</span><span class="badge s-${inv.status}">${INV_LABEL[inv.status]}</span></div>
        <div class="big num">${fmt(inv.total)}</div>
        <div class="hero-row"><div><dt>Fecha em</dt><dd>${fmtDate(inv.close)}</dd></div><div><dt>Vence em</dt><dd>${fmtDate(inv.due)}</dd></div>
          <div><dt>Pago</dt><dd class="num">${fmt(inv.paid)}</dd></div><div><dt>Falta pagar</dt><dd class="num">${fmt(inv.rest)}</dd></div></div>
        <div class="quick">${inv.rest > 0 ? `<button data-act="payInv" data-id="${esc(id)}" data-ym="${ym}">${ic('check')}Pagar fatura</button>` : ''}
          <button data-act="newTx" data-kind="out" data-card="${esc(id)}" data-ym="${ym}">${ic('plus')}Despesa no cartão</button><button data-act="importInv" data-card="${esc(id)}" data-ym="${ym}">${ic('upload')}Importar fatura</button></div></section>
      ${c.limit ? `<section class="card"><div class="row between"><b>Limite</b><span class="small muted">Usado ${fmt(used)} de ${fmt(c.limit)}</span></div>${bar(used / c.limit * 100, used > c.limit ? 'over' : '')}<p class="small muted">Disponível: <b>${fmt(c.limit - used)}</b></p></section>` : ''}
      <section class="card flush"><div class="ch pad"><h2>Compras (${inv.items.length})</h2></div>
        ${inv.items.length ? `<ul class="list">${inv.items.map(x => txRow(x, { showDate: true })).join('')}</ul>` : `<p class="muted small pad">Nenhuma compra nesta fatura.</p>`}
        ${inv.payments.length ? `<div class="ch pad"><h2>Pagamentos</h2></div><ul class="list">${inv.payments.map(x => txRow(x, { showDate: true })).join('')}</ul>` : ''}</section>`;
  },

  // ---------------------------------------------------------- categorias
  categorias() {
    const k = ui.ctab, archived = list('category').filter(c => c.kind === k && c.archived).sort(byName);
    const row = (c, sub) => `<li class="${sub ? 'sub' : ''}">${dot(c.icon || 'dots', c.color)}<div class="main clickable" data-act="editCat" data-id="${esc(c.id)}"><span class="title">${esc(c.name)}</span></div>
      ${!sub ? `<button class="btn sm ghost" data-act="newCat" data-parent="${esc(c.id)}">${ic('plus')}<span>Subcategoria</span></button>` : ''}
      <button class="btn sm ghost" data-act="archCat" data-id="${esc(c.id)}">${ic('archive')}<span>Arquivar</span></button></li>`;
    return pageHead('Categorias', `<button class="btn primary sm" data-act="newCat">${ic('plus')}Categoria de ${k === 'out' ? 'despesa' : 'receita'}</button>`)
      + tabs([['out', 'Despesas'], ['in', 'Receitas']], k, 'ctab')
      + `<section class="card"><ul class="list cats">${topCats(k).map(c => row(c) + subCats(c.id).map(s => row(s, true)).join('')).join('')}</ul></section>`
      + (archived.length ? `<details class="card arch"><summary>Arquivadas (${archived.length})</summary><ul class="list">${archived.map(c => `<li>${dot(c.icon, c.color)}<span class="main">${esc(c.name)}</span><button class="btn sm" data-act="archCat" data-id="${esc(c.id)}">Restaurar</button></li>`).join('')}</ul></details>` : '');
  },

  // ---------------------------------------------------------- tags
  tags() {
    const ts = tags(), used = id => txs().filter(x => (x.tags || []).includes(id)).length;
    return pageHead('Tags', `<button class="btn primary sm" data-act="newTag">${ic('plus')}Nova tag</button>`)
      + `<section class="card">${ts.length ? `<ul class="list">${ts.map(t => `<li class="clickable" data-act="editTag" data-id="${esc(t.id)}">${dot('tag', 'var(--brand)')}<div class="main"><div class="title">#${esc(t.name)}</div><div class="meta">${used(t.id)} lançamento${used(t.id) !== 1 ? 's' : ''}</div></div>
          <button class="btn sm ghost" data-act="filterGo" data-k="tag" data-v="${esc(t.id)}">Ver lançamentos</button></li>`).join('')}</ul>`
        : empty('tag', 'Você ainda não cadastrou nenhuma tag', 'Tags ajudam a marcar lançamentos e filtrar depois (ex.: #viagem, #reforma). Crie a primeira para começar.', `<button class="btn primary" data-act="newTag">${ic('plus')}Nova tag</button>`)}</section>`;
  },

  // ---------------------------------------------------------- configurações
  ajustes() {
    const t = ui.cfg, p = prefs();
    const opt = (name, cur, items) => `<div class="radios">${items.map(([v, l]) => `<label><input type="radio" name="${name}" value="${v}" ${String(cur) === String(v) ? 'checked' : ''} data-pref="${name}"> ${l}</label>`).join('')}</div>`;
    const set = (title, desc, ctl) => `<div class="setrow"><div><h3>${title}</h3><p class="small muted">${desc}</p></div><div>${ctl}</div></div>`;
    let body = '';
    if (t === 'pref') {
      const theme = localStorage.getItem('carteira.theme') || 'auto';
      body = set('Seu nome', 'Usado na saudação da visão geral.', `<input type="text" data-pref="name" value="${esc(p.name)}" placeholder="Como quer ser chamado" aria-label="Seu nome">`)
        + set('Ordenação dos lançamentos', 'Ordem (pela data) em que os lançamentos aparecem na lista.', opt('order', p.order, [['asc', 'Crescente'], ['desc', 'Decrescente']]))
        + set('Saldo diário', 'Mostra o saldo previsto ao final de cada dia na tela de Lançamentos.', opt('daily', p.daily, [[true, 'Sim'], [false, 'Não']]))
        + set('Tema', 'Claro, escuro ou igual ao do aparelho.', opt('theme', theme, [['light', 'Claro'], ['dark', 'Escuro'], ['auto', 'Automático']]))
        + set('Nome deste aparelho', 'Aparece no arquivo de sincronização para você saber de onde ele veio.', `<input type="text" data-pref="device" value="${esc(deviceName())}" aria-label="Nome do aparelho">`);
    } else if (t === 'sync') {
      const n = dirty(), le = +localStorage.getItem('carteira.lastExport'), li = +localStorage.getItem('carteira.lastImport');
      body = `<div class="syncbox"><p>Os dados ficam <b>só neste navegador</b>, cifrados com a sua senha. Para levar ao outro aparelho, exporte aqui e importe lá (e vice-versa). A importação junta os dois lados: vale a alteração mais recente de cada lançamento.</p>
          <ul class="facts"><li>${ic('shield')}O arquivo é compactado, cifrado e tem verificação de integridade: se for danificado, a importação é recusada inteira e nada muda.</li>
          <li>${ic('history')}Antes de cada importação o app guarda uma cópia do que você tinha (as 3 últimas ficam abaixo).</li></ul>
          <p class="${n ? 'warn' : 'muted'}">${n ? `<b>${n} alteraç${n > 1 ? 'ões' : 'ão'}</b> ainda não exportada${n > 1 ? 's' : ''}.` : 'Tudo exportado.'} ${le ? `Última exportação: ${new Date(le).toLocaleString('pt-BR')}.` : ''} ${li ? `Última importação: ${new Date(li).toLocaleString('pt-BR')}.` : ''}</p>
          <div class="row"><button class="btn primary" data-act="export">${ic('download')}Exportar arquivo</button>${navigator.canShare ? `<button class="btn" data-act="export" data-mode="share">${ic('share')}Enviar para o outro aparelho</button>` : ''}
          <label class="btn">${ic('upload')}Importar arquivo<input type="file" class="vh" id="syncIn" accept=".json,.txt,application/json,text/plain"></label></div></div>
        <h3 class="sh">Cópias de segurança automáticas</h3><div id="backups" class="small muted">Carregando…</div>`;
    } else if (t === 'sec') {
      body = set('Senha', 'A senha cifra todos os dados deste aparelho. Não há como recuperá-la.', `<button class="btn" data-act="changePw">${ic('lock')}Trocar senha</button>`)
        + set('Bloquear automaticamente', 'Pede a senha de novo depois de um tempo com o app em segundo plano.', opt('lockMin', p.lockMin, [[1, '1 min'], [5, '5 min'], [15, '15 min'], [60, '1 hora']]))
        + set('Bloquear agora', 'Fecha a sessão neste aparelho.', `<button class="btn" data-act="lock">${ic('lock')}Bloquear</button>`);
    } else if (t === 'alert') {
      const perm = window.Notification ? Notification.permission : 'unsupported';
      body = `<p class="muted">Receba avisos de contas a pagar, faturas e compromissos. Como o app funciona sem servidor, os avisos aparecem quando você abre a Carteira.</p>`
        + set('Notificações do sistema', perm === 'unsupported' ? 'Este navegador não suporta notificações.' : perm === 'denied' ? 'Bloqueadas nas configurações do navegador.' : 'Mostra um aviso do sistema ao abrir o app, além do aviso na tela.',
          perm === 'granted' ? `<span class="badge s-paga">Ativadas</span>` : perm === 'default' ? `<button class="btn primary" data-act="notify">${ic('bell')}Ativar notificações</button>` : '')
        + set('Avisar com antecedência', 'Contas e faturas que vencem em até:', opt('notifyDays', p.notifyDays, [[0, 'No dia'], [1, '1 dia'], [3, '3 dias'], [7, '7 dias']]));
    } else if (t === 'log') {
      const rows = ACT.filter(a => (!ui.logAcc || a.accountId === ui.logAcc) && (!ui.logCat || a.categoryId === ui.logCat));
      body = `<p class="muted small">Registro do que foi criado, alterado ou excluído neste aparelho nos últimos 90 dias.</p>
        <div class="filters"><label class="fsel"><select data-log="logAcc" aria-label="Conta"><option value="">Todas as contas</option>${originOptions(ui.logAcc ? (get(ui.logAcc)?.t === 'card' ? 'c:' : 'a:') + ui.logAcc : '').replace(/value="[ac]:/g, 'value="')}</select></label>
        <label class="fsel"><select data-log="logCat" aria-label="Categoria">${catOptions('', ui.logCat, 'Todas as categorias')}</select></label></div>
        ${rows.length ? `<ul class="list">${rows.slice(0, 200).map(a => `<li><span class="badge ${a.kind === 'del' ? 's-atrasada' : a.kind === 'new' ? 's-paga' : ''}">${a.kind === 'del' ? 'Excluído' : a.kind === 'new' ? 'Criado' : 'Alterado'}</span>
          <div class="main"><div class="title">${esc(a.desc)}</div><div class="meta">${new Date(a.at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}${a.accountId ? ' · ' + esc(get(a.accountId)?.name || '') : ''}</div></div>${a.amount ? money(a.amount) : ''}</li>`).join('')}</ul>`
          : empty('history', 'Nenhuma atividade nos últimos 90 dias', 'Quando você criar, editar ou excluir um lançamento, o registro aparece aqui.')}`;
    } else {
      body = `<div id="storage" class="small muted"></div>`
        + set('Começar do zero', 'Exclui todos os lançamentos e compromissos. Contas, cartões, categorias e tags continuam.', `<button class="btn danger" data-act="wipeTx">Excluir meus lançamentos</button>`)
        + set('Apagar tudo neste aparelho', 'Remove todos os dados e a senha deste navegador. Outros aparelhos e arquivos exportados não são afetados.', `<button class="btn danger" data-act="wipeAll">Apagar dados deste aparelho</button>`);
    }
    return pageHead('Configurações') + tabs([['pref', 'Preferências'], ['sync', 'Sincronização'], ['sec', 'Segurança'], ['alert', 'Alertas'], ['log', 'Atividades'], ['data', 'Dados']], t, 'cfg') + `<section class="card cfg">${body}</section>`;
  },
};
