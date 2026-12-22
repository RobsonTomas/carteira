'use strict';
/* Carteira — formulários (janelas de criação/edição). */

const delBtn = (label = 'Excluir') => `<button type="button" class="btn danger" data-del>${ic('trash')}<span>${label}</span></button>`;
function onDelete(d, fn) { const b = $('[data-del]', d); if (b) b.onclick = async () => { try { if (await fn() !== false) { d.close(); render(); } } catch (e) { toast(errMsg(e)); } }; }
const KIND_LABEL = { out: 'Despesa', in: 'Receita', transfer: 'Transferência' };

// ============================================================ lançamento (despesa / receita / transferência)
function txModal(tx = {}) {
  if (tx.kind === 'invpay') return invPayModal(get(tx.cardId), tx.invoice, tx);
  if (tx.kind === 'lend' || tx.kind === 'repay') return personMoveModal(get(tx.personId), tx.kind, tx);
  const isNew = !tx.id;
  let kind = tx.kind || 'out';
  const st = { tags: new Set(tx.tags || []), panel: tx.note ? 'note' : '' };
  const descs = [...new Set(txs().map(x => x.desc))].slice(-400);
  const origin0 = tx.cardId ? 'c:' + tx.cardId : 'a:' + (tx.accountId || prefs().lastAcc || accounts()[0]?.id || '');
  const body = () => {
    const isT = kind === 'transfer', accs = accounts();
    return `
      ${!isNew && tx.seriesId ? `<p class="series-tag">${ic('repeat')}${esc(seriesInfo(tx))}</p>` : ''}
      <div class="amount-big">${field('Valor', amountInput(tx.amount))}</div>
      ${field('Descrição', `<input type="text" name="desc" ${isT ? '' : 'required'} value="${esc(tx.desc || (isT ? 'Transferência' : ''))}" list="descList" placeholder="${kind === 'in' ? 'Ex.: Salário' : isT ? 'Transferência' : 'Ex.: Mercado, conta de luz'}" autocomplete="off">`)}
      <datalist id="descList">${descs.map(d => `<option value="${esc(d)}">`).join('')}</datalist>
      <div class="f"><span class="flabel">Data</span><div class="datepick"><input type="date" name="date" required value="${esc(tx.date || today())}" aria-label="Data">
        <button type="button" class="chip" data-day="0">Hoje</button><button type="button" class="chip" data-day="-1">Ontem</button></div></div>
      ${isT ? `<div class="grid2">${field('Sai da conta', `<select name="from">${options(accs, tx.accountId || accs[0]?.id)}</select>`)}${field('Entra na conta', `<select name="to">${options(accs, tx.toAccountId || accs[1]?.id)}</select>`)}</div>`
        : `<div class="grid2">${field(kind === 'out' ? 'Conta / cartão' : 'Conta', `<select name="origin">${originOptions(origin0, kind === 'out')}</select>`)}
          ${field('Categoria', `<select name="cat">${catOptions(kind, tx.categoryId)}</select>`)}</div>
          <div class="f inv-f hidden"><span class="flabel">Fatura</span><select name="invoice" aria-label="Fatura"></select></div>`}
      <div class="paid-f">${toggle('paid', kind === 'in' ? 'Recebido' : isT ? 'Transferência realizada' : 'Pago', isNew ? (tx.paid ?? (tx.date || today()) <= today()) : !!tx.paid,
        kind === 'in' ? 'Desligue se ainda vai receber' : isT ? '' : 'Desligue para lançar como conta a pagar')}</div>
      <p class="small warnbox hidden" data-fut>${ic('info')}Data futura marcada como ${kind === 'in' ? 'recebida' : 'paga'}: só entra no saldo nessa data. Se já ${kind === 'in' ? 'recebeu' : 'pagou'}, use a data de hoje.</p>
      <div class="tools" role="group" aria-label="Mais opções">
        ${isNew && !isT ? `<button type="button" class="tool ${st.panel === 'rep' ? 'on' : ''}" data-panel="rep">${ic('repeat')}<span>Repetir</span></button>` : ''}
        ${kind === 'out' ? `<button type="button" class="tool ${st.panel === 'share' ? 'on' : ''}" data-panel="share">${ic('users')}<span>${tx.personId && get(tx.personId) ? 'Deve: ' + esc(get(tx.personId).name) : 'Alguém deve'}</span></button>` : ''}
        <button type="button" class="tool ${st.panel === 'note' ? 'on' : ''}" data-panel="note">${ic('note')}<span>Observação</span></button>
        ${!isT ? `<button type="button" class="tool ${st.panel === 'tags' ? 'on' : ''}" data-panel="tags">${ic('tag')}<span>Tags${st.tags.size ? ` (${st.tags.size})` : ''}</span></button>` : ''}</div>
      <div class="panel ${st.panel === 'rep' ? '' : 'hidden'}" data-p="rep">
        <div class="seg" role="radiogroup" aria-label="Repetir"><label><input type="radio" name="rmode" value="no" checked><span>Não repete</span></label>
          <label><input type="radio" name="rmode" value="fixed"><span>Fixa mensal</span></label><label><input type="radio" name="rmode" value="inst"><span>Parcelada</span></label></div>
        <div class="rep-inst hidden"><div class="grid2">${field('Parcelas', '<input type="number" inputmode="numeric" name="n" min="2" max="120" value="2">')}
          ${field('O valor informado é', '<select name="vmode"><option value="total">o total da compra</option><option value="each">de cada parcela</option></select>')}</div><p class="small muted" data-instprev></p></div>
        <p class="small muted rep-fixed hidden">Para aluguel, salário, assinaturas: o app cria os próximos 12 meses e vai renovando. Se o valor mudar num mês, edite só aquele.</p></div>
      ${kind === 'out' ? `<div class="panel ${st.panel === 'share' ? '' : 'hidden'}" data-p="share">
        <p class="small muted">Comprou para alguém ou dividiu a conta? Diga quem te deve. Só a sua parte conta como despesa; o resto aparece em Pessoas como “a receber”.</p>
        <div class="grid2">${field('Quem deve', `<select name="person"><option value="">Ninguém</option>${people().map(p => `<option value="${esc(p.id)}" ${p.id === tx.personId ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}<option value="+">+ Nova pessoa…</option></select>`)}
          ${field('Quanto é dela', `<div class="money"><span>R$</span><input type="text" inputmode="decimal" name="share" value="${tx.share ? moneyInput(tx.share) : ''}" placeholder="tudo" autocomplete="off"></div>`)}</div>
        <div class="chips"><button type="button" class="chip" data-sharefrac="1">Tudo</button><button type="button" class="chip" data-sharefrac="0.5">Metade</button></div></div>` : ''}
      <div class="panel ${st.panel === 'note' ? '' : 'hidden'}" data-p="note">${field('Observação', `<textarea name="note" rows="2">${esc(tx.note || '')}</textarea>`)}</div>
      <div class="panel ${st.panel === 'tags' ? '' : 'hidden'}" data-p="tags"><div class="chips" data-tags>${tagChips(st.tags)}</div>
        <div class="newtag"><input type="text" name="newtag" placeholder="Nova tag" aria-label="Nova tag" autocomplete="off"><button type="button" class="btn sm" data-addtag>${ic('plus')}Criar</button></div></div>`;
  };
  const kinds = isNew ? ['out', 'in', 'transfer'] : (kind === 'out' || kind === 'in') && !tx.cardId ? ['out', 'in'] : [];
  const head = kinds.length ? `<div class="ktabs" role="tablist">${kinds.map(k => `<button type="button" role="tab" class="kt k-${k}" aria-selected="${k === kind}" data-kind="${k}">${KIND_LABEL[k]}</button>`).join('')}</div>`
    : '';
  const title = isNew ? 'Novo lançamento' : 'Editar ' + KIND_LABEL[kind].toLowerCase();
  const foot = `${isNew ? '' : delBtn()}<span class="spacer"></span><button type="button" class="btn" data-close>Cancelar</button>
    ${isNew ? '<button type="submit" class="btn" value="again">Salvar e criar outro</button>' : ''}<button type="submit" class="btn primary" value="ok">${ic('check')}Salvar</button>`;
  let panelOpen = () => {};
  const d = openModal({
    title, head, body: body(), foot, cls: 'txm k-' + kind,
    isDirty: () => { const f = $('#modal form'); return !!f && (!!f.amount.value && f.amount.value !== moneyInput(tx.amount)); },
    async onSave(f, again) {
      const amount = parseMoney(f.amount.value);
      if (amount == null || amount <= 0) return fieldErr(f.amount, 'Informe um valor maior que zero. Ex.: 25,90');
      const base = { ...tx, t: 'tx', kind, amount, date: f.date.value, note: f.note.value.trim(), paid: f.paid.checked, createdAt: tx.createdAt || Date.now() };
      delete base.updatedAt;
      if (kind === 'transfer') {
        if (f.from.value === f.to.value) return fieldErr(f.to, 'Escolha contas diferentes.');
        Object.assign(base, { desc: f.desc.value.trim() || 'Transferência', accountId: f.from.value, toAccountId: f.to.value, cardId: null, invoice: undefined, categoryId: null, tags: [] });
      } else {
        const [ot, oid] = f.origin.value.split(':');
        if (!oid) return fieldErr(f.origin, 'Cadastre uma conta primeiro.');
        if (kind === 'out') {
          const pid = f.person?.value && f.person.value !== '+' ? f.person.value : null;
          const sh = pid ? (f.share.value.trim() ? parseMoney(f.share.value) : amount) : 0;
          if (pid && (sh == null || sh <= 0 || sh > amount)) { panelOpen('share'); return fieldErr(f.share, `Informe até ${fmt(amount)}, ou deixe vazio para “tudo”.`); }
          base.personId = pid; base.share = pid ? sh : 0;
        } else { base.personId = null; base.share = 0; }
        Object.assign(base, { desc: f.desc.value.trim(), categoryId: f.cat.value || null, tags: [...st.tags].filter(id => get(id)), toAccountId: undefined,
          accountId: ot === 'a' ? oid : null, cardId: ot === 'c' ? oid : null });
        if (base.cardId) { base.paid = true; base.invoice = f.invoice.value || invoiceMonthFor(get(oid), base.date); } else delete base.invoice;
        if (base.accountId) setPref('lastAcc', base.accountId);
      }
      if (!isNew) return saveSeriesEdit(tx, base);
      const mode = f.rmode?.value || 'no';
      if (mode === 'fixed') {
        const sid = uid();
        await save({ ...base, id: occId(sid, base.date.slice(0, 7)), seriesId: sid, seriesOpen: true, seriesDay: +base.date.slice(8) });
        await extendSeries(); toast('Lançamento fixo criado para os próximos 12 meses.');
      } else if (mode === 'inst') {
        const n = Math.max(2, Math.min(120, +f.n.value || 2)), sid = uid();
        const vals = f.vmode.value === 'each' ? Array(n).fill(amount) : splitInst(amount, n);
        const card = base.cardId && get(base.cardId), inv0 = base.invoice;
        await save(...vals.map((v, i) => { const date = addMonthsDate(base.date, i);
          return { ...base, id: uid(), seriesId: sid, inst: { i: i + 1, n }, amount: v, date, paid: card ? true : i === 0 && base.paid, invoice: card ? addMonths(inv0, i) : undefined }; }));
        toast(`${n} parcelas criadas.`);
      } else { const id = uid(); await save({ ...base, id }); savedToast(base, id); }
      if (again === 'again') { d.keep = true; render(); txModal({ kind, accountId: base.accountId, cardId: base.cardId, date: base.date }); }
    },
    onOpen: (dd, f) => bind(f),
  });
  function bind(f) {
    panelOpen = p => { if (st.panel !== p) panel(p); };
    const panel = p => { st.panel = st.panel === p ? '' : p; $$('[data-p]', f).forEach(x => x.classList.toggle('hidden', x.dataset.p !== st.panel)); $$('[data-panel]', f).forEach(b => b.classList.toggle('on', b.dataset.panel === st.panel)); };
    $$('[data-panel]', f).forEach(b => { b.onclick = () => panel(b.dataset.panel); });
    $$('[data-day]', f).forEach(b => { b.onclick = () => { f.date.value = addDays(today(), +b.dataset.day); f.date.dispatchEvent(new Event('change')); }; });
    const invSync = () => {
      if (!f.origin) return;
      const [ot, oid] = f.origin.value.split(':'), card = ot === 'c' && get(oid);
      $('.inv-f', f).classList.toggle('hidden', !card); $('.paid-f', f).classList.toggle('hidden', !!card);
      if (card) {
        const auto = tx.cardId === oid && tx.invoice && f.date.value === tx.date ? tx.invoice : invoiceMonthFor(card, f.date.value || today());
        f.invoice.innerHTML = [-1, 0, 1, 2].map(i => addMonths(invoiceMonthFor(card, f.date.value || today()), i)).map(m => `<option value="${m}" ${m === auto ? 'selected' : ''}>${esc(monthLabel(m))} · vence ${fmtDay(withDay(m, card.dueDay))}</option>`).join('');
      }
    };
    f.origin?.addEventListener('change', invSync); f.date.addEventListener('change', invSync); invSync();
    // futuro = conta a pagar; passado/hoje = pago (só sugere enquanto o usuário não mexer na chave)
    f.paid.addEventListener('change', () => { f.paid.dataset.touched = 1; futHint(); });
    const futHint = () => { const h = $('[data-fut]', f); if (h) h.classList.toggle('hidden', !(f.paid.checked && f.date.value > today() && !(f.origin && f.origin.value.startsWith('c:')))); };
    f.date.addEventListener('change', futHint);
    if (isNew) f.date.addEventListener('change', () => { if (!f.paid.dataset.touched) f.paid.checked = f.date.value <= today(); });
    // categoria sugerida pelo histórico
    f.desc.addEventListener('change', () => {
      if (!f.cat || f.cat.value) return;
      const prev = txs().filter(x => x.kind === kind && x.desc === f.desc.value.trim()).sort((a, b) => b.date.localeCompare(a.date))[0];
      const g = prev?.categoryId || guessCategory(f.desc.value, kind);
      if (g && get(g)) { f.cat.value = g; f.cat.classList.add('guess'); }
      if (prev && !f.amount.value) f.amount.value = moneyInput(prev.amount);
    });
    // alguém deve
    if (f.person) {
      f.person.onchange = async () => {
        if (f.person.value !== '+') return;
        const n = await appDialog({ title: 'Nova pessoa', msg: 'Nome de quem te deve:', input: { label: 'Nome' }, ok: 'Adicionar' });
        if (!n || !n.trim()) { f.person.value = ''; return; }
        const p = { id: uid(), t: 'person', name: n.trim() }; await save(p);
        f.person.insertAdjacentHTML('afterbegin', ''); const o = new Option(p.name, p.id, true, true); f.person.add(o, f.person.options[f.person.options.length - 1]);
      };
      $$('[data-sharefrac]', f).forEach(b => { b.onclick = () => { const a = parseMoney(f.amount.value); f.share.value = a > 0 && b.dataset.sharefrac !== '1' ? moneyInput(Math.round(a * +b.dataset.sharefrac)) : ''; }; });
    }
    // repetir
    const rep = () => { const m = f.rmode?.value; if (!m) return; $('.rep-inst', f).classList.toggle('hidden', m !== 'inst'); $('.rep-fixed', f).classList.toggle('hidden', m !== 'fixed');
      const a = parseMoney(f.amount.value), n = +f.n.value || 2;
      $('[data-instprev]', f).textContent = a > 0 && m === 'inst' ? (f.vmode.value === 'each' ? `${n}x de ${fmtRaw(a)} = ${fmtRaw(a * n)}` : `${n}x de ${fmtRaw(splitInst(a, n)[1] ?? a)} (total ${fmtRaw(a)})`) : ''; };
    $$('[name=rmode]', f).forEach(r => { r.onchange = rep; }); ['amount', 'n', 'vmode'].forEach(k => f[k]?.addEventListener('input', rep));
    // tags
    const tagBox = $('[data-tags]', f);
    if (tagBox) {
      tagBox.onclick = e => { const b = e.target.closest('[data-tag]'); if (!b) return; const id = b.dataset.tag; st.tags.has(id) ? st.tags.delete(id) : st.tags.add(id); tagBox.innerHTML = tagChips(st.tags); $('[data-panel=tags] span', f).textContent = `Tags${st.tags.size ? ` (${st.tags.size})` : ''}`; };
      const add = async () => { const n = f.newtag.value.trim().replace(/^#/, ''); if (!n) return;
        let t = tags().find(x => norm(x.name) === norm(n)); if (!t) { t = { id: uid(), t: 'tag', name: n }; await save(t); }
        st.tags.add(t.id); f.newtag.value = ''; tagBox.innerHTML = tagChips(st.tags); $('[data-panel=tags] span', f).textContent = `Tags (${st.tags.size})`; };
      $('[data-addtag]', f).onclick = add; f.newtag.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); add(); } };
    }
    // abas de tipo (só em lançamento novo): troca mantendo valor, descrição e data
    $$('[data-kind]', $('#modal')).forEach(b => { b.onclick = () => {
      const keep = { amount: parseMoney(f.amount.value), desc: f.desc.value, date: f.date.value, note: f.note.value };
      kind = b.dataset.kind; Object.assign(tx, keep, { kind, desc: kind === 'transfer' ? '' : keep.desc, paid: undefined });
      $$('[data-kind]', $('#modal')).forEach(x => x.setAttribute('aria-selected', x.dataset.kind === kind));
      $('#modal').className = 'txm k-' + kind; $('.db', f).innerHTML = body(); bind(f); f.amount.focus();
    }; });
    if (isNew) setTimeout(() => f.amount.focus(), 50);
  }
  onDelete(d, async () => {
    const next = tx.seriesId ? seriesItems(tx.seriesId).filter(x => x.date > tx.date && (x.cardId || !x.paid)) : [];
    if (next.length) {
      const k = await choose({ title: 'Excluir lançamento repetido', msg: `"${tx.desc}" se repete. O que excluir?`, opts: [
        { k: 'one', label: 'Só este' }, { k: 'next', label: `Este e os próximos (${next.length})`, cls: 'danger-solid' }] });
      if (!k) return false;
      if (k === 'one') { await remove(tx.id); return; }
      await remove(tx.id, ...next.map(x => x.id));
      const keep = seriesItems(tx.seriesId); if (keep.length && tx.seriesOpen) await save(...keep.map(x => ({ ...x, seriesOpen: false })));
      toast('Repetição encerrada.'); return;
    }
    const snap = { ...tx };
    await remove(tx.id);
    toast('Lançamento excluído', async () => { await save({ ...snap }); });
  });
}
const tagChips = sel => tags().map(t => `<button type="button" class="chip" data-tag="${esc(t.id)}" aria-pressed="${sel.has(t.id)}">#${esc(t.name)}</button>`).join('') || '<span class="small muted">Nenhuma tag ainda. Crie a primeira abaixo.</span>';
/** Salva a edição; numa série pergunta se vale só para este ou também para os próximos. */
async function saveSeriesEdit(old, upd) {
  const next = old.seriesId ? seriesItems(old.seriesId).filter(x => x.date > old.date && (x.cardId || !x.paid)) : [];
  const changed = ['desc', 'amount', 'categoryId', 'accountId', 'cardId', 'note'].some(k => (old[k] || null) !== (upd[k] || null)) || old.date.slice(8) !== upd.date.slice(8) || String(old.tags || []) !== String(upd.tags || []);
  if (!next.length || !changed) return save(upd);
  const k = await choose({ title: 'Alterar lançamento repetido', msg: 'Aplicar a mudança a quais lançamentos?', opts: [
    { k: 'one', label: 'Só este' }, { k: 'next', label: `Este e os próximos (${next.length})`, cls: 'primary' }] });
  if (!k) return false;
  if (k === 'one') return save(upd);
  const day = +upd.date.slice(8), card = upd.cardId && get(upd.cardId);
  await save({ ...upd, seriesDay: old.seriesOpen ? day : upd.seriesDay }, ...next.map(x => {
    const date = withDay(x.date.slice(0, 7), day);
    return { ...x, amount: old.inst && upd.amount === old.amount ? x.amount : upd.amount, desc: upd.desc, categoryId: upd.categoryId, accountId: upd.accountId, cardId: upd.cardId, tags: upd.tags, note: upd.note,
      date, invoice: card ? invoiceMonthFor(card, date) : undefined, paid: card ? true : x.paid, seriesDay: old.seriesOpen ? day : x.seriesDay };
  }));
  toast(`Atualizado este e mais ${next.length}.`);
}

// ============================================================ pagamento de fatura
function invPayModal(card, ym, pay = null) {
  const inv = invoice(card, ym), accs = accounts();
  const d = openModal({
    title: pay ? 'Pagamento de fatura' : 'Pagar fatura', sub: `${card.name} · ${monthLabel(ym)}`, extra: pay ? delBtn() : '', saveLabel: pay ? 'Salvar' : 'Confirmar pagamento',
    body: `${pay ? '' : `<div class="kv"><span class="muted">Valor da fatura</span><b class="num">${fmtRaw(inv.total)}</b></div>${inv.paid ? `<div class="kv"><span class="muted">Já pago</span><b class="num">${fmtRaw(inv.paid)}</b></div>` : ''}`}
      ${field('Valor pago', amountInput(pay ? pay.amount : inv.rest))}
      <div class="grid2">${field('Data do pagamento', `<input type="date" name="date" required value="${esc(pay?.date || today())}">`)}
      ${field('Pago com a conta', `<select name="acc">${options(accs, pay ? pay.accountId : card.payAccountId || accs[0]?.id, undefined, pay && !pay.accountId ? '— não informada —' : null)}</select>`)}</div>
      <p class="small muted">O valor sai da conta escolhida e abate a fatura. Pagou só uma parte? Informe o valor pago — o restante continua em aberto.</p>`,
    async onSave(f) {
      const amount = parseMoney(f.amount.value);
      if (amount == null || amount <= 0) return fieldErr(f.amount, 'Informe o valor pago.');
      await save({ ...(pay || { id: uid(), createdAt: Date.now() }), t: 'tx', kind: 'invpay', desc: 'Pagamento fatura ' + card.name, amount, date: f.date.value, accountId: f.acc.value || null, cardId: card.id, invoice: ym, paid: true });
      toast(pay ? 'Pagamento atualizado.' : amount >= inv.rest ? 'Fatura paga.' : 'Pagamento parcial registrado.');
    },
  });
  onDelete(d, async () => { if (!(await confirmDel('este pagamento', 'A fatura volta a ficar em aberto.'))) return false; await remove(pay.id); });
}

// ============================================================ contas e cartões
function accountModal(a = {}) {
  const isNew = !a.id, color = a.color || COLORS[0], cur = isNew ? 0 : balance(a, today());
  const d = openModal({
    title: isNew ? 'Nova conta manual' : 'Editar conta', sub: isNew ? 'Conta corrente, poupança, carteira em dinheiro…' : '', extra: isNew ? '' : delBtn(),
    body: `${field('Nome da conta', `<input type="text" name="name" required value="${esc(a.name || '')}" placeholder="Ex.: Nubank, Itaú, Carteira">`)}
      ${field(isNew ? 'Saldo atual da conta' : 'Saldo atual (ajuste se estiver diferente do banco)', amountInput(cur, 'bal', false))}
      <div class="f"><span class="flabel">Ícone</span>${iconPicker(a.icon || 'bank', color)}</div><div class="f"><span class="flabel">Cor</span>${colorPicker(color)}</div>
      ${toggle('excl', 'Não somar no saldo geral', a.excludeTotal, 'Útil para reservas e investimentos')}
      ${isNew ? '' : toggle('arch', 'Arquivar conta', a.archived, 'Some das listas, mas o histórico continua')}`,
    async onSave(f) {
      const bal = parseMoney(f.bal.value) ?? 0;
      const r = { ...a, id: a.id || uid(), t: 'account', name: f.name.value.trim(), icon: f.icon.value, color: f.color.value, excludeTotal: f.excl.checked, archived: f.arch?.checked || false };
      r.initial = isNew ? bal : (a.initial || 0) + (bal - cur);
      await save(r);
    },
    onOpen: (dd, f) => bindPickers(f),
  });
  onDelete(d, async () => {
    if (txs().some(x => x.accountId === a.id || x.toAccountId === a.id)) { toast(`${a.name} tem lançamentos. Arquive a conta em vez de excluir.`); return false; }
    if (!(await confirmDel(a.name))) return false; await remove(a.id);
  });
}
function cardModal(c = {}) {
  const isNew = !c.id, color = c.color || '#6b5bd6';
  const d = openModal({
    title: isNew ? 'Novo cartão de crédito' : 'Editar cartão', sub: isNew ? 'Preencha os dados do cartão' : '', extra: isNew ? '' : delBtn(),
    body: `${field('Nome do cartão', `<input type="text" name="name" required value="${esc(c.name || '')}" placeholder="Insira um nome para identificar este cartão">`)}
      ${field('Limite', amountInput(c.limit || 0, 'limit', false))}
      <div class="grid2">${field('Fecha dia', `<input type="number" name="close" min="1" max="31" required value="${esc(c.closeDay || 1)}" inputmode="numeric">`)}${field('Vence dia', `<input type="number" name="due" min="1" max="31" required value="${esc(c.dueDay || 10)}" inputmode="numeric">`)}</div>
      ${field('Conta de pagamento padrão', `<select name="acc">${options(accounts(), c.payAccountId || accounts()[0]?.id)}</select>`)}
      <div class="f"><span class="flabel">Cor</span>${colorPicker(color)}</div>
      ${isNew ? '' : toggle('arch', 'Arquivar cartão', c.archived)}
      <p class="small muted">Compras feitas a partir do dia de fechamento entram na fatura seguinte.</p>`,
    saveLabel: isNew ? 'Criar cartão' : 'Salvar',
    async onSave(f) {
      const cd = +f.close.value, dd = +f.due.value;
      if (!(cd >= 1 && cd <= 31)) return fieldErr(f.close, 'Dia entre 1 e 31.');
      if (!(dd >= 1 && dd <= 31)) return fieldErr(f.due, 'Dia entre 1 e 31.');
      const r = { ...c, id: c.id || uid(), t: 'card', name: f.name.value.trim(), limit: parseMoney(f.limit.value) || 0, closeDay: cd, dueDay: dd, payAccountId: f.acc.value || null, color: f.color.value, archived: f.arch?.checked || false };
      const changedDays = !isNew && (c.closeDay !== cd || c.dueDay !== dd);
      await save(r);
      if (changedDays) {
        // recalcula a fatura das compras ainda não pagas
        const open = txs().filter(x => x.cardId === r.id && (x.kind === 'out' || x.kind === 'in') && invoice(r, x.invoice).rest > 0);
        const upd = open.map(x => ({ ...x, invoice: invoiceMonthFor(r, x.date) })).filter((x, i) => x.invoice !== open[i].invoice);
        if (upd.length) await save(...upd);
      }
      if (isNew) location.hash = '#cartao/' + r.id;
    },
  });
  onDelete(d, async () => {
    if (txs().some(x => x.cardId === c.id)) { toast(`${c.name} tem lançamentos. Arquive o cartão em vez de excluir.`); return false; }
    if (!(await confirmDel(c.name))) return false; await remove(c.id); location.hash = '#cartoes';
  });
}

// ============================================================ categorias, tags, limites
function catModal(c = {}) {
  const isNew = !c.id, kind = c.kind || ui.ctab, parent = c.parentId ? get(c.parentId) : null;
  const color = c.color || parent?.color || COLORS[0];
  const d = openModal({
    title: isNew ? (parent ? 'Nova subcategoria' : `Nova categoria de ${kind === 'out' ? 'despesa' : 'receita'}`) : 'Editar categoria', sub: parent ? 'Dentro de ' + parent.name : '', extra: isNew ? '' : delBtn(),
    body: `${field('Nome', `<input type="text" name="name" required value="${esc(c.name || '')}">`)}
      ${field('Categoria principal', `<select name="parent"><option value="">— nenhuma (categoria principal) —</option>${options(topCats(kind).filter(x => x.id !== c.id), c.parentId)}</select>`, subCats(c.id).length ? 'hidden' : '')}
      <div class="f"><span class="flabel">Ícone</span>${iconPicker(c.icon || parent?.icon || 'dots', color)}</div><div class="f"><span class="flabel">Cor</span>${colorPicker(color)}</div>`,
    async onSave(f) { await save({ ...c, id: c.id || uid(), t: 'category', kind, name: f.name.value.trim(), parentId: f.parent.value || null, icon: f.icon.value, color: f.color.value }); },
    onOpen: (dd, f) => bindPickers(f),
  });
  onDelete(d, async () => {
    const n = txs().filter(x => x.categoryId === c.id).length + subCats(c.id).length;
    if (n) { toast(`Categoria em uso (${n}). Use “Arquivar” para escondê-la sem perder o histórico.`); return false; }
    if (!(await confirmDel('a categoria ' + c.name))) return false; await remove(c.id, ...list('budget').filter(b => b.categoryId === c.id).map(b => b.id));
  });
}
function tagModal(t = {}) {
  const d = openModal({
    title: t.id ? 'Editar tag' : 'Nova tag', extra: t.id ? delBtn() : '',
    body: field('Nome', `<input type="text" name="name" required value="${esc(t.name || '')}" placeholder="Ex.: viagem, reforma, presente">`),
    async onSave(f) {
      const name = f.name.value.trim().replace(/^#/, '');
      if (tags().some(x => x.id !== t.id && norm(x.name) === norm(name))) return fieldErr(f.name, 'Já existe uma tag com este nome.');
      await save({ ...t, id: t.id || uid(), t: 'tag', name });
    },
  });
  onDelete(d, async () => {
    const used = txs().filter(x => (x.tags || []).includes(t.id));
    if (!(await confirmDel('a tag #' + t.name, used.length ? `Ela sai de ${used.length} lançamento(s).` : ''))) return false;
    if (used.length) await save(...used.map(x => ({ ...x, tags: x.tags.filter(i => i !== t.id) })));
    await remove(t.id);
  });
}
function budgetModal(catId) {
  const c = get(catId), b = list('budget').find(x => x.categoryId === catId);
  const avg = Math.round(sum([1, 2, 3].map(i => spendByCat(addMonths(today().slice(0, 7), -i)).find(r => r.id === catId)?.value || 0), v => v) / 3);
  const d = openModal({
    title: 'Limite mensal', sub: c.name, extra: b ? delBtn('Remover limite') : '',
    body: `${field('Quanto quer gastar por mês', amountInput(b?.amount, 'amount'))}${avg ? `<p class="small muted">Média dos últimos 3 meses: <button type="button" class="link" data-avg>${fmtRaw(avg)}</button></p>` : ''}`,
    async onSave(f) {
      const amount = parseMoney(f.amount.value); if (!(amount > 0)) return fieldErr(f.amount, 'Informe um valor maior que zero.');
      await save({ ...(b || {}), id: b?.id || 'bud-' + catId, t: 'budget', categoryId: catId, amount });
    },
    onOpen: (dd, f) => { const a = $('[data-avg]', f); if (a) a.onclick = () => { f.amount.value = moneyInput(avg); }; f.amount.focus(); },
  });
  onDelete(d, async () => { const snap = { ...b }; await remove(b.id); toast(`Limite de ${c.name} removido`, async () => { await save(snap); }); });
}

// ============================================================ agenda
function eventModal(e = {}) {
  const d = openModal({
    title: e.id ? 'Editar compromisso' : 'Novo compromisso', extra: e.id ? delBtn() : '',
    body: `${field('O quê', `<input type="text" name="title" required value="${esc(e.title || '')}" placeholder="Ex.: Dentista, renovar seguro">`)}
      <div class="grid2">${field('Data', `<input type="date" name="date" required value="${esc(e.date || ui.agDay || today())}">`)}${field('Hora (opcional)', `<input type="time" name="time" value="${esc(e.time || '')}">`)}</div>
      ${field('Observação', `<textarea name="note" rows="2">${esc(e.note || '')}</textarea>`)}
      ${e.id ? toggle('done', 'Concluído', e.done) : ''}`,
    async onSave(f) { await save({ ...e, id: e.id || uid(), t: 'event', title: f.title.value.trim(), date: f.date.value, time: f.time.value, note: f.note.value.trim(), done: f.done?.checked || false }); ui.agDay = f.date.value; },
  });
  onDelete(d, async () => { if (!(await confirmDel('o compromisso'))) return false; await remove(e.id); });
}

// ============================================================ importar fatura ou extrato
function importModal({ card: cardId, ym } = {}) {
  let rows = null;
  const c0 = cardId ? 'c:' + cardId : cards()[0] ? 'c:' + cards()[0].id : 'a:' + (accounts()[0]?.id || '');
  const d = openModal({
    title: 'Importar fatura ou extrato', wide: true, saveLabel: 'Importar lançamentos',
    body: `<div class="grid2">${field('Para', `<select name="origin">${originOptions(c0)}</select>`)}<div class="f inv-f"><span class="flabel">Fatura</span><select name="invoice"></select></div></div>
      ${fileField('Arquivo (PDF, foto, CSV ou OFX)', '.pdf,.csv,.txt,.ofx,application/pdf,image/*')}
      <p class="small muted">Dica: o OFX ou CSV do app do banco é o mais preciso. PDF e foto também funcionam — confira os valores antes de importar.</p>
      <div class="progress" data-prog role="status"></div><div data-preview></div>`,
    isDirty: () => !!rows?.length,
    async onSave(f) {
      if (!rows) { toast('Escolha o arquivo primeiro.'); return false; }
      const [ot, oid] = f.origin.value.split(':'), card = ot === 'c' ? get(oid) : null;
      const out = [];
      for (const tr of $$('[data-row]', f)) {
        const r = rows[+tr.dataset.row], q = k => $(`[data-k=${k}]`, tr);
        if (!q('inc').checked) continue;
        const amount = parseMoney(q('amount').value), desc = q('desc').value.trim();
        if (!desc) return fieldErr(q('desc'), 'Descrição vazia');
        if (amount == null || amount === 0) return fieldErr(q('amount'), 'Valor inválido');
        const kind = card ? (amount > 0 ? 'out' : 'in') : (amount < 0 ? 'out' : 'in');
        out.push({ id: uid(), t: 'tx', kind, amount: Math.abs(amount), desc, date: q('date').value || r.date, categoryId: q('cat').value || null, tags: [], note: '', paid: true, createdAt: Date.now(),
          accountId: card ? null : oid, cardId: card ? oid : null, invoice: card ? f.invoice.value : undefined });
      }
      if (!out.length) { toast('Nenhum lançamento marcado.'); return false; }
      await save(...out);
      toast(`${out.length} lançamentos importados.`);
      location.hash = card ? `#cartao/${oid}/${f.invoice.value}` : '#lancamentos';
    },
    onOpen: (dd, f) => {
      bindDrop(f);
      const sync = () => {
        const [ot, oid] = f.origin.value.split(':'), card = ot === 'c' && get(oid);
        $('.inv-f', f).classList.toggle('hidden', !card);
        if (card) { const base = ym && cardId === oid ? ym : currentInvoiceMonth(card); f.invoice.innerHTML = [-2, -1, 0, 1].map(i => addMonths(base, i)).map(m => `<option value="${m}" ${m === base ? 'selected' : ''}>${esc(monthLabel(m))}</option>`).join(''); }
        if (rows) show();
      };
      const show = () => {
        const [ot, oid] = f.origin.value.split(':'), card = ot === 'c';
        const have = new Set(txs().filter(x => card ? x.cardId === oid : x.accountId === oid).map(x => `${x.date}|${x.amount}|${norm(x.desc).replace(/[^a-z0-9]/g, '')}`));
        rows.forEach(r => { r.dup = have.has(`${r.date}|${Math.abs(r.amount)}|${norm(r.desc).replace(/[^a-z0-9]/g, '')}`); });
        const nd = rows.filter(r => r.dup).length;
        $('[data-prog]', f).textContent = rows.length ? `${rows.length} lançamentos encontrados${nd ? `, ${nd} já existem` : ''}. Confira, ajuste a categoria e desmarque o que não quiser.` : 'Nenhum lançamento reconhecido. Tente o CSV ou OFX do banco.';
        $('[data-preview]', f).innerHTML = rows.length ? `<table class="edit rows"><thead><tr><th><span class="vh">Importar</span></th><th>Data</th><th>Descrição</th><th>Categoria</th><th>Valor</th></tr></thead><tbody>
          ${rows.map((r, i) => { const k = card ? (r.amount > 0 ? 'out' : 'in') : (r.amount < 0 ? 'out' : 'in');
            return `<tr data-row="${i}" class="${r.dup ? 'dup' : ''}"><td class="lc"><input type="checkbox" data-k="inc" ${r.include && !r.dup ? 'checked' : ''} aria-label="Importar ${esc(r.desc)}">${r.dup ? '<span class="badge">já existe</span>' : ''}</td>
            <td class="lc"><input type="date" data-k="date" value="${esc(r.date)}" aria-label="Data"></td><td class="lc wide"><input type="text" data-k="desc" value="${esc(r.desc)}" aria-label="Descrição"></td>
            <td class="lc"><select data-k="cat" aria-label="Categoria">${catOptions(k, guessCategory(r.desc, k))}</select></td>
            <td class="lc"><input type="text" inputmode="decimal" data-k="amount" value="${esc(moneyInput(r.amount))}" aria-label="Valor"></td></tr>`; }).join('')}</tbody></table>
          <p class="small muted">${card ? 'Valores positivos são compras; negativos, estornos/créditos.' : 'Valores negativos são saídas; positivos, entradas.'}</p>` : '';
      };
      f.origin.onchange = sync; sync();
      f.file.onchange = async () => {
        const file = f.file.files[0]; if (!file) return;
        const prog = $('[data-prog]', f), [ot] = f.origin.value.split(':');
        prog.textContent = 'Lendo arquivo…'; $('[data-preview]', f).innerHTML = '';
        try { rows = await readStatement(file, ot === 'c' ? f.invoice.value : today().slice(0, 7), ot === 'c', m => { prog.textContent = m; }); show(); }
        catch (err) { prog.textContent = errMsg(err); rows = null; }
      };
    },
  });
}

// ============================================================ painel, seleção, senha
function dashModal() {
  let order = prefs().dash.filter(([k]) => DASH[k]);
  for (const k of Object.keys(DASH)) if (!order.some(([x]) => x === k)) order.push([k, 1]);
  const draw = () => `<p class="small muted">Escolha o que aparece na visão geral e a ordem.</p><ul class="list dashl">${order.map(([k, on], i) => `<li>
      <div class="ord"><button type="button" class="btn icon sm ghost" data-mv="${i}" data-d="-1" ${i ? '' : 'disabled'} aria-label="Subir ${DASH[k]}">${ic('up')}</button><button type="button" class="btn icon sm ghost" data-mv="${i}" data-d="1" ${i < order.length - 1 ? '' : 'disabled'} aria-label="Descer ${DASH[k]}">${ic('down')}</button></div>
      ${toggle('d_' + k, DASH[k], on)}</li>`).join('')}</ul>`;
  openModal({
    title: 'Personalizar visão geral', body: draw(), saveLabel: 'Salvar',
    async onSave(f) { setPref('dash', order.map(([k]) => [k, f['d_' + k].checked ? 1 : 0])); },
    onOpen: (dd, f) => {
      $('.db', f).onclick = e => { const b = e.target.closest('[data-mv]'); if (!b) return;
        order.forEach(o => { o[1] = f['d_' + o[0]].checked ? 1 : 0; });
        const i = +b.dataset.mv, j = i + +b.dataset.d; [order[i], order[j]] = [order[j], order[i]]; $('.db', f).innerHTML = draw(); $(`[data-mv="${j}"][data-d="${b.dataset.d}"]`, f)?.focus(); };
    },
  });
}
function bulkCatModal(ids) {
  const items = ids.map(get).filter(x => x && (x.kind === 'out' || x.kind === 'in'));
  const kind = items.every(x => x.kind === 'in') ? 'in' : 'out';
  openModal({
    title: 'Mudar categoria', sub: `${items.length} lançamento(s)`,
    body: field('Nova categoria', `<select name="cat">${catOptions(kind, '')}</select>`) + (items.some(x => x.kind !== kind) ? '<p class="small muted">Receitas e despesas misturadas: só as despesas serão alteradas.</p>' : ''),
    async onSave(f) { const upd = items.filter(x => x.kind === kind).map(x => ({ ...x, categoryId: f.cat.value || null })); await save(...upd); ui.sel = null; toast(`${upd.length} lançamento(s) atualizados.`); },
  });
}
function changePwModal() {
  openModal({
    title: 'Trocar senha', saveLabel: 'Trocar',
    body: field('Senha atual', '<input type="password" name="old" required autocomplete="current-password">')
      + field('Nova senha (mín. 6 caracteres)', '<input type="password" name="n1" required minlength="6" autocomplete="new-password">')
      + field('Repita a nova senha', '<input type="password" name="n2" required minlength="6" autocomplete="new-password">')
      + '<p class="small muted">Use a mesma senha nos dois aparelhos: assim a importação não pede a senha do outro lado.</p>',
    async onSave(f) {
      if (f.n1.value.length < 6) return fieldErr(f.n1, 'Use pelo menos 6 caracteres.');
      if (f.n1.value !== f.n2.value) return fieldErr(f.n2, 'As senhas não conferem.');
      if (!(await unlockWith(f.old.value, await DB.raw('meta', 'auth')))) return fieldErr(f.old, 'Senha atual incorreta.');
      toast('Recriptografando dados…');
      const { key, auth } = await makeAuth(f.n1.value);
      await rekey(key, auth); toast('Senha alterada.');
    },
  });
}

/** Depois de salvar, diz onde o lançamento foi parar e oferece abrir. */
function savedToast(x, id) {
  const ym = x.cardId ? x.invoice : x.date.slice(0, 7);
  const where = x.cardId ? `na fatura ${monthShort(x.invoice)} do ${get(x.cardId)?.name || 'cartão'}` : `em Lançamentos · ${monthShort(ym)}${x.paid ? '' : x.kind === 'in' ? ' (a receber)' : ' (a pagar)'}`;
  toast(`${KIND_LABEL[x.kind]} salva ${where}.`, { label: 'Ver', fn: () => {
    if (x.cardId) { location.hash = `#cartao/${x.cardId}/${x.invoice}`; return; }
    ui.month = ym; ui.flash = id; if (location.hash === '#lancamentos') render(); else location.hash = '#lancamentos';
  } });
}

// ---------------------------------------------------------- pessoas
function personModal(p = {}) {
  const isNew = !p.id;
  const d = openModal({
    title: isNew ? 'Nova pessoa' : 'Editar pessoa',
    body: `${field('Nome', `<input type="text" name="name" required value="${esc(p.name || '')}" placeholder="Ex.: Ana, João" autocomplete="off">`)}
      ${field('WhatsApp (opcional)', `<input type="tel" name="phone" value="${esc(p.phone || '')}" placeholder="(11) 98888-7777" inputmode="tel">`)}
      ${field('Sua chave Pix para cobranças (opcional)', `<input type="text" name="pix" value="${esc(prefs().pix || '')}" placeholder="CPF, e-mail, telefone…">`)}`,
    foot: `${isNew ? '' : delBtn()}<span class="spacer"></span><button type="button" class="btn" data-close>Cancelar</button><button type="submit" class="btn primary" value="ok">${ic('check')}Salvar</button>`,
    async onSave(f) {
      const name = f.name.value.trim(); if (!name) return fieldErr(f.name, 'Informe o nome.');
      setPref('pix', f.pix.value.trim());
      const rec = { ...p, id: p.id || uid(), t: 'person', name, phone: f.phone.value.replace(/\D/g, '') }; delete rec.updatedAt;
      await save(rec); toast(isNew ? `${name} adicionada.` : 'Pessoa atualizada.');
      if (isNew && location.hash === '#pessoas') location.hash = '#pessoa/' + rec.id;
    },
  });
  onDelete(d, async () => {
    const n = txs().filter(x => x.personId === p.id).length;
    if (!(await appDialog({ title: 'Excluir pessoa', msg: n ? `${p.name} tem ${n} movimento(s). Os empréstimos e pagamentos dela serão excluídos; nas despesas, a parte dela volta a ser sua.` : `Excluir ${p.name}?`, ok: 'Excluir', danger: true }))) return false;
    const mv = txs().filter(x => x.personId === p.id);
    await save(...mv.filter(x => x.kind === 'out').map(x => ({ ...x, personId: null, share: 0 })));
    await remove(p.id, ...mv.filter(x => x.kind !== 'out').map(x => x.id));
    location.hash = '#pessoas';
  });
}
/** lend = você emprestou / pessoa passou a te dever; repay = você recebeu / pegou emprestado dela. */
function personMoveModal(p, kind, tx = {}) {
  if (!p) return toast('Pessoa não encontrada.');
  const isNew = !tx.id, accs = accounts(), isLend = kind === 'lend';
  const d = openModal({
    title: isNew ? (isLend ? `Emprestei para ${p.name}` : `Recebi de ${p.name}`) : 'Editar movimento',
    body: `<div class="seg" role="radiogroup" aria-label="Tipo"><label><input type="radio" name="kind" value="lend" ${isLend ? 'checked' : ''}><span>${ic('up')}Saiu de mim</span></label><label><input type="radio" name="kind" value="repay" ${isLend ? '' : 'checked'}><span>${ic('down')}Veio para mim</span></label></div>
      <p class="small muted" data-hint></p>
      <div class="amount-big">${field('Valor', amountInput(tx.amount))}</div>
      ${field('Descrição', `<input type="text" name="desc" value="${esc(tx.desc || '')}" placeholder="${isLend ? 'Ex.: Empréstimo, Pix para…' : 'Ex.: Pagou a parte do mercado'}" autocomplete="off">`)}
      <div class="grid2">${field('Data', `<input type="date" name="date" required value="${esc(tx.date || today())}">`)}
        ${field('Conta', `<select name="acc"><option value="">Não mexer em conta</option>${options(accs, isNew ? (prefs().lastAcc || accs[0]?.id) : tx.accountId)}</select>`)}</div>
      <p class="small muted">Escolha “Não mexer em conta” para registrar uma dívida antiga sem alterar seus saldos.</p>`,
    foot: `${isNew ? '' : delBtn()}<span class="spacer"></span><button type="button" class="btn" data-close>Cancelar</button><button type="submit" class="btn primary" value="ok">${ic('check')}Salvar</button>`,
    async onSave(f) {
      const amount = parseMoney(f.amount.value);
      if (amount == null || amount <= 0) return fieldErr(f.amount, 'Informe um valor maior que zero.');
      const k = f.kind.value;
      const rec = { ...tx, id: tx.id || uid(), t: 'tx', kind: k, amount, date: f.date.value, desc: f.desc.value.trim() || (k === 'lend' ? 'Empréstimo para ' + p.name : 'Recebido de ' + p.name),
        personId: p.id, accountId: f.acc.value || null, paid: true, categoryId: null, createdAt: tx.createdAt || Date.now() };
      delete rec.updatedAt; await save(rec);
      const b = personBalance(p.id);
      toast(b > 0 ? `${p.name} agora te deve ${fmt(b)}.` : b < 0 ? `Você agora deve ${fmt(-b)} a ${p.name}.` : `Tudo quitado com ${p.name}. ✓`);
    },
    onOpen: (dd, f) => {
      const hint = () => { $('[data-hint]', f).textContent = f.kind.value === 'lend' ? `Aumenta quanto ${p.name} te deve (ou diminui o que você deve a ela).` : `Diminui quanto ${p.name} te deve (ou, se já está quitado, vira dívida sua com ela).`; };
      $$('[name=kind]', f).forEach(r => { r.onchange = hint; }); hint();
      if (isNew && !isLend) { const b = personBalance(p.id); if (b > 0) f.amount.value = moneyInput(b); }
      setTimeout(() => f.amount.focus(), 50);
    },
  });
  onDelete(d, async () => { const snap = { ...tx }; await remove(tx.id); toast('Movimento excluído', async () => { await save(snap); }); });
}
/** Texto de cobrança pelo WhatsApp com o extrato da pessoa. */
function chargePerson(p) {
  const b = personBalance(p.id); if (b <= 0) return toast(`${p.name} não te deve nada.`);
  const lines = personMoves(p.id).slice(-12).map(m => `• ${fmtDay(m.x.date)} ${m.x.kind === 'out' ? m.x.desc : m.x.desc} ${m.v > 0 ? '' : '(pago) '}${fmt(Math.abs(m.v))}`);
  const pix = prefs().pix;
  const text = `Oi ${p.name}! Segue o resumo do que ficou em aberto:\n${lines.join('\n')}\n\n*Total: ${fmt(b)}*${pix ? `\nPix: ${pix}` : ''}`;
  const url = (p.phone ? `https://wa.me/55${p.phone.replace(/^55/, '')}` : 'https://wa.me/') + '?text=' + encodeURIComponent(text);
  sheet('Cobrar ' + p.name, `<pre class="charge">${esc(text)}</pre><div class="row gap"><a class="btn primary" href="${esc(url)}" target="_blank" rel="noopener">${ic('send')}Enviar pelo WhatsApp</a><button class="btn" data-copy>${ic('note')}Copiar texto</button></div>`);
  const c = $('#sheet [data-copy]'); if (c) c.onclick = async e => { e.stopPropagation(); try { await navigator.clipboard.writeText(text); toast('Texto copiado.'); } catch { toast('Não consegui copiar.'); } };
}
