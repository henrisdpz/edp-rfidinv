import { useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { AssetName } from '../components/assets.jsx';
import { statuses } from '../equipment.js';
import { Freshness, placeName } from './stock.jsx';
import './stock.css';
import './dashboard.css';

const number = value => value == null ? '—' : value.toLocaleString('pt-BR');
const dayLabel = day => new Date(day * 86400000).toLocaleDateString('pt-BR', {
  day: '2-digit', month: '2-digit', timeZone: 'UTC',
});

function Metric({ label, value, hint, onClick }) {
  return <button className="metric" onClick={onClick}>
    <span>{label}</span><small>{hint}</small><strong>{number(value)}</strong>
  </button>;
}

function FlowChart({ flows = [], onStock }) {
  const [period, setPeriod] = useState(30);
  const [active, setActive] = useState(null);
  const days = flows.slice(-period);
  const peak = Math.max(0, ...days.flatMap(day => [day.incoming, day.outgoing]));
  const steps = Math.min(4, Math.max(1, peak));
  const ceiling = Math.max(1, Math.ceil(peak / steps)) * steps;
  const x = i => i / (days.length - 1) * 100;
  const y = n => 100 - n / ceiling * 100;
  const tip = days[active];
  return <section className="board-panel flow-panel">
    <header><h2>Movimentação de estoque</h2>
      <div className="period" role="group" aria-label="Período do gráfico">
        {[7, 30].map(n => <button key={n} aria-pressed={period === n}
          onClick={() => { setActive(null); setPeriod(n); }}>{n} dias</button>)}
      </div>
    </header>
    <div className="stock-legend"><span>Entradas</span><span>Saídas</span></div>
    {days.length ? <div className="flow-chart" onMouseLeave={() => setActive(null)}>
      {Array.from({ length: steps + 1 }, (_, i) => <div key={i} className="flow-tick" style={{ top: i / steps * 100 + '%' }}>
        <span>{number(ceiling - i * ceiling / steps)}</span>
      </div>)}
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {['incoming','outgoing'].map(key => <polyline key={key} className={key} fill="none" vectorEffect="non-scaling-stroke"
          points={days.map((d, i) => x(i) + ',' + y(d[key])).join(' ')} />)}
      </svg>
      {!peak && <small className="flow-empty">Sem entradas ou saídas no período</small>}
      {days.map((day, i) => <div key={day.day_number} className="flow-point"
        style={{ left: x(i) + '%', width: 100 / (days.length - 1) + '%' }}
        onMouseEnter={() => setActive(i)} onPointerDown={() => setActive(i)}>
        {(i === 0 || i === days.length - 1 || (period === 30 ? i % 6 === 0 : i % 2 === 0)) &&
          <span>{dayLabel(day.day_number)}</span>}
      </div>)}
      {tip && <div className="flow-tip" style={{ left: 'clamp(0px, calc(' + x(active) + '% - 60px), 100% - 120px)' }}>
        <b>{dayLabel(tip.day_number)}</b><br />Entradas {tip.incoming}<br />Saídas {tip.outgoing}
      </div>}
    </div> : <p className="board-empty">Histórico indisponível.</p>}
    <footer className="board-links">
      <small>{days.reduce((n,d) => n + d.incoming, 0)} entradas · {days.reduce((n,d) => n + d.outgoing, 0)} saídas</small>
      <button onClick={() => onStock('all','events')}>Movimentações <ArrowRight /></button>
    </footer>
  </section>;
}

function Locations({ groups, onStock }) {
  const totals = new Map();
  for (const row of groups) {
    if (!row.registered) continue;
    const place = totals.get(row.place_key) ?? { ...row, available: 0, registered: 0 };
    place.available += row.available;
    place.registered += row.registered;
    totals.set(row.place_key, place);
  }
  const places = [...totals.values()].sort((a,b) => b.registered - a.registered).slice(0, 6);
  const max = places[0]?.registered ?? 1;
  return <section className="board-panel location-panel">
    <header><h2>Ativos por localização</h2><button onClick={() => onStock()}>Ver saldos <ArrowRight /></button></header>
    <div className="stock-legend"><span>Em estoque</span><span>Demais ativos</span></div>
    <div className="place-bars">
      {places.map(row => <div className="place-row" key={row.place_key} title={placeName(row)}>
        <span>{placeName(row)}</span>
        <div className="place-track">
          <i style={{ width: 100 * row.available / max + '%' }} />
          <i style={{ width: 100 * (row.registered - row.available) / max + '%' }} />
        </div>
        <span><b>{number(row.available)}</b> / {number(row.registered)}</span>
      </div>)}
      {!places.length && <p className="board-empty">Nenhum saldo registrado.</p>}
    </div>
  </section>;
}

export function Dashboard({ summary, feed, onInventory, onStock, onOpen, onRetry, error, canEdit }) {
  const data = feed.data;
  const groups = data?.groups ?? [];
  const stats = data?.summary ?? summary;
  const counts = Object.fromEntries((stats?.status ?? []).map(row => [row.label, row.n]));
  const total = stats ? Object.values(counts).reduce((a,b) => a+b, 0) : null;
  const sum = field => groups.reduce((n,row) => n + row[field],0);
  const low = groups.filter(row => row.low);
  const suggestions = groups.filter(row => row.suggested > 0);
  const unset = groups.filter(row => row.reorder_point == null).length;
  const locations = new Set(groups.filter(row => row.registered).map(row => row.place_key)).size;
  const sorted = Object.entries(statuses).sort(([a],[b]) => (counts[b] ?? 0) - (counts[a] ?? 0));
  return <div className="stock-dashboard">
    <header className="inventory-header">
      <h1>Dashboard de inventário</h1>
      <div className="actions"><Freshness feed={feed} />
        <button className="primary" onClick={() => onInventory()}>Abrir inventário</button></div>
    </header>
    {feed.error && <p className="error" role="alert">Não foi possível atualizar o estoque. {feed.error}</p>}
    {error && <button onClick={onRetry}>Tentar novamente</button>}
    <div className="board-grid">
      <div className="metric-grid">
        <Metric label="Ativos cadastrados" value={total} onClick={() => onInventory()}
          hint={data ? locations + (locations === 1 ? ' localização' : ' localizações') : 'Inventário'} />
        <Metric label="Em estoque" value={stats ? counts.IN_STOCK ?? 0 : null} onClick={() => onInventory('IN_STOCK')}
          hint={data ? number(sum('issued')) + ' saídas para uso em 30 dias' : 'Disponíveis'} />
        <Metric label="Estoque baixo" value={data ? low.length : null} onClick={() => onStock('low')}
          hint="Grupos no limite ou abaixo" />
        <Metric label="Estoque ≥ 90 dias" value={data ? sum('aged') : null} onClick={() => onStock('aged')}
          hint={sum('unknown') ? number(sum('unknown')) + ' sem data conhecida' : 'Desde a última movimentação'} />
      </div>
      <FlowChart flows={data?.flows} onStock={onStock} />
      <Locations groups={groups} onStock={onStock} />
      <section className="board-panel board-status">
        <header><h2>Ativos por situação</h2><small>Quantidade e participação</small></header>
        {sorted.map(([status, label]) => {
          const count = counts[status] ?? 0;
          const share = total ? count / total * 100 : 0;
          return <button key={status} onClick={() => onInventory(status)}>
            <span>{label}</span><span className="status-track"><i style={{ width: share + '%' }} /></span>
            <b>{number(count)}</b><small>{Math.round(share)}%</small>
          </button>;
        })}
      </section>
      <section className="board-panel board-supply">
        <header><h2>Reposição sugerida</h2><button onClick={() => onStock('suggested')}>Analisar <ArrowRight /></button></header>
        {suggestions.length > 0 && <div className="supply-row supply-head"><span>Categoria / Localização</span><span>Saldo</span><span>Repor</span></div>}
        {suggestions.slice(0,4).map(row => <div className="supply-row" key={JSON.stringify([row.place_key, row.category_key])}>
          <div>{row.category}<small title={placeName(row)}>{placeName(row)}</small></div>
          <span>{number(row.available)}</span><b>+{number(row.suggested)}</b>
        </div>)}
        {!suggestions.length && <p className="board-empty">{!data ? 'Consultando saldos…' : 'Nenhuma reposição sugerida no momento.'}</p>}
        <footer className="board-links">
          {unset > 0 ? <button onClick={() => onStock('unset')}>{unset} {unset === 1 ? 'grupo sem parâmetros' : 'grupos sem parâmetros'}</button>
            : <small>{number(sum('suggested'))} unidades sugeridas</small>}
          {canEdit && <button onClick={() => onStock('all','requests')}>Pendentes ({data?.pending ?? '—'}) <ArrowRight /></button>}
        </footer>
      </section>
      <section className="board-panel board-recent">
        <header><h2>Últimos ativos cadastrados</h2><button onClick={() => onInventory()}>Ver todos <ArrowRight /></button></header>
        {stats?.recent.length ? <div className="table-wrap"><table>
          <thead><tr><th>Patrimônio</th><th>Equipamento</th><th>Categoria</th><th>Fabricante</th><th>Situação</th></tr></thead>
          <tbody>{stats.recent.map(item => <tr key={item.id}>
            <td><code>{item.asset_tag}</code></td><td><AssetName item={item} onOpen={onOpen} /></td>
            <td>{item.category || '—'}</td><td>{item.manufacturer || '—'}</td><td>{statuses[item.status]}</td>
          </tr>)}</tbody>
        </table></div> : <p className="board-empty">{stats ? 'Nenhum equipamento cadastrado.' : 'Carregando ativos…'}</p>}
      </section>
    </div>
  </div>;
}
