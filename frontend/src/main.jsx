import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Archive, Bell, Box, Boxes, Building2, CarFront, ChevronDown, ChevronRight, ClipboardCheck, ClipboardList, Database, Folder, Grid3X3, LayoutDashboard, ListTree, LogOut, MapPinned, PackageCheck, Pencil, Plus, Radio, Search, Settings, ShieldCheck, Table2, TriangleAlert, UserRound, Users, Wrench } from 'lucide-react';
import '@fontsource/mulish/latin-400.css';
import '@fontsource/mulish/latin-600.css';
import '@fontsource/mulish/latin-700.css';
import { namespaces, tables } from './schema.js';
import edpLogo from './edp-logo.png';
import { Avatar, ProfilePage, UsersPage } from './users.jsx';
import { CatalogPage, catalogTypes } from './catalog.jsx';
import SchemaRecords from './schema-records.jsx';
import CsvTransfer from './csv-transfer.jsx';
import SearchSelect, { searchKey } from './search-select.jsx';
import './styles.css';

const GeolocationPage = lazy(() => import('./geolocation.jsx'));

const statuses = {
  IN_STOCK: 'Em estoque',
  ASSIGNED: 'Alocado',
  IN_TRANSIT: 'Em trânsito',
  IN_MAINTENANCE: 'Em manutenção',
  LOANED: 'Emprestado',
  QUARANTINE: 'Em quarentena',
  LOST: 'Extraviado',
  DISCARDED: 'Descartado',
};

const emptyForm = { asset_tag: '', name: '', location: '', category: '', manufacturer: '', status: 'IN_STOCK',
  parent_id: null, site_id: null, vehicle_id: null };
const equipmentCsvFields = [
  { name: 'id', readOnly: true },
  { name: 'asset_tag', required: true }, { name: 'name', required: true },
  { name: 'location' }, { name: 'category' }, { name: 'manufacturer' },
  { name: 'status', choices: Object.keys(statuses) },
  ...['parent_id', 'site_id', 'vehicle_id'].map(name => ({ name, type: 'number' })),
];
const statusIcons = { IN_STOCK: Archive, ASSIGNED: PackageCheck, IN_TRANSIT: MapPinned, IN_MAINTENANCE: Wrench,
  LOANED: Box, QUARANTINE: ShieldCheck, LOST: TriangleAlert, DISCARDED: Archive };
const schemaIcons = { core: Database, ops: ClipboardList, rfid: Radio, audit: ShieldCheck };
const dashboardNavigation = { label: 'Dashboard', group: 'Visão geral', icon: LayoutDashboard, namespace: 'dashboard' };
const geolocationNavigation = { label: 'Geolocalização', group: 'Inventário', icon: MapPinned, namespace: 'geolocation' };
const structureTabs = [
  { namespace: 'core', table: 'core.organization', label: 'Organizações', icon: Database },
  { namespace: 'core', table: 'core.location', label: 'Localizações', icon: MapPinned },
  { namespace: 'core', table: 'core.location_zone', label: 'Zonas', icon: MapPinned },
  { namespace: 'core', table: 'core.vehicle', label: 'Veículos', icon: Box },
  { namespace: 'core', table: 'core.equipment', label: 'Equipamentos', icon: Boxes },
].map(item => ({ ...item, group: 'Configurações' }));
const localStructureTabs = Object.entries(catalogTypes).map(([namespace, { title: label, icon }]) =>
  ({ namespace, label, icon, group: 'Configurações' }));
const operationalTabs = [
  { namespace: 'core', table: 'core.supplier', label: 'Fornecedores', group: 'Configurações', icon: Database },
  { namespace: 'core', table: 'core.equipment_category', label: 'Categorias', group: 'Configurações', icon: Boxes },
  { namespace: 'core', table: 'core.equipment_model', label: 'Modelos de equipamentos', group: 'Configurações', icon: Box },
  { namespace: 'ops', table: 'ops.maintenance_order', label: 'Ordens de manutenção', group: 'Operações', icon: Wrench },
  { namespace: 'ops', table: 'ops.alert', label: 'Alertas operacionais', group: 'Operações', icon: Bell },
  { namespace: 'rfid', table: 'rfid.tag', label: 'Etiquetas RFID', group: 'RFID', icon: Radio },
  { namespace: 'rfid', table: 'rfid.reader', label: 'Leitores RFID', group: 'RFID', icon: Radio },
  { namespace: 'rfid', table: 'rfid.antenna', label: 'Antenas RFID', group: 'RFID', icon: Radio },
  { namespace: 'audit', table: 'audit.audit_log', label: 'Registros de auditoria', group: 'Administração', icon: ShieldCheck },
];
const rfidTabs = operationalTabs.filter(item => item.group === 'RFID');
const rfidNavigation = { ...rfidTabs[0], label: 'RFID' };
const referenceTabs = Object.entries(namespaces).filter(([namespace]) => namespace !== 'audit')
  .map(([namespace, label]) => ({ namespace, label, group: 'Referência do banco', icon: schemaIcons[namespace] }));
const referenceNavigation = { ...referenceTabs[0], label: 'Referência do banco' };
const auditNavigation = operationalTabs.find(item => item.namespace === 'audit');
const masterDataTabs = operationalTabs.filter(item => item.group === 'Configurações');
const navigation = [
  dashboardNavigation,
  geolocationNavigation,
  { label: 'Todos os equipamentos', group: 'Inventário', icon: Boxes },
  { label: 'Hierarquia', group: 'Inventário', icon: ListTree, view: 'tree' },
  { label: 'Tabela', group: 'Inventário', icon: Table2, view: 'table' },
  ...Object.entries(statuses).map(([status, label]) => ({ label, group: 'Por situação', icon: statusIcons[status], status })),
  referenceNavigation,
  ...referenceTabs,
];

const profileNavigation = { label: 'Meu perfil', group: 'Configurações', icon: UserRound, namespace: 'profile' };
const adminNavigation = { label: 'Usuários e permissões', group: 'Configurações', icon: Users, namespace: 'users' };
const settingsNavigation = { label: 'Configurações', group: 'Configurações', icon: Settings,
  namespace: 'settings' };
const chartColors = { IN_STOCK: '#168154', ASSIGNED: '#263cc8', IN_TRANSIT: '#397c9e', IN_MAINTENANCE: '#225e66',
  LOANED: '#537554', QUARANTINE: '#9e651d', LOST: '#a03939', DISCARDED: '#7c9599' };

function QuickMenu({ label, trigger, children, className = '' }) {
  return (
    <details className={'quick-menu ' + className}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false; }}
      onKeyDown={event => {
        if (event.key === 'Escape' && event.currentTarget.open) {
          event.currentTarget.open = false;
          event.currentTarget.querySelector('summary').focus();
        }
      }}>
      <summary aria-label={label} title={label}>{trigger}</summary>
      <div className="quick-options" onClick={event => {
        if (event.target.closest('button')) event.currentTarget.parentElement.open = false;
      }}>{children}</div>
    </details>
  );
}

function NavigationSearch({ onSelect, isAdmin, postgres, settingsStructure }) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(false);
  const input = useRef(null);
  const term = searchKey(query);
  const options = [...navigation, settingsNavigation, ...settingsStructure, profileNavigation,
    ...(isAdmin ? [adminNavigation] : []),
    ...(isAdmin && postgres ? [rfidNavigation, ...operationalTabs.filter(item => item !== auditNavigation)] : [])];
  const results = options.filter(item => searchKey([item.label, item.group, item.namespace].join(' ')).includes(term));
  const expanded = active && Boolean(term);

  function select(item) {
    onSelect(item);
    input.current.focus();
    setQuery('');
    setActive(false);
  }

  return (
    <div className="navigation-search" role="search" aria-label="Navegação"
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setActive(false); }}
      onKeyDown={event => {
        if (event.key === 'Escape' && expanded) {
          input.current.focus();
          setActive(false);
        }
      }}>
      <Search aria-hidden="true" className="navigation-search-icon" />
      <input ref={input} type="search" aria-label="Buscar abas de navegação" placeholder="Buscar abas de navegação"
        aria-controls="navigation-results" value={query} onFocus={() => setActive(true)}
        onChange={event => { setQuery(event.target.value); setActive(true); }}
        onKeyDown={event => {
          if (event.key === 'Enter' && expanded && results.length) select(results[0]);
        }} />
      <ul id="navigation-results" className="navigation-results" hidden={!expanded}>
        {results.length ? results.map(({ icon: Icon, ...item }) => (
          <li key={item.table ?? item.group + ':' + item.label}>
            <button type="button" onClick={() => select(item)}>
              <Icon aria-hidden="true" /> <span>{item.label}<small>{item.group}</small></span>
              <ChevronRight aria-hidden="true" />
            </button>
          </li>
        )) : <li className="navigation-empty" role="status">Nenhuma aba encontrada.</li>}
      </ul>
    </div>
  );
}

async function apiRequest(path, options = {}) {
  let response;
  try {
    response = await fetch('/api' + path, options);
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('Não foi possível conectar à API. Tente novamente em instantes.', { cause: error });
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const field = Array.isArray(body?.detail) ? body.detail[0]?.loc : undefined;
    const message = typeof body?.detail === 'string' ? body.detail
      : field?.[0] === 'body' && Number.isInteger(field[1]) ? `Linha ${field[1] + 2}: confira o campo ${field[2] ?? 'informado'}.`
      : response.status === 422 ? 'Confira os campos preenchidos.'
      : 'Falha na comunicação com a API.';
    throw Object.assign(new Error(message), { status: response.status });
  }
  if (response.status !== 204) return response.json();
}

function request(path = '', options = {}) {
  return apiRequest('/equipment' + path, options);
}

function EdpLogo() {
  return <span className="edp-logo"><img src={edpLogo} alt="EDP" width="1600" height="840" /></span>;
}

function AuthForm({ onLogin }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const user = await apiRequest('/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      onLogin(user);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth">
      <header><EdpLogo /><h1>Acesse sua conta</h1></header>
      <section className="panel">
        {error && <p className="error" role="alert">{error}</p>}
        <form onSubmit={submit}>
          <fieldset disabled={busy}>
            <label>Usuário
              <input required minLength={3} maxLength={40} pattern={'[A-Za-z0-9_.\\-]+'} placeholder="Digite seu usuário"
                autoComplete="username" value={username} onChange={event => setUsername(event.target.value)} />
            </label>
            <label>Senha
              <input required type="password" minLength={8} maxLength={128} placeholder="Digite sua senha"
                autoComplete="current-password"
                value={password} onChange={event => setPassword(event.target.value)} />
            </label>
            <div className="actions">
              <button className="primary" type="submit">Entrar</button>
            </div>
          </fieldset>
        </form>
      </section>
    </main>
  );
}

function App() {
  const [user, setUser] = useState(undefined);
  const [error, setError] = useState('');

  async function restoreSession() {
    setError('');
    try {
      setUser(await apiRequest('/auth/me'));
    } catch (failure) {
      if (failure.status === 401) setUser(null);
      else setError('Não foi possível conectar à API.');
    }
  }

  useEffect(() => { restoreSession(); }, []);

  if (user === undefined) {
    return <main className="auth">{error
      ? <><p role="alert">{error}</p><button onClick={restoreSession}>Tentar novamente</button></>
      : <p role="status">Verificando sessão…</p>}</main>;
  }
  if (!user) return <AuthForm onLogin={setUser} />;
  return <Inventory user={user} onUserUpdate={setUser} onSessionEnd={() => setUser(null)} />;
}

function SchemaReference({ namespace, initialTable, title, api, isAdmin, inSettings, onChange }) {
  const entries = tables.filter(table => table.namespace === namespace);
  const showIndex = !inSettings || !initialTable;
  const [selected, setSelected] = useState(initialTable ?? entries[0]?.identifier);
  const [tab, setTab] = useState(isAdmin ? 'records' : 'structure');
  const table = entries.find(entry => entry.identifier === selected);
  const hasRecords = isAdmin;

  return (
    <>
      {!inSettings && <header className="inventory-header">
        <div>
          <p className="eyebrow">PostgreSQL / {namespace}</p>
          <h1>{title ?? namespaces[namespace]}</h1>
        </div>
      </header>}
      <div className={showIndex ? 'layout' : undefined}>
        <div className="schema-content">
        <div className="actions schema-tabs" role="group" aria-label="Visualização da tabela">
          {hasRecords && <button aria-pressed={tab === 'records'} onClick={() => setTab('records')}>Registros</button>}
          <button aria-pressed={tab === 'structure' || !hasRecords} onClick={() => setTab('structure')}>Estrutura SQL</button>
        </div>
        {tab === 'records' && hasRecords ? <SchemaRecords key={selected} identifier={selected} api={api}
          sideEditor={inSettings && Boolean(initialTable)} onChange={onChange} />
          : <section className="panel listing" aria-labelledby="schema-table-title">
          <div className="list-header">
            <h2 id="schema-table-title">{table?.identifier}</h2>
            <p>{table?.columns.length} colunas</p>
          </div>
          <div className="table-wrap">
            <table className="schema-table">
              <thead><tr><th>Coluna</th><th>Definição SQL</th><th>Descrição</th></tr></thead>
              <tbody>
                {table?.columns.map(field => (
                  <tr key={field.column}>
                    <td><code>{field.column}</code></td>
                    <td><code>{field.definition}</code></td>
                    <td>{field.comment || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>}
        </div>
        {showIndex && <section className="panel schema-index" aria-labelledby="schema-index-title">
          <h2 id="schema-index-title">Tabelas do esquema</h2>
          <label>Tabela
            <select value={selected} onChange={event => setSelected(event.target.value)}>
              {entries.map(entry => <option key={entry.identifier}>{entry.identifier}</option>)}
            </select>
          </label>
          {table?.comment && (
            <figure className="schema-quote">
              <blockquote>{table.comment}</blockquote>
              <figcaption>Comentário de tabela em <code>init.sql</code></figcaption>
            </figure>
          )}
        </section>}
      </div>
    </>
  );
}

function ancestorIds(item, equipmentById) {
  const ancestors = new Set();
  let parent = equipmentById.get(item.parent_id);
  while (parent && !ancestors.has(parent.id)) {
    ancestors.add(parent.id);
    parent = equipmentById.get(parent.parent_id);
  }
  return ancestors;
}

function AssetName({ item, onOpen }) {
  return <button className="asset-name" type="button" onClick={() => onOpen(item)}><Settings aria-hidden="true" />{item.name}</button>;
}

function Dashboard({ equipment, counts, categories, manufacturers, onInventory, onCategory, onOpen, onRetry, error }) {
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

function fieldOptions(equipment, field) {
  const options = new Map();
  for (const item of equipment ?? []) {
    const key = searchKey(item[field]);
    if (key) options.set(key, item[field]);
  }
  return Array.from(options, ([key, label]) => ({ key, label })).sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
}

function AssetDetails({ item, parent, children, catalogById, details, detailsUnavailable, onOpen, onEdit }) {
  const site = catalogById.get(item.site_id);
  const vehicle = catalogById.get(item.vehicle_id);
  return (
    <div className="asset-record">
      <dl className="asset-specs">
        <div><dt>Patrimônio</dt><dd>{item.asset_tag}</dd></div>
        <div><dt>Local</dt><dd>{item.location || 'Sem local informado'}</dd></div>
        <div><dt>Localização superior</dt><dd>{catalogById.get(site?.parent_id)?.name || '—'}</dd></div>
        <div><dt>Localização</dt><dd>{site?.name || '—'}</dd></div>
        <div><dt>Veículo</dt><dd>{vehicle ? vehicle.name + ' · ' + vehicle.plate : '—'}</dd></div>
        <div><dt>Situação</dt><dd>{statuses[item.status]}</dd></div>
        <div><dt>Categoria</dt><dd>{item.category || 'Sem categoria'}</dd></div>
        <div><dt>Fabricante</dt><dd>{item.manufacturer || 'Sem fabricante'}</dd></div>
        <div><dt>Organização</dt><dd>{details?.organization || '—'}</dd></div>
        <div><dt>Modelo</dt><dd>{details?.model_name || '—'}</dd></div>
        <div><dt>EPC da tag RFID</dt><dd>{details?.epc || '—'}</dd></div>
        <div><dt>Número de série</dt><dd>{details?.serial_number || '—'}</dd></div>
        {details?.part_number && <div><dt>Código da peça</dt><dd>{details.part_number}</dd></div>}
        {details?.condition && <div><dt>Condição</dt><dd>{{ NEW: 'Novo', GOOD: 'Boa', FAIR: 'Regular', POOR: 'Ruim', DAMAGED: 'Danificado' }[details.condition] ?? details.condition}</dd></div>}
        {details?.is_critical != null && <div><dt>Crítico</dt><dd>{details.is_critical ? 'Sim' : 'Não'}</dd></div>}
        {details?.supplier && <div><dt>Fornecedor</dt><dd>{details.supplier}</dd></div>}
      </dl>
      {detailsUnavailable && <p role="status">Dados técnicos do cadastro indisponíveis nesta sessão.</p>}
      {details?.description && <section><h3>Descrição</h3><p>{details.description}</p></section>}
      {details?.notes && <section><h3>Observações</h3><p>{details.notes}</p></section>}
      <section>
        <h3>Ativo pai</h3>
        {parent ? <AssetName item={parent} onOpen={onOpen} /> : <p>Nível principal</p>}
      </section>
      <section>
        <h3>Filhos diretos</h3>
        {children.length ? <ul>{children.map(child => <li key={child.id}>
          <AssetName item={child} onOpen={onOpen} /><small>{child.asset_tag}</small>
        </li>)}</ul> : <p>Nenhum ativo filho.</p>}
      </section>
      {onEdit && <button className="primary with-icon" onClick={() => onEdit(item)}><Pencil aria-hidden="true" />Editar ativo</button>}
    </div>
  );
}

function AssetTree({ equipment, results, equipmentById, catalog, hierarchy, busy, onOpen, onEdit, onAddChild, onAddAsset }) {
  const [collapsed, setCollapsed] = useState(new Set());
  const matches = new Set(results.map(item => item.id));
  const visible = new Set(matches);
  if (results.length !== equipment.length) {
    for (const item of results) {
      for (const id of ancestorIds(item, equipmentById)) visible.add(id);
    }
  }
  const childrenByParent = new Map();
  const groups = new Map();
  const vehicleById = new Map(catalog.filter(entry => entry.kind === 'vehicle').map(entry => [entry.id, entry]));
  function levelsFor(placement) {
    const vehicle = vehicleById.get(placement.vehicle_api_id);
    return [
      { type: 'organization', id: placement.organization_id, label: placement.organization_name ?? 'Organização',
        context: { organization_id: placement.organization_id } },
      { type: 'location', id: placement.location_id, label: placement.location_name,
        context: { organization_id: placement.organization_id, site_id: placement.location_api_id } },
      { type: 'zone', id: placement.zone_id, label: placement.zone_name,
        context: { organization_id: placement.organization_id, site_id: placement.location_api_id, zone_id: placement.zone_id } },
      { type: 'vehicle', id: placement.vehicle_id, label: placement.vehicle_name || vehicle?.plate || 'Veículo',
        context: { organization_id: placement.organization_id, site_id: vehicle?.parent_id ?? placement.location_api_id,
          vehicle_id: placement.vehicle_api_id } },
    ].filter(level => level.id != null && level.label);
  }
  const keyFor = level => level.type + '-' + level.id;
  const placements = new Map(hierarchy.map(row => {
    const levels = levelsFor(row);
    return [row.equipment_id, { levels, group: levels.map(keyFor).join('/') }];
  }));
  const groupKey = item => placements.get(item?.id)?.group ?? 'site-' + (item?.site_id ?? 'none');
  for (const item of equipment) {
    if (!visible.has(item.id)) continue;
    const group = groupKey(item);
    const parent = visible.has(item.parent_id) && groupKey(equipmentById.get(item.parent_id)) === group
      ? item.parent_id : group;
    if (!childrenByParent.has(parent)) childrenByParent.set(parent, []);
    childrenByParent.get(parent).push(item);
    const placement = placements.get(item.id);
    if (!placement || parent !== group) continue;
    let branch = groups;
    const { levels } = placement;
    for (const level of levels) {
      const key = keyFor(level);
      if (!branch.has(key)) branch.set(key, { ...level, children: new Map() });
      const node = branch.get(key);
      if (level === levels.at(-1)) node.group = group;
      branch = node.children;
    }
  }

  function toggle(id) {
    setCollapsed(previous => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function renderBranch(parent) {
    return (
      <ul className="asset-branch">
        {childrenByParent.get(parent)?.map(item => {
          const hasChildren = childrenByParent.has(item.id);
          const expanded = hasChildren && !collapsed.has(item.id);
          return (
            <li key={item.id}>
              <div className={'asset-node' + (matches.has(item.id) ? '' : ' asset-context')}>
                {hasChildren
                  ? <button type="button" className="folder-toggle" aria-expanded={expanded}
                      aria-label={(expanded ? 'Recolher ' : 'Expandir ') + item.name} onClick={() => toggle(item.id)}>
                      <ChevronRight aria-hidden="true" />
                    </button>
                  : <span className="asset-leaf" aria-hidden="true" />}
                <div className="asset-details">
                  <AssetName item={item} onOpen={onOpen} />
                  <small>{item.asset_tag}{item.location && ' · ' + item.location} · {statuses[item.status]}</small>
                </div>
                {onEdit && <div className="actions">
                  <button disabled={busy} aria-label={'Editar ' + item.name} onClick={() => onEdit(item)}>Editar</button>
                  <button disabled={busy} aria-label={'Adicionar filho a ' + item.name}
                    onClick={() => onAddChild(item.id)}>Novo filho</button>
                </div>}
              </div>
              {expanded && renderBranch(item.id)}
            </li>
          );
        })}
      </ul>
    );
  }

  const sites = catalog.filter(entry => entry.kind === 'site' && childrenByParent.has('site-' + entry.id));
  const locations = catalog.filter(entry => entry.kind === 'location');
  const locationIds = new Set(locations.map(location => location.id));
  const folderSummary = (label, type, context) => <summary className="with-icon">
    <ChevronRight className="tree-chevron" aria-hidden="true" />
    {type === 'organization' ? <Building2 aria-hidden="true" /> :
      type === 'vehicle' ? <CarFront aria-hidden="true" /> : <Folder aria-hidden="true" />}
    <span>{label}</span>
    {onAddAsset && <button type="button" className="folder-add" title={'Adicionar ativo em ' + label}
      aria-label={'Adicionar ativo em ' + label} disabled={busy} onClick={event => {
        event.preventDefault();
        onAddAsset({ ...context, folderLabel: label });
      }}><Plus aria-hidden="true" /></button>}
  </summary>;
  const renderSite = site => <details key={site.id} className="site-folder" open>
    {folderSummary(site.name, 'location', { site_id: site.id })}
    <div className="site-folder-children">{renderBranch('site-' + site.id)}</div>
  </details>;
  const renderGroups = branch => [...branch.entries()].sort(([, a], [, b]) => a.label.localeCompare(b.label, 'pt-BR'))
    .map(([id, node]) => <details key={id ?? 'unassigned'} className="site-folder" open>
      {folderSummary(node.label, node.type, node.context)}
      <div className="site-folder-children">
        {node.children.size > 0 && renderGroups(node.children)}
        {node.group && renderBranch(node.group)}
      </div>
    </details>);
  return <div className="asset-tree" aria-label="Hierarquia de ativos">
    {renderGroups(groups)}
    {locations.map(location => {
      const locationSites = sites.filter(site => site.parent_id === location.id);
      if (!locationSites.length) return null;
      return <details className="site-folder" key={location.id} open>
        {folderSummary(location.name, 'location', locationSites.length === 1 ? { site_id: locationSites[0].id } : {})}
        <div className="site-folder-children">{locationSites.map(renderSite)}</div>
      </details>;
    })}
    {sites.filter(site => !locationIds.has(site.parent_id)).map(renderSite)}
    {childrenByParent.has('site-none') && <details className="site-folder" open>
      {folderSummary('Ativos sem localização', 'location', {})}
      <div className="site-folder-children">{renderBranch('site-none')}</div>
    </details>}
  </div>;
}

function Inventory({ user, onSessionEnd, onUserUpdate }) {
  const [equipment, setEquipment] = useState(null);
  const [catalog, setCatalog] = useState([]);
  const [hierarchy, setHierarchy] = useState([]);
  const [postgres, setPostgres] = useState(true);
  const [form, setForm] = useState(emptyForm);
  const [folderLabel, setFolderLabel] = useState('');
  const [editing, setEditing] = useState(null);
  const [registeredOptions, setRegisteredOptions] = useState({ categories: [], manufacturers: [] });
  const [detailsId, setDetailsId] = useState(null);
  const [assetDetails, setAssetDetails] = useState(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [manufacturerFilter, setManufacturerFilter] = useState('');
  const [columnFilters, setColumnFilters] = useState({});
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [namespace, setNamespace] = useState('dashboard');
  const [schemaTab, setSchemaTab] = useState(null);
  const [view, setView] = useState('table');
  const [menuOpen, setMenuOpen] = useState(() => !window.matchMedia('(max-width: 680px)').matches);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [loadFailed, setLoadFailed] = useState(false);
  const [formError, setFormError] = useState('');
  const formPanel = useRef(null);
  const codeInput = useRef(null);
  const drawerClose = useRef(null);
  const isAdmin = user.role === 'admin';
  const canEdit = user.role !== 'viewer';
  const settingsStructure = isAdmin && postgres ? structureTabs : localStructureTabs;
  const catalogKind = Object.hasOwn(catalogTypes, namespace) ? namespace : null;
  const inReference = schemaTab?.group === 'Referência do banco';
  const inRfid = schemaTab?.group === 'RFID';
  const inSettings = Boolean(catalogKind || inReference || inRfid || schemaTab?.group === 'Configurações');
  const inMasterData = masterDataTabs.some(item => item.table === schemaTab?.table);

  function openForm(item = null, parentId = null, { folderLabel = '', ...context } = {}) {
    setDetailsId(null);
    setEditing(item?.id ?? null);
    setFolderLabel(folderLabel);
    const parent = equipment?.find(asset => asset.id === parentId);
    setForm(item
      ? { asset_tag: item.asset_tag, name: item.name, location: item.location, status: item.status,
          parent_id: item.parent_id, category: item.category ?? '', manufacturer: item.manufacturer ?? '',
          site_id: item.site_id ?? null, vehicle_id: item.vehicle_id ?? null }
      : { ...emptyForm, parent_id: parentId, site_id: parent?.site_id ?? null, vehicle_id: parent?.vehicle_id ?? null, ...context });
    setFormError('');
    if (postgres) request('/form-options').then(setRegisteredOptions).catch(() => {});
    if (!formPanel.current.open) formPanel.current.showModal();
    codeInput.current?.focus();
  }

  function openDetails(item) {
    setAssetDetails(null);
    setDetailsId(item.id);
    if (!formPanel.current.open) formPanel.current.showModal();
  }

  useEffect(() => {
    if (formPanel.current.open) {
      (detailsId === null ? codeInput.current : drawerClose.current)?.focus();
    }
  }, [detailsId, editing]);

  useEffect(() => {
    if (detailsId === null || !postgres) return;
    const controller = new AbortController();
    accountApi('/equipment/' + detailsId + '/details', { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setAssetDetails({ data }); })
      .catch(() => { if (!controller.signal.aborted) setAssetDetails({ unavailable: true }); });
    return () => controller.abort();
  }, [detailsId, postgres]);

  function selectNavigation(destination) {
    if (destination === settingsNavigation || destination.namespace === 'settings') destination = settingsStructure[0];
    setNamespace(destination.namespace || '');
    setSchemaTab(destination.table || destination.group === 'Referência do banco' ? destination : null);
    setStatusFilter(destination.status || '');
    setSelectedIds(new Set());
    if (destination.view) setView(destination.view);
  }

  function clearFilters() {
    setSearch('');
    setStatusFilter('');
    setCategoryFilter('');
    setManufacturerFilter('');
    setColumnFilters({});
    setSelectedIds(new Set());
  }

  function applyFilter(setValue, value) {
    setValue(value);
    setSelectedIds(new Set());
  }

  function toggleSelection(ids, checked) {
    setSelectedIds(previous => {
      const next = new Set(previous);
      for (const id of ids) {
        if (checked) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  async function accountApi(path, options) {
    try { return await apiRequest(path, options); }
    catch (failure) {
      if (failure.status === 401) onSessionEnd();
      throw failure;
    }
  }

  async function load() {
    setError('');
    setLoadFailed(false);
    try {
      const [assets, entries] = await Promise.all([request(), apiRequest('/catalog')]);
      setEquipment(assets);
      setCatalog(entries);
    } catch (failure) {
      if (failure.status === 401) onSessionEnd();
      else {
        setError('Não foi possível carregar o inventário. Verifique se a API está em execução.');
        setLoadFailed(true);
      }
    }
  }

  useEffect(() => { load(); }, []);
  useEffect(() => {
    if (!equipment || !postgres) return;
    const controller = new AbortController();
    request('/hierarchy', { signal: controller.signal })
      .then(rows => { if (!controller.signal.aborted) setHierarchy(rows); })
      .catch(() => {});
    return () => controller.abort();
  }, [equipment, catalog, postgres]);
  useEffect(() => {
    apiRequest('/health').then(result => setPostgres(result.database !== 'sqlite')).catch(() => {});
  }, []);

  async function importEquipmentCsv(rows) {
    const result = await accountApi('/equipment/import', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(rows),
    });
    await load();
    return result;
  }

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setFormError('');
    try {
      const item = await request(editing === null ? '' : '/' + editing, {
        method: editing === null ? 'POST' : 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      setEquipment(items => editing === null
        ? [item, ...items]
        : items.map(previous => previous.id === item.id ? item : previous));
      formPanel.current.close();
    } catch (failure) {
      if (failure.status === 401) onSessionEnd();
      else setFormError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(items) {
    const ids = new Set(items.map(item => item.id));
    if (!ids.size) return;
    if (ids.size > 1000) {
      setError('Selecione até 1.000 equipamentos por remoção.');
      return;
    }
    const hasChildren = equipment.some(asset => ids.has(asset.parent_id) && !ids.has(asset.id));
    const notice = hasChildren ? ' Os filhos diretos passarão ao nível principal.' : '';
    const target = ids.size === 1 ? '“' + items[0].name + '”' : ids.size + ' equipamentos selecionados';
    if (!window.confirm('Remover ' + target + ' do inventário?' + notice)) return;
    setBusy(true);
    setError('');
    try {
      if (ids.size === 1) await request('/' + items[0].id, { method: 'DELETE' });
      else await request('/remove', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify([...ids]),
      });
      setEquipment(previous => previous.filter(item => !ids.has(item.id))
        .map(item => ids.has(item.parent_id) ? { ...item, parent_id: null } : item));
      toggleSelection(ids, false);
    } catch (failure) {
      if (failure.status === 401) onSessionEnd();
      else setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    setBusy(true);
    setError('');
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
      onSessionEnd();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  const query = searchKey(search);
  const counts = Object.fromEntries(Object.keys(statuses).map(status => [
    status, equipment?.filter(item => item.status === status).length,
  ]));
  const categories = fieldOptions(equipment, 'category');
  const manufacturers = fieldOptions(equipment, 'manufacturer');
  const activeCategory = categories.some(option => option.key === categoryFilter) ? categoryFilter : '';
  const activeManufacturer = manufacturers.some(option => option.key === manufacturerFilter) ? manufacturerFilter : '';
  const catalogById = new Map(catalog.map(entry => [entry.id, entry]));
  const equipmentById = new Map(equipment?.map(item => [item.id, item]));
  const locationLabel = item => catalogById.get(item.site_id)?.name || item.location || '';
  const columns = {
    parent: { label: 'ativo pai', empty: 'Sem ativo pai', key: item => item.parent_id == null ? 'none' : String(item.parent_id),
      text: item => {
        const parent = equipmentById.get(item.parent_id);
        return parent ? parent.name + ' · ' + parent.asset_tag : 'Sem ativo pai';
      } },
    location: { label: 'localização', empty: 'Sem localização',
      key: item => item.site_id == null ? (locationLabel(item) ? 'text:' + searchKey(locationLabel(item)) : 'none') : String(item.site_id),
      text: item => locationLabel(item) || 'Sem localização' },
    vehicle: { label: 'veículo', empty: 'Sem veículo', key: item => item.vehicle_id == null ? 'none' : String(item.vehicle_id),
      text: item => {
        const vehicle = catalogById.get(item.vehicle_id);
        return vehicle ? [vehicle.plate, vehicle.name].filter(Boolean).join(' · ') : 'Sem veículo';
      } },
  };
  const columnEntries = Object.entries(columns);
  const hasFilters = Boolean(query || statusFilter || activeCategory || activeManufacturer ||
    Object.values(columnFilters).some(Boolean));
  const results = equipment?.filter(item => (!statusFilter || item.status === statusFilter) &&
    (!activeCategory || searchKey(item.category ?? '') === activeCategory) &&
    (!activeManufacturer || searchKey(item.manufacturer ?? '') === activeManufacturer) &&
    columnEntries.every(([key, column]) => !columnFilters[key] || column.key(item) === columnFilters[key]) &&
    [item.name, item.asset_tag, item.location, catalogById.get(item.site_id)?.name,
      catalogById.get(catalogById.get(item.site_id)?.parent_id)?.name,
      catalogById.get(item.vehicle_id)?.name, catalogById.get(item.vehicle_id)?.plate]
      .some(value => searchKey(value ?? '').includes(query)));
  const selectedRows = (results ?? []).filter(item => selectedIds.has(item.id));
  const allSelected = selectedRows.length > 0 && selectedRows.length === results?.length;
  const detail = equipmentById.get(detailsId);
  const alerts = (counts.IN_MAINTENANCE ?? 0) + (counts.LOST ?? 0);
  const availableParents = equipment?.filter(item => item.id !== editing &&
    (editing === null || !ancestorIds(item, equipmentById).has(editing)));
  const filterSelect = (label, value, onChange, options, emptyLabel = 'Todos') =>
    <SearchSelect label={'Filtrar por ' + label} value={value || null} emptyLabel={emptyLabel}
      options={options}
      onChange={selected => applyFilter(onChange, selected ?? '')} />;
  const filters = {
    search: <input type="search" aria-label="Buscar equipamento" placeholder="Nome, código ou local"
      value={search} onChange={event => applyFilter(setSearch, event.target.value)} />,
    category: filterSelect('categoria', activeCategory, setCategoryFilter,
      categories.map(({ key, label }) => ({ value: key, label })), 'Todas'),
    manufacturer: filterSelect('fabricante', activeManufacturer, setManufacturerFilter,
      manufacturers.map(({ key, label }) => ({ value: key, label }))),
    status: filterSelect('situação', statusFilter, setStatusFilter,
      Object.entries(statuses).map(([value, label]) => ({ value, label })), 'Todas'),
  };
  for (const [key, column] of columnEntries) {
    const options = new Map((equipment ?? []).map(item => [column.key(item), column.text(item)]));
    options.delete('none');
    const selected = columnFilters[key];
    if (selected && selected !== 'none' && !options.has(selected)) {
      options.set(selected, 'Vínculo removido');
    }
    const sortedOptions = [...options].sort((a, b) => a[1].localeCompare(b[1], 'pt-BR'))
      .map(([value, label]) => ({ value, label }));
    sortedOptions.unshift({ value: 'none', label: column.empty });
    filters[key] = filterSelect(column.label, selected,
      value => setColumnFilters(previous => ({ ...previous, [key]: value })), sortedOptions);
  }
  const textOptions = (field, registered = []) => {
    const labels = new Map(registered.map(label => [searchKey(label), label]));
    for (const { key, label } of fieldOptions(equipment, field)) labels.set(key, label);
    return [...labels.values()].sort((a, b) => a.localeCompare(b, 'pt-BR'))
      .map(label => ({ value: label, label }));
  };
  const textFields = [
    { key: 'location', label: 'Local', options: textOptions('location') },
    { key: 'category', label: 'Categoria', options: textOptions('category', registeredOptions.categories) },
    { key: 'manufacturer', label: 'Fabricante', options: textOptions('manufacturer', registeredOptions.manufacturers) },
  ];
  const renderTextField = ({ key, label, options }) => <div className="reference-field" key={key}>
    <span>{label}</span>
    <SearchSelect label={label} value={form[key] || null} options={options} allowCustom maxLength={120}
      emptyLabel="Pesquisar ou informar" onChange={value => setForm(previous => ({ ...previous, [key]: value ?? '' }))} />
  </div>;

  return (
    <div className={'workspace' + (menuOpen ? '' : ' menu-closed')}>
      <header className="topbar">
        <div className="identity">
          <button className="menu-toggle" type="button" aria-expanded={menuOpen} aria-controls="inventory-menu"
            aria-label={menuOpen ? 'Recolher menu lateral' : 'Abrir menu lateral'} onClick={() => setMenuOpen(!menuOpen)}>
            <span aria-hidden="true" />
          </button>
          <EdpLogo />
          <span>RFID-INV</span>
        </div>
        <NavigationSearch onSelect={selectNavigation} isAdmin={isAdmin} postgres={postgres} settingsStructure={settingsStructure} />
        <div className="topbar-tools">
          <QuickMenu label="Área EDP" className="workspace-picker" trigger={<><span>EDP</span><ChevronDown aria-hidden="true" /></>}>
            <button className="with-icon" onClick={() => selectNavigation(dashboardNavigation)}><LayoutDashboard aria-hidden="true" />Dashboard</button>
            <button className="with-icon" onClick={() => selectNavigation({})}><Boxes aria-hidden="true" />Inventário</button>
          </QuickMenu>
          {isAdmin && <button className="tool-icon" type="button" title="Usuários e permissões" aria-label="Usuários e permissões"
            onClick={() => selectNavigation(adminNavigation)}><Users aria-hidden="true" /></button>}
          <button className="tool-icon" type="button" title="Ativos em manutenção" aria-label="Ativos em manutenção"
            onClick={() => { clearFilters(); selectNavigation({ status: 'IN_MAINTENANCE' }); }}><ClipboardCheck aria-hidden="true" /></button>
          <QuickMenu label={'Alertas de ativos: ' + alerts} trigger={<><Bell aria-hidden="true" />{alerts > 0 && <span className="alert-count" aria-hidden="true">{alerts}</span>}</>}>
            <p>Ativos que precisam de atenção</p>
            {alerts ? ['IN_MAINTENANCE', 'LOST'].filter(status => counts[status]).map(status => (
              <button key={status} className="with-icon" onClick={() => { clearFilters(); selectNavigation({ status }); }}>
                {statuses[status]}<strong className="quick-count">{counts[status]}</strong>
              </button>
            )) : <p>{equipment ? 'Nenhum ativo em manutenção ou extraviado.' : 'Dados do inventário indisponíveis.'}</p>}
          </QuickMenu>
          <QuickMenu label="Configurações da conta" trigger={<Settings aria-hidden="true" />}>
            <button className="with-icon" onClick={() => selectNavigation(settingsNavigation)}><Settings aria-hidden="true" />Configurações</button>
            <button className="with-icon" onClick={() => selectNavigation(profileNavigation)}><UserRound aria-hidden="true" />Meu perfil</button>
            <button className="with-icon" disabled={busy} onClick={logout}><LogOut aria-hidden="true" />Sair</button>
          </QuickMenu>
          <button className="tool-icon profile-shortcut" type="button" title={'Meu perfil · ' + user.username}
            aria-label={'Meu perfil: ' + user.username} onClick={() => selectNavigation(profileNavigation)}><Avatar user={user} /></button>
          <QuickMenu label="Atalhos de navegação" className="launcher" trigger={<Grid3X3 aria-hidden="true" />}>
            {[dashboardNavigation, geolocationNavigation, ...navigation.filter(item => item.view), profileNavigation,
              ...(isAdmin ? [adminNavigation] : [])].map(({ icon: Icon, ...item }) => (
              <button key={item.label} onClick={() => selectNavigation(item)}><Icon aria-hidden="true" />{item.label}</button>
            ))}
          </QuickMenu>
        </div>
      </header>
      <aside className="sidebar" id="inventory-menu" inert={!menuOpen}>
        <nav aria-label="Área de trabalho">
          <h2 className="nav-heading sidebar-label">Área de trabalho</h2>
          <button className="nav-item dashboard-nav" aria-pressed={namespace === 'dashboard'}
            onClick={() => selectNavigation(dashboardNavigation)}><LayoutDashboard aria-hidden="true" />Dashboard</button>
          <details className="menu-group" open>
            <summary><Boxes aria-hidden="true" />Inventário</summary>
            <div className="nav-filters">
              <button className="nav-item" aria-pressed={!namespace && !statusFilter && view === 'table'}
                onClick={() => selectNavigation({ view: 'table' })}>
                <Table2 aria-hidden="true" />Equipamentos<span className="nav-count">{equipment?.length ?? '—'}</span>
              </button>
              <button className="nav-item" aria-pressed={!namespace && !statusFilter && view === 'tree'}
                onClick={() => selectNavigation({ view: 'tree' })}><ListTree aria-hidden="true" />Hierarquia</button>
              <button className="nav-item" aria-pressed={namespace === 'geolocation'}
                onClick={() => selectNavigation(geolocationNavigation)}><MapPinned aria-hidden="true" />Geolocalização</button>
            </div>
          </details>
          {isAdmin && <details className="menu-group">
              <summary><ClipboardList aria-hidden="true" />Operações</summary>
              <div className="nav-filters">
                {operationalTabs.filter(item => item.group === 'Operações').map(item => (
                  <button key={item.table} className="nav-item" aria-pressed={schemaTab?.table === item.table}
                    onClick={() => selectNavigation(item)}><item.icon aria-hidden="true" />{item.label}</button>
                ))}
              </div>
            </details>}
          <div className="settings-nav">
            <button className="nav-item" aria-pressed={inSettings}
              onClick={() => selectNavigation(settingsNavigation)}><Settings aria-hidden="true" />Configurações</button>
            {isAdmin && <><button className="nav-item" aria-pressed={schemaTab?.namespace === 'audit'}
              onClick={() => selectNavigation(auditNavigation)}><ShieldCheck aria-hidden="true" />Auditoria</button>
            <button className="nav-item" aria-pressed={namespace === 'users'}
              onClick={() => selectNavigation(adminNavigation)}><Users aria-hidden="true" />Usuários e permissões</button></>}
          </div>
        </nav>
      </aside>

      <main className={'workspace-main' + (!namespace ? ' inventory-page' : '')}>
        {error && <div className="workspace-alert">
          <p role="alert">{error}</p>
          <button type="button" aria-label="Dispensar aviso" onClick={() => setError('')}>×</button>
        </div>}
        {inSettings && <>
          <header className="inventory-header"><h1>Configurações</h1></header>
          <nav className="settings-hub" aria-label="Seções de configurações">
            <button aria-pressed={!inMasterData && !inRfid && !inReference}
              onClick={() => selectNavigation(settingsStructure[0])}>Estrutura</button>
            {isAdmin && postgres && <button aria-pressed={inMasterData}
              onClick={() => selectNavigation(masterDataTabs[0])}>Cadastros</button>}
            {isAdmin && postgres && <button aria-pressed={inRfid} onClick={() => selectNavigation(rfidNavigation)}>RFID</button>}
            <button aria-pressed={inReference} onClick={() => selectNavigation(referenceNavigation)}>Referência do banco</button>
          </nav>
          <nav className="actions schema-tabs settings-tabs"
            aria-label={inRfid ? 'Seções de RFID' : inReference ? 'Esquemas de referência do banco' : inMasterData ? 'Cadastros' : 'Estrutura padrão'}>
            {(inRfid ? rfidTabs : inReference ? referenceTabs : inMasterData ? masterDataTabs : settingsStructure)
              .map(item => <button key={item.table ?? item.namespace}
              aria-pressed={item.table ? schemaTab?.table === item.table : namespace === item.namespace}
              onClick={() => selectNavigation(item)}>{item.label}</button>)}
          </nav>
        </>}
        {namespace === 'dashboard' ? <Dashboard equipment={equipment} counts={counts} categories={categories}
          manufacturers={manufacturers} error={loadFailed} onRetry={load} onOpen={openDetails}
          onCategory={category => { clearFilters(); setCategoryFilter(category); selectNavigation({ view: 'table' }); }}
          onInventory={status => { clearFilters(); selectNavigation({ status }); }} />
          : namespace === 'geolocation' ? <Suspense fallback={<p role="status">Carregando mapa…</p>}>
            <GeolocationPage api={accountApi} equipment={equipment} canEdit={canEdit} />
          </Suspense>
          : namespace === 'profile' ? <ProfilePage api={accountApi} user={user} onUpdate={onUserUpdate} />
          : namespace === 'users' && isAdmin ? <UsersPage api={accountApi} user={user} />
          : catalogKind ? <CatalogPage key={catalogKind} kind={catalogKind}
            entries={catalog} onChange={setCatalog} api={accountApi} canEdit={canEdit && equipment !== null} />
          : namespaces[namespace] ? <SchemaReference key={schemaTab?.table ?? namespace} namespace={namespace}
            initialTable={schemaTab?.table} title={schemaTab?.label}
            api={accountApi} isAdmin={isAdmin && postgres} inSettings={inSettings} onChange={load} /> : <>
          <header className="inventory-header inventory-titlebar">
            <h1 id="listing-title">{statusFilter ? statuses[statusFilter] : 'Todos os equipamentos'}</h1>
            <div className="actions">
              {equipment && <CsvTransfer filename="equipamentos" fields={equipmentCsvFields}
                getRows={() => equipment} importRows={canEdit ? importEquipmentCsv : undefined} />}
              {canEdit && <button className="primary with-icon" disabled={busy || equipment === null}
                onClick={() => openForm()}><Plus aria-hidden="true" />Novo equipamento</button>}
            </div>
          </header>

          <section className="listing" aria-labelledby="listing-title">
            <div className="inventory-toolbar">
              <div className="inventory-toolbar-row">
                <button type="button" disabled={!hasFilters || busy} onClick={clearFilters}>Limpar filtros</button>
                <div className="actions view-switch" role="group" aria-label="Visualização do inventário">
                  <button className="with-icon" aria-pressed={view === 'tree'} onClick={() => setView('tree')}><ListTree aria-hidden="true" />Hierarquia</button>
                  <button className="with-icon" aria-pressed={view === 'table'} onClick={() => setView('table')}><Table2 aria-hidden="true" />Tabela</button>
                </div>
              </div>
              <div className="inventory-filters" role="group" aria-label="Filtros do inventário">
                {[['Equipamento', filters.search], ['Categoria', filters.category], ['Fabricante', filters.manufacturer],
                  ['Ativo pai', filters.parent], ['Localização', filters.location], ['Veículo', filters.vehicle],
                  ['Situação', filters.status]]
                  .map(([label, control]) => <div key={label} className="reference-field"><span>{label}</span>{control}</div>)}
              </div>
            </div>
            {view === 'table' && canEdit && selectedRows.length > 0 && <div className="actions inventory-selection">
              <span role="status">{selectedRows.length} {selectedRows.length === 1 ? 'selecionado' : 'selecionados'}</span>
              <button type="button" className="remove" disabled={busy}
                onClick={() => remove(selectedRows)}>Remover selecionados</button>
              <button type="button" disabled={busy} onClick={() => setSelectedIds(new Set())}>Limpar seleção</button>
            </div>}
            {equipment === null && (loadFailed
              ? <p className="list-state"><button onClick={load}>Tentar novamente</button></p>
              : <p className="list-state" role="status">Carregando equipamentos…</p>)}
            {results?.length === 0 && view === 'tree' && <div className="list-state">
              <p>{hasFilters ? 'Nenhum resultado para os filtros.' : 'Nenhum equipamento cadastrado.'}</p>
            </div>}
          {results?.length > 0 && view === 'tree' && (
            <AssetTree key={JSON.stringify([query, statusFilter, activeCategory, activeManufacturer, columnFilters])} equipment={equipment} results={results}
              equipmentById={equipmentById} catalog={catalog} hierarchy={hierarchy} busy={busy} onOpen={openDetails}
              onEdit={canEdit ? openForm : null} onAddChild={id => openForm(null, id)}
              onAddAsset={canEdit ? context => openForm(null, null, context) : null} />
          )}
          {results && view === 'table' && (
              <div className="table-wrap">
                <table className="inventory-table">
                  <thead>
                  <tr><th><span className="inventory-patrimony">
                    {canEdit && <input type="checkbox" aria-label="Selecionar todos os equipamentos visíveis"
                      checked={allSelected} disabled={busy || !results.length}
                      ref={input => { if (input) input.indeterminate = selectedRows.length > 0 && !allSelected; }}
                      onChange={event => toggleSelection(results.map(item => item.id), event.target.checked)} />}
                    Patrimônio
                  </span></th><th>Equipamento</th><th>Categoria</th><th>Fabricante</th><th>Ativo pai</th>
                    <th>Localização</th><th>Veículo</th><th>Situação</th><th>Ações</th></tr>
                  </thead>
                  <tbody>
                    {results.length === 0 && <tr><td colSpan={9} className="table-empty">
                      {hasFilters ? 'Nenhum resultado para os filtros.' : 'Nenhum equipamento cadastrado.'}
                    </td></tr>}
                    {results.map(item => (
                      <tr key={item.id} className={selectedIds.has(item.id) ? 'inventory-row-selected' : undefined}>
                        <td><div className="inventory-patrimony">
                          {canEdit && <input type="checkbox" aria-label={'Selecionar ' + item.asset_tag}
                            checked={selectedIds.has(item.id)} disabled={busy}
                            onChange={event => toggleSelection([item.id], event.target.checked)} />}
                          <code>{item.asset_tag}</code>
                        </div></td>
                        <td><AssetName item={item} onOpen={openDetails} /></td>
                        <td>{item.category || '—'}</td>
                        <td>{item.manufacturer || '—'}</td>
                      <td>{equipmentById.get(item.parent_id)?.name || '—'}</td>
                        <td>{locationLabel(item) || '—'}</td>
                        <td>{catalogById.get(item.vehicle_id)?.plate || '—'}</td>
                        <td><span className="status" data-status={item.status}>{statuses[item.status]}</span></td>
                        <td>{canEdit && <div className="actions">
                          <button disabled={busy} aria-label={'Editar ' + item.name} onClick={() => openForm(item)}>Editar</button>
                          <button className="remove" disabled={busy} aria-label={'Remover ' + item.name}
                            onClick={() => remove([item])}>Remover</button>
                        </div>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {results && <footer className="inventory-results" aria-live="polite">
              {results.length} de {equipment.length} {equipment.length === 1 ? 'equipamento' : 'equipamentos'}
            </footer>}
          </section>

        </>}
      </main>
      <dialog className="asset-drawer" ref={formPanel} aria-labelledby="asset-drawer-title"
        onClose={() => setDetailsId(null)} onCancel={event => {
        if (busy) event.preventDefault();
      }}>
        <header className="drawer-header">
          <h2 id="asset-drawer-title">{detail?.name ?? (editing === null ? 'Novo equipamento' : 'Editar equipamento')}</h2>
          <button type="button" ref={drawerClose} disabled={busy} onClick={() => formPanel.current.close()}>Fechar</button>
        </header>
        <div className="drawer-body">
          {detail ? <AssetDetails item={detail} parent={equipmentById.get(detail.parent_id)} catalogById={catalogById}
            details={assetDetails?.data} detailsUnavailable={assetDetails?.unavailable}
            children={equipment.filter(item => item.parent_id === detail.id)} onOpen={openDetails} onEdit={canEdit ? openForm : null} /> : <>
          {formError && <p className="error" role="alert">{formError}</p>}
          {folderLabel && <p className="asset-folder-context">Pasta: <strong>{folderLabel}</strong></p>}
          <form onSubmit={save}>
            <fieldset disabled={busy || equipment === null}>
              <label>Código patrimonial
                <input ref={codeInput} required maxLength={60} value={form.asset_tag}
                  onChange={event => setForm({ ...form, asset_tag: event.target.value })} />
              </label>
              <label>Nome
                <input required maxLength={120} value={form.name}
                  onChange={event => setForm({ ...form, name: event.target.value })} />
              </label>
              {renderTextField(textFields[0])}
              <div className="reference-field"><span>Localização</span>
                <SearchSelect label="Localização" value={form.site_id} emptyLabel="Sem localização"
                  onChange={siteId => {
                    if (siteId === form.site_id) return;
                    setFolderLabel('');
                    setForm(previous => ({ ...previous, site_id: siteId, vehicle_id: null, zone_id: null, organization_id: null }));
                  }}
                  options={catalog.filter(item => item.kind === 'site' || (postgres && item.kind === 'location')).map(item => ({
                    value: item.id, label: [catalogById.get(item.parent_id)?.name, item.name].filter(Boolean).join(' / '),
                  }))} />
              </div>
              <div className="reference-field"><span>Veículo</span>
                <SearchSelect label="Veículo" value={form.vehicle_id} emptyLabel="Sem veículo" disabled={!form.site_id}
                  onChange={vehicleId => {
                    if (vehicleId !== form.vehicle_id) setFolderLabel('');
                    setForm(previous => ({ ...previous, vehicle_id: vehicleId }));
                  }}
                  options={catalog.filter(item => item.kind === 'vehicle' && item.parent_id === form.site_id)
                    .map(item => ({ value: item.id, label: item.plate + ' · ' + item.name }))} />
              </div>
              {textFields.slice(1).map(renderTextField)}
              <div className="reference-field"><span>Ativo pai</span>
                <SearchSelect label="Ativo pai" value={form.parent_id} emptyLabel="Nenhum · nível principal"
                  onChange={parentId => setForm(previous => ({ ...previous, parent_id: parentId }))}
                  options={(availableParents ?? []).map(item => ({ value: item.id, label: item.name + ' · ' + item.asset_tag }))} />
              </div>
              <label>Situação
                <select value={form.status} onChange={event => setForm({ ...form, status: event.target.value })}>
                  {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <div className="actions">
                <button className="primary" type="submit">{editing === null ? 'Cadastrar' : 'Salvar'}</button>
                <button type="button" onClick={() => formPanel.current.close()}>Cancelar</button>
              </div>
            </fieldset>
          </form>
          </>}
        </div>
      </dialog>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<App />);
