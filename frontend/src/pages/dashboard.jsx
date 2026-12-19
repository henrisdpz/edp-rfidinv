import { Boxes } from 'lucide-react';
import { searchKey } from '../components/search-select.jsx';
import { statuses } from '../equipment.js';
import { AssetName } from '../components/assets.jsx';

const chartColors = { IN_STOCK: '#168154', ASSIGNED: '#263cc8', IN_TRANSIT: '#397c9e', IN_MAINTENANCE: '#225e66',
  LOANED: '#537554', QUARANTINE: '#9e651d', LOST: '#a03939', DISCARDED: '#7c9599' };

export function Dashboard({ equipment, counts, categories, manufacturers, onInventory, onCategory, onOpen, onRetry, error }) {
  const total = equipment?.length ?? 0;
  const categoryCounts = new Map();
  let unclassified = 0;
  for (const item of equipment ?? []) {
    const category = searchKey(item.category);
    if (category) categoryCounts.set(category, (categoryCounts.get(category) ?? 0) + 1);
    else unclassified += 1;
  }
  const distribution = categories.map(category => ({ ...category, count: categoryCounts.get(category.key) }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'pt-BR'));
  if (unclassified) distribution.push({ key: '', label: 'Sem categoria', count: unclassified });
  let cumulative = 0;
  const segments = Object.keys(statuses).flatMap(status => {
    if (!total || !counts[status]) return [];
    const start = cumulative / total * 100;
    cumulative += counts[status];
    return [chartColors[status] + ' ' + start + '% ' + (cumulative / total * 100) + '%'];
  });
  return (
    <>
      <header className="inventory-header">
        <div><p className="eyebrow">Inventário / Visão geral</p><h1>Dashboard</h1></div>
        <button className="primary with-icon" onClick={() => onInventory()}><Boxes aria-hidden="true" />Abrir inventário</button>
      </header>
      {equipment === null ? <div className="panel list-state">
        {error ? <button onClick={onRetry}>Tentar novamente</button> : <p role="status">Carregando inventário…</p>}
      </div> : <div className="dashboard-layout">
        <section className="panel dashboard-summary">
          <h2>Ativos por situação</h2>
          <div className="dashboard-distribution">
            <div className="status-chart" aria-hidden="true"
              style={{ background: segments.length ? 'conic-gradient(' + segments.join(', ') + ')' : undefined }}>
              <span><strong>{total}</strong><small>{total === 1 ? 'ativo' : 'ativos'}</small></span>
            </div>
            <ul aria-label="Distribuição dos ativos por situação">
              {Object.entries(statuses).map(([status, label]) => (
                <li key={status}><button type="button" onClick={() => onInventory(status)}>
                  <span className="chart-key" aria-hidden="true" style={{ background: chartColors[status] }} />
                  <span>{label}</span><strong>{counts[status]}</strong>
                  <small>{total ? Math.round(counts[status] / total * 100) : 0}%</small>
                </button></li>
              ))}
            </ul>
          </div>
        </section>
        <section className="panel dashboard-totals">
          <h2>Resumo do cadastro</h2>
          <dl>
            <div><dt>Ativos cadastrados</dt><dd>{equipment.length}</dd></div>
            <div><dt>Categorias</dt><dd>{categories.length}</dd></div>
            <div><dt>Fabricantes</dt><dd>{manufacturers.length}</dd></div>
            <div><dt>Com veículo vinculado</dt><dd>{equipment.filter(item => item.vehicle_id != null).length}</dd></div>
            <div><dt>Sem categoria</dt><dd>{unclassified}</dd></div>
          </dl>
        </section>
        <section className="panel dashboard-categories">
          <h2>Equipamentos por categoria</h2>
          {distribution.length ? <ul>
            {distribution.map(({ key, label, count }) => <li key={key}>
              <div className="category-distribution-label">
                {key ? <button type="button" onClick={() => onCategory(key)}>{label}</button> : <span>{label}</span>}
                <strong>{count}</strong>
              </div>
              <div className="category-distribution-bar" aria-hidden="true">
                <span style={{ width: count / total * 100 + '%' }} />
              </div>
            </li>)}
          </ul> : <p>Nenhum equipamento cadastrado.</p>}
        </section>
        <section className="panel listing dashboard-recent">
          <div className="list-header"><h2>Últimos ativos cadastrados</h2></div>
          {equipment.length ? <div className="table-wrap"><table>
            <thead><tr><th>Patrimônio</th><th>Equipamento</th><th>Categoria</th><th>Fabricante</th></tr></thead>
            <tbody>{equipment.slice(0, 5).map(item => <tr key={item.id}>
              <td><code>{item.asset_tag}</code></td><td><AssetName item={item} onOpen={onOpen} /></td>
              <td>{item.category || '—'}</td><td>{item.manufacturer || '—'}</td>
            </tr>)}</tbody>
          </table></div> : <p className="list-state">Nenhum equipamento cadastrado.</p>}
        </section>
      </div>}
    </>
  );
}
