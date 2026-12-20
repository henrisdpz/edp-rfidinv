import { useEffect, useRef, useState } from 'react';
import { Boxes, PackageCheck, PackagePlus, ChevronDown, MapPin, Search, ArrowUpRight, Check, RefreshCw, Settings2, X } from 'lucide-react';
import { statuses } from '../equipment.js';
import { searchKey } from '../components/search-select.jsx';

const kinds = {
  RECEIPT: 'Entrada', ISSUE: 'Saída para uso', RETURN: 'Devolução', TRANSFER: 'Transferência',
  STATUS: 'Situação', LOSS: 'Ajuste por extravio', RESTORE: 'Reintegração',
  RECLASSIFY: 'Reclassificação', WRITE_OFF: 'Baixa',
};
const states = { APPROVED: 'Aprovada', REJECTED: 'Recusada', PENDING: 'Pendente', STALE: 'Desatualizada' };
const stamp = seconds => new Date(seconds * 1000).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const json = (data, method = 'POST') => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
export const placeName = row => [row.place, row.organization].filter(Boolean).join(' · ');

export function useFeed(api, path) {
  const latest = useRef(api);
  latest.current = api;
  const [result, setResult] = useState({});
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!path) return;
    let controller;
    let queued = false;
    async function refresh() {
      if (document.hidden) return;
      if (controller) { queued = true; return; }
      const request = new AbortController();
      controller = request;
      try {
        const data = await latest.current(path, { signal: request.signal });
        if (!request.signal.aborted) setResult({ path, data });
      } catch (error) {
        if (!request.signal.aborted) setResult(old => ({ path, data: old.path === path ? old.data : null, error: error.message }));
      } finally {
        controller = null;
        if (queued && !request.signal.aborted) {
          queued = false;
          refresh();
        }
      }
    }
    refresh();
    const timer = setInterval(refresh, 10000);
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('stock-change', refresh);
    return () => {
      controller?.abort();
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('stock-change', refresh);
    };
  }, [path, version]);
  return { ...(result.path === path ? result : {}), refresh: () => setVersion(n => n + 1) };
}

export function Freshness({ feed }) {
  return <button className="stock-refresh with-icon" onClick={feed.refresh} title="Atualização automática a cada 10 segundos">
    <RefreshCw />{feed.error ? 'Tentar novamente' : feed.data
      ? 'Atualizado às ' + new Date(feed.data.as_of * 1000).toLocaleTimeString('pt-BR') : 'Atualizando…'}
  </button>;
}

function Modal({ title, onClose, onSubmit, submitLabel, children }) {
  const ref = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { ref.current.showModal(); }, []);
  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try { await onSubmit(Object.fromEntries(new FormData(event.currentTarget))); }
    catch (failure) { setError(failure.message); setBusy(false); }
  }
  return <dialog ref={ref} className="stock-modal" aria-label={title} onCancel={event => {
    event.preventDefault();
    if (!busy) onClose();
  }}>
    <h2>{title}</h2>
    <form onSubmit={submit}><fieldset disabled={busy}>
      {children}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions"><button type="button" onClick={onClose}>Cancelar</button>
        <button className="primary">{busy ? 'Salvando…' : submitLabel}</button></div>
    </fieldset></form>
  </dialog>;
}

export function StockRequest({ items, api, isAdmin, onClose, onDone }) {
  const [action, setAction] = useState('');
  return <Modal title="Ajuste ou baixa" onClose={onClose}
    submitLabel={isAdmin ? 'Confirmar e executar' : 'Solicitar aprovação'}
    onSubmit={async data => {
      const response = await api('/stock/requests', json({ ...data, asset_ids: items.map(item => item.id) }));
      onDone(response);
    }}>
    <strong>{items.length === 1 ? items[0].asset_tag + ' · ' + items[0].name : items.length + ' equipamentos selecionados'}</strong>
    <label>Operação<select name="action" required value={action} onChange={event => setAction(event.target.value)}>
      <option value="">Selecione a operação</option>
      {items.every(item => !['LOST','DISCARDED'].includes(item.status)) && <option value="LOSS">Ajuste por extravio</option>}
      {items.every(item => item.status === 'LOST') && <option value="RESTORE">Reintegrar ao estoque</option>}
      <option value="WRITE_OFF">Baixa definitiva</option>
    </select></label>
    {action && <small>{action === 'WRITE_OFF' ? 'Os ativos sairão do inventário. Filhos diretos passarão ao nível principal.'
      : 'O vínculo com o veículo será removido. A situação passará para ' + (action === 'LOSS' ? 'Extraviado.' : 'Em estoque.')}</small>}
    <label>Motivo<textarea name="reason" required minLength={3} maxLength={500} rows={3} /></label>
    <p>{isAdmin ? 'Como administrador, sua confirmação aprova e executa a operação imediatamente.'
      : 'O saldo só muda após a aprovação de um administrador.'}</p>
  </Modal>;
}

function BalanceRow({ row, onEdit }) {
  const [open, setOpen] = useState(false);
  return <li>
    <button className="balance-row" aria-expanded={open} onClick={() => setOpen(!open)}>
      <span className="balance-location"><MapPin aria-hidden="true" size={18} />
        <span><strong>{row.place}</strong><small>{[row.category, row.organization].filter(Boolean).join(' · ')}</small></span>
      </span>
      <span><small>Cadastrados</small>{row.registered}</span>
      <span><small>Em estoque</small><b>{row.available}</b>{row.low && <span className="stock-flag">Baixo</span>}</span>
      <span><small>Repor</small>{row.suggested}</span>
      <ChevronDown size={18} aria-hidden="true" />
    </button>
    {open && <div className="balance-info">
      <dl>
        <div><dt>Estoque de segurança</dt><dd>{row.reorder_point == null ? '—' : row.safety_stock}</dd></div>
        <div><dt>Ponto de reposição</dt><dd>{row.reorder_point ?? '—'}</dd></div>
        <div><dt>Prazo de entrega</dt><dd>{row.lead_days} d</dd></div>
        <div><dt>Saídas em 30 dias</dt><dd>{row.issued}</dd></div>
        <div><dt>Idade máxima</dt><dd>{row.age_days == null ? '—' : row.age_days + ' d'}{row.unknown > 0 && <small>{row.unknown} sem data</small>}</dd></div>
        <div><dt>90 dias ou mais</dt><dd>{row.aged}</dd></div>
      </dl>
      {onEdit && <button className="with-icon" onClick={() => onEdit(row)}><Settings2 />Definir parâmetros</button>}
    </div>}
  </li>;
}

function Balances({ rows, api, isAdmin, onChange, initialFilter }) {
  const [filter, setFilter] = useState(initialFilter);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState(null);
  const [previous, setPrevious] = useState(null);
  const filtered = rows.filter(row => searchKey(placeName(row) + ' ' + row.category).includes(searchKey(search)) &&
    (filter === 'all' || (filter === 'low' && row.low) || (filter === 'aged' && row.aged) ||
      (filter === 'suggested' && row.suggested) || (filter === 'unset' && row.reorder_point == null)));
  return <>
    <div className="stock-summary" aria-label="Totais dos saldos filtrados">
      {[[Boxes, 'Cadastrados', 'registered'], [PackageCheck, 'Em estoque', 'available'], [PackagePlus, 'A repor', 'suggested']]
        .map(([Icon, label, key]) => <div key={key}><Icon aria-hidden="true" />
          <div>{label}<strong>{filtered.reduce((sum, row) => sum + row[key], 0).toLocaleString('pt-BR')}</strong></div>
        </div>)}
    </div>
    <section className="balances" aria-label="Saldos por localização">
      <div className="stock-filters">
        <div className="balance-search"><Search size={17} aria-hidden="true" />
          <input type="search" aria-label="Buscar saldo" placeholder="Localização, organização ou categoria" value={search}
            onChange={event => { setPrevious(null); setSearch(event.target.value); }} />
        </div>
        <select aria-label="Filtrar saldo" value={filter} onChange={event => { setPrevious(null); setFilter(event.target.value); }}>
          <option value="all">Todos os saldos</option><option value="low">Estoque baixo</option>
          <option value="suggested">Reposição sugerida</option><option value="aged">90 dias ou mais</option>
          <option value="unset">Sem parâmetros</option>
        </select>
        {(search || filter !== 'all' || previous) && <button onClick={() => {
          setSearch(previous?.search ?? '');
          setFilter(previous?.filter ?? 'all');
          setPrevious(previous ? null : { search, filter });
        }}>{previous ? 'Desfazer limpeza' : 'Limpar filtros'}</button>}
      </div>
      <div className="balance-head" aria-hidden="true"><span>Localização e categoria</span><span>Cadastrados</span><span>Em estoque</span><span>Repor</span></div>
      <ul>{filtered.map(row => <BalanceRow key={JSON.stringify([row.place_key, row.category_key])} row={row} onEdit={isAdmin ? setEditing : null} />)}</ul>
      <p role="status">{filtered.length ? (filtered.length === 1 ? '1 saldo' : filtered.length + ' saldos') + ' · Selecione uma linha para ver os detalhes.'
        : rows.length ? 'Nenhum saldo encontrado. Altere a busca ou limpe os filtros.' : 'Nenhum saldo cadastrado.'}</p>
    </section>
    <details className="stock-help"><summary>Como funciona a reposição?</summary>
      <p>Cada patrimônio em estoque conta como uma unidade. O alerta é ativado ao atingir o ponto de reposição.
      A sugestão usa a média diária de alocações e empréstimos dos últimos 30 dias × prazo de entrega, mais segurança, descontando o saldo.
      Em alerta, sugere pelo menos o necessário para superar o ponto. Sem parâmetros, usa 7 dias e segurança zero.</p>
      <p>A idade conta os dias desde a última movimentação de cada unidade disponível. Ativos anteriores ao histórico podem estar sem data.</p>
    </details>
    {editing && <Modal title="Parâmetros de reposição" onClose={() => setEditing(null)} submitLabel="Salvar parâmetros"
      onSubmit={async values => {
        await api('/stock/policy', json({ ...values, place_key: editing.place_key, category_key: editing.category_key }, 'PUT'));
        setEditing(null);
        onChange('Parâmetros salvos.');
      }}>
      <strong>{placeName(editing)} · {editing.category}</strong>
      <label>Estoque de segurança<input name="safety_stock" type="number" required min="0" max="1000000" defaultValue={editing.safety_stock} /></label>
      <label>Ponto de reposição<input name="reorder_point" type="number" required min="0" max="1000000" defaultValue={editing.reorder_point ?? editing.projected} /></label>
      <label>Prazo de entrega em dias<input name="lead_days" type="number" required min="1" max="365" defaultValue={editing.lead_days} /></label>
    </Modal>}
  </>;
}

function Journal({ api, approvals, user, onChange }) {
  const [pages, setPages] = useState([0]);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const cursor = pages.at(-1);
  const url = approvals ? '/stock/requests?offset=' + cursor
    : '/stock/events?q=' + encodeURIComponent(search) + (cursor ? '&before=' + cursor : '');
  const feed = useFeed(api, url);
  const rows = feed.data?.rows;
  async function decide(row, approve) {
    if (!window.confirm((approve ? 'Aprovar e executar' : 'Recusar') + ' ' + kinds[row.action] + ' · ' + row.asset_tag + '?')) return;
    setBusy(true);
    setMessage('');
    try {
      const result = await api('/stock/requests/' + row.id + '/decision', json({ approve }));
      onChange('Solicitação ' + row.asset_tag + ' · ' + states[result.state]);
      feed.refresh();
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  return <>
    {!approvals && <div className="stock-filters"><input type="search" aria-label="Filtrar movimentações"
      maxLength={120} placeholder="Patrimônio ou equipamento" value={search}
      onChange={event => { setSearch(event.target.value); setPages([0]); }} /></div>}
    {(message || feed.error) && <p className="error" role="alert">{message || feed.error}</p>}
    <div className="table-wrap"><table className="stock-table"><thead><tr>
      <th>Data</th><th>Equipamento</th><th>Operação</th><th>Localização</th>
      <th>{approvals ? 'Decisão' : 'Situação'}</th><th>{approvals ? 'Solicitante' : 'Responsável'}</th><th>Motivo</th>
    </tr></thead><tbody>
      {rows?.map(row => <tr key={row.id}>
        <td>{stamp(row.requested_at ?? row.at_time)}</td>
        <td><strong>{row.asset_tag}</strong><small>{row.name}</small></td>
        <td>{kinds[row.action ?? row.kind]}</td>
        <td>{row.previous_place && row.previous_place !== row.place ? row.previous_place + ' → ' : ''}{row.place}</td>
        <td>{approvals ? <>
          <strong>{states[row.state]}</strong>
          {row.reviewed_at && <small>{row.reviewer || (row.state === 'APPROVED' ? 'Automática' : 'Sistema')} · {stamp(row.reviewed_at)}</small>}
          {row.state === 'PENDING' && user.role === 'admin' && row.requester !== user.username &&
            <div className="actions"><button className="primary with-icon" disabled={busy} onClick={() => decide(row, true)}><Check />Aprovar</button>
              <button className="with-icon" disabled={busy} onClick={() => decide(row, false)}><X />Recusar</button></div>}
        </> : [statuses[row.previous_status], statuses[row.status] ?? 'Baixado'].filter(Boolean).join(' → ')}</td>
        <td>{row.actor ?? row.requester}</td><td>{row.reason || '—'}</td>
      </tr>)}
      {!rows?.length && <tr><td colSpan="7">{rows ? 'Nenhum registro encontrado.' : 'Carregando…'}</td></tr>}
    </tbody></table></div>
    <div className="actions stock-pages"><button disabled={pages.length === 1} onClick={() => setPages(pages.slice(0,-1))}>Anterior</button>
      <span>Página {pages.length}</span>
      <button disabled={!feed.data?.more} onClick={() => setPages([...pages, approvals ? cursor + 50 : rows.at(-1).id])}>Próxima</button></div>
  </>;
}

export function StockPage({ api, user, feed, initial, onInventory, reload }) {
  const [tab, setTab] = useState(initial.tab);
  const [notice, setNotice] = useState(initial.notice);
  const canEdit = user.role !== 'viewer';
  function changed(message) {
    setNotice(message);
    feed.refresh();
    if (tab === 'requests') reload();
  }
  return <section className="stock-page">
    <header className="inventory-header">
      <div><p className="eyebrow">Inventário</p><h1>Estoque</h1></div>
      <div className="actions"><Freshness feed={feed} /><button className="primary with-icon" onClick={onInventory}>Ver equipamentos<ArrowUpRight aria-hidden="true" /></button></div>
    </header>
    <nav className="settings-hub" aria-label="Estoque">
      {Object.entries({ balances: 'Saldos e reposição', events: 'Movimentações',
        ...(canEdit ? { requests: 'Solicitações (' + (feed.data?.pending ?? 0) + ')' } : {}) }).map(([id,label]) =>
        <button key={id} aria-pressed={tab === id} onClick={() => { setNotice(''); setTab(id); }}>{label}</button>)}
    </nav>
    {notice && <p role="status" className="stock-notice">{notice}</p>}
    {feed.error && <p role="alert" className="error">{feed.error}</p>}
    {tab === 'balances' ? (feed.data ? <Balances rows={feed.data.groups} api={api} initialFilter={initial.filter}
      isAdmin={user.role === 'admin'} onChange={changed} /> : !feed.error && <p>Carregando estoque…</p>)
      : <Journal key={tab} api={api} approvals={tab === 'requests'} user={user} onChange={changed} />}
    {canEdit && <p className="stock-help">Em Equipamentos, selecione “Ajuste / baixa” para registrar extravios, reintegrações ou baixas.</p>}
  </section>;
}
