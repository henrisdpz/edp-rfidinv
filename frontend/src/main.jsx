import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Archive, Bell, Box, Boxes, ChevronDown, ChevronRight, ClipboardCheck, ClipboardList, Database, Folder, Grid3X3, LayoutDashboard, ListTree, LogOut, MapPinned, PackageCheck, Pencil, Plus, Radio, Search, Settings, ShieldCheck, Table2, TriangleAlert, UserRound, Users, Wrench } from 'lucide-react';
import '@fontsource/mulish/latin-400.css';
import '@fontsource/mulish/latin-600.css';
import '@fontsource/mulish/latin-700.css';
import { namespaces, tables } from './schema.js';
import edpLogo from './edp-logo.png';
import { Avatar, ProfilePage, UsersPage } from './users.jsx';
import { CatalogPage, catalogTypes } from './catalog.jsx';
import SchemaRecords from './schema-records.jsx';
import CsvTransfer from './csv-transfer.jsx';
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
const catalogTabs = Object.entries(catalogTypes).map(([namespace, { title, icon }]) =>
  ({ namespace, label: title, icon, group: 'Configurações' }));
const operationalTabs = [
  { namespace: 'core', table: 'core.organization', label: 'Organizações', group: 'Configurações', icon: Database },
  { namespace: 'core', table: 'core.supplier', label: 'Fornecedores', group: 'Configurações', icon: Database },
  { namespace: 'core', table: 'core.equipment_category', label: 'Categorias', group: 'Configurações', icon: Boxes },
  { namespace: 'core', table: 'core.equipment_model', label: 'Modelos de equipamentos', group: 'Configurações', icon: Box },
  { namespace: 'core', table: 'core.location_zone', label: 'Zonas das sedes', group: 'Configurações', icon: MapPinned },
  { namespace: 'core', table: 'core.location', label: 'Detalhes de locais e sedes', group: 'Configurações', icon: MapPinned },
  { namespace: 'core', table: 'core.vehicle', label: 'Detalhes da frota', group: 'Configurações', icon: Database },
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
const navigation = [
  dashboardNavigation,
  geolocationNavigation,
  { label: 'Todos os equipamentos', group: 'Inventário', icon: Boxes },
  { label: 'Hierarquia', group: 'Inventário', icon: ListTree, view: 'tree' },
  { label: 'Tabela', group: 'Inventário', icon: Table2, view: 'table' },
  ...catalogTabs,
  ...Object.entries(statuses).map(([status, label]) => ({ label, group: 'Por situação', icon: statusIcons[status], status })),
  referenceNavigation,
  ...referenceTabs,
];

function searchKey(value) {
  return value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR').trim();
}

const profileNavigation = { label: 'Meu perfil', group: 'Configurações', icon: UserRound, namespace: 'profile' };
const adminNavigation = { label: 'Usuários e permissões', group: 'Configurações', icon: Users, namespace: 'users' };
const settingsNavigation = { label: 'Configurações', group: 'Configurações', icon: Settings,
  namespace: catalogTabs[0].namespace };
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

function NavigationSearch({ onSelect, isAdmin }) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(false);
  const input = useRef(null);
  const term = searchKey(query);
  const options = [...navigation, settingsNavigation, profileNavigation,
    ...(isAdmin ? [adminNavigation, rfidNavigation, ...operationalTabs.filter(item => item !== auditNavigation)] : [])];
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
          <li key={item.label}>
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
  const response = await fetch('/api' + path, options);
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

function SchemaReference({ namespace, initialTable, title, api, isAdmin, inSettings }) {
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
        {tab === 'records' && hasRecords ? <SchemaRecords key={selected} identifier={selected} api={api} />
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
  return <button className="asset-name" type="button" onClick={() => onOpen(item)}><Box aria-hidden="true" />{item.name}</button>;
}

function Dashboard({ equipment, counts, categories, manufacturers, onInventory, onOpen, onRetry, error }) {
  const total = equipment?.length ?? 0;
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
          </dl>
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
    if (item[field]) options.set(searchKey(item[field]), item[field]);
  }
  return Array.from(options, ([key, label]) => ({ key, label })).sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
}

function AssetDetails({ item, parent, children, catalogById, onOpen, onEdit }) {
  const site = catalogById.get(item.site_id);
  const vehicle = catalogById.get(item.vehicle_id);
  return (
    <div className="asset-record">
      <dl className="asset-specs">
        <div><dt>Patrimônio</dt><dd>{item.asset_tag}</dd></div>
        <div><dt>Local</dt><dd>{item.location || 'Sem local informado'}</dd></div>
        <div><dt>Localização</dt><dd>{catalogById.get(site?.parent_id)?.name || '—'}</dd></div>
        <div><dt>Sede</dt><dd>{site?.name || '—'}</dd></div>
        <div><dt>Veículo</dt><dd>{vehicle ? vehicle.name + ' · ' + vehicle.plate : '—'}</dd></div>
        <div><dt>Situação</dt><dd>{statuses[item.status]}</dd></div>
        <div><dt>Categoria</dt><dd>{item.category || 'Sem categoria'}</dd></div>
        <div><dt>Fabricante</dt><dd>{item.manufacturer || 'Sem fabricante'}</dd></div>
      </dl>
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

function AssetTree({ equipment, results, equipmentById, catalog, busy, onOpen, onEdit, onAddChild }) {
  const [collapsed, setCollapsed] = useState(new Set());
  const matches = new Set(results.map(item => item.id));
  const visible = new Set(matches);
  if (results.length !== equipment.length) {
    for (const item of results) {
      for (const id of ancestorIds(item, equipmentById)) visible.add(id);
    }
  }
  const childrenByParent = new Map();
  for (const item of equipment) {
    if (!visible.has(item.id)) continue;
    const parent = visible.has(item.parent_id) && equipmentById.get(item.parent_id)?.site_id === item.site_id
      ? item.parent_id : 'site-' + (item.site_id ?? 'none');
    if (!childrenByParent.has(parent)) childrenByParent.set(parent, []);
    childrenByParent.get(parent).push(item);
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
                      <Folder aria-hidden="true" />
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
  const renderSite = site => <details key={site.id} className="site-folder" open>
    <summary className="with-icon"><Folder aria-hidden="true" />{site.name}</summary>
    {renderBranch('site-' + site.id)}
  </details>;
  return <div className="asset-tree" aria-label="Hierarquia de ativos">
    {locations.map(location => {
      const locationSites = sites.filter(site => site.parent_id === location.id);
      if (!locationSites.length) return null;
      return <details className="site-folder" key={location.id} open>
        <summary className="with-icon"><Folder aria-hidden="true" />{location.name}</summary>
        {locationSites.map(renderSite)}
      </details>;
    })}
    {sites.filter(site => !locationIds.has(site.parent_id)).map(renderSite)}
    {childrenByParent.has('site-none') && <details className="site-folder" open>
      <summary className="with-icon"><Folder aria-hidden="true" />Ativos sem sede</summary>
      {renderBranch('site-none')}
    </details>}
  </div>;
}

function Inventory({ user, onSessionEnd, onUserUpdate }) {
  const [equipment, setEquipment] = useState(null);
  const [catalog, setCatalog] = useState([]);
  const [form, setForm] = useState(emptyForm);
  const [editing, setEditing] = useState(null);
  const [detailsId, setDetailsId] = useState(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [manufacturerFilter, setManufacturerFilter] = useState('');
  const [namespace, setNamespace] = useState('dashboard');
  const [schemaTab, setSchemaTab] = useState(null);
  const [view, setView] = useState('table');
  const [menuOpen, setMenuOpen] = useState(() => !window.matchMedia('(max-width: 680px)').matches);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const formPanel = useRef(null);
  const codeInput = useRef(null);
  const drawerClose = useRef(null);
  const isAdmin = user.role === 'admin';
  const canEdit = user.role !== 'viewer';
  const catalogKind = Object.hasOwn(catalogTypes, namespace) ? namespace : null;
  const inReference = schemaTab?.group === 'Referência do banco';
  const inRfid = schemaTab?.group === 'RFID';
  const inSettings = Boolean(catalogKind || inReference || inRfid || schemaTab?.group === 'Configurações');

  function openForm(item = null, parentId = null) {
    setDetailsId(null);
    setEditing(item?.id ?? null);
    const parent = equipment?.find(asset => asset.id === parentId);
    setForm(item
      ? { asset_tag: item.asset_tag, name: item.name, location: item.location, status: item.status,
          parent_id: item.parent_id, category: item.category ?? '', manufacturer: item.manufacturer ?? '',
          site_id: item.site_id ?? null, vehicle_id: item.vehicle_id ?? null }
      : { ...emptyForm, parent_id: parentId, site_id: parent?.site_id ?? null, vehicle_id: parent?.vehicle_id ?? null });
    setFormError('');
    if (!formPanel.current.open) formPanel.current.showModal();
    codeInput.current?.focus();
  }

  function openDetails(item) {
    setDetailsId(item.id);
    if (!formPanel.current.open) formPanel.current.showModal();
  }

  useEffect(() => {
    if (formPanel.current.open) {
      (detailsId === null ? codeInput.current : drawerClose.current)?.focus();
    }
  }, [detailsId, editing]);

  function selectNavigation(destination) {
    setNamespace(destination.namespace || '');
    setSchemaTab(destination.table || destination.group === 'Referência do banco' ? destination : null);
    setStatusFilter(destination.status || '');
    if (destination.view) setView(destination.view);
  }

  function clearFilters() {
    setSearch('');
    setStatusFilter('');
    setCategoryFilter('');
    setManufacturerFilter('');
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
    try {
      const [assets, entries] = await Promise.all([request(), apiRequest('/catalog')]);
      setEquipment(assets);
      setCatalog(entries);
    } catch (failure) {
      if (failure.status === 401) onSessionEnd();
      else setError('Não foi possível carregar o inventário. Verifique se a API está em execução.');
    }
  }

  useEffect(() => { load(); }, []);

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

  async function remove(item) {
    const hasChildren = equipment.some(asset => asset.parent_id === item.id);
    const notice = hasChildren ? ' Os filhos diretos passarão ao nível principal.' : '';
    if (!window.confirm('Remover “' + item.name + '” do inventário?' + notice)) return;
    setBusy(true);
    setError('');
    try {
      await request('/' + item.id, { method: 'DELETE' });
      setEquipment(items => items.filter(previous => previous.id !== item.id)
        .map(previous => previous.parent_id === item.id ? { ...previous, parent_id: null } : previous));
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
  const hasFilters = Boolean(query || statusFilter || activeCategory || activeManufacturer);
  const catalogById = new Map(catalog.map(entry => [entry.id, entry]));
  const results = equipment?.filter(item => (!statusFilter || item.status === statusFilter) &&
    (!activeCategory || searchKey(item.category ?? '') === activeCategory) &&
    (!activeManufacturer || searchKey(item.manufacturer ?? '') === activeManufacturer) &&
    [item.name, item.asset_tag, item.location, catalogById.get(item.site_id)?.name,
      catalogById.get(catalogById.get(item.site_id)?.parent_id)?.name,
      catalogById.get(item.vehicle_id)?.name, catalogById.get(item.vehicle_id)?.plate]
      .some(value => searchKey(value ?? '').includes(query)));
  const equipmentById = new Map(equipment?.map(item => [item.id, item]));
  const detail = equipmentById.get(detailsId);
  const alerts = (counts.IN_MAINTENANCE ?? 0) + (counts.LOST ?? 0);
  const availableParents = equipment?.filter(item => item.id !== editing &&
    (editing === null || !ancestorIds(item, equipmentById).has(editing)));
  const filters = {
    search: <input type="search" aria-label="Buscar equipamento" placeholder="Nome, código ou local"
      value={search} onChange={event => setSearch(event.target.value)} />,
    category: <select aria-label="Filtrar por categoria" value={activeCategory} onChange={event => setCategoryFilter(event.target.value)}>
      <option value="">Todas</option>
      {categories.map(option => <option key={option.key} value={option.key}>{option.label}</option>)}
    </select>,
    manufacturer: <select aria-label="Filtrar por fabricante" value={activeManufacturer} onChange={event => setManufacturerFilter(event.target.value)}>
      <option value="">Todos</option>
      {manufacturers.map(option => <option key={option.key} value={option.key}>{option.label}</option>)}
    </select>,
    status: <select aria-label="Filtrar por situação" value={statusFilter} onChange={event => setStatusFilter(event.target.value)}>
      <option value="">Todas</option>
      {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
    </select>,
  };

  return (
    <div className={'workspace' + (menuOpen ? '' : ' menu-closed')}>
      <header className="topbar">
        <div className="identity">
          <button className="menu-toggle" type="button" aria-expanded={menuOpen} aria-controls="inventory-menu"
            aria-label={menuOpen ? 'Recolher menu lateral' : 'Abrir menu lateral'} onClick={() => setMenuOpen(!menuOpen)}>
            <span aria-hidden="true" />
          </button>
          <EdpLogo />
          <span>Inventário</span>
        </div>
        <NavigationSearch onSelect={selectNavigation} isAdmin={isAdmin} />
        <div className="topbar-tools">
          <QuickMenu label="Área EDP" className="workspace-picker" trigger={<><span>EDP</span><ChevronDown aria-hidden="true" /></>}>
            <button className="with-icon" onClick={() => selectNavigation(dashboardNavigation)}><LayoutDashboard aria-hidden="true" />Dashboard</button>
            <button className="with-icon" onClick={() => selectNavigation({})}><Boxes aria-hidden="true" />Inventário</button>
          </QuickMenu>
          {canEdit && <button className="primary tool-icon" type="button" title="Novo equipamento" aria-label="Novo equipamento"
            disabled={busy || equipment === null} onClick={() => openForm()}><Plus aria-hidden="true" /></button>}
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
        {error && <p className="error" role="alert">{error}</p>}
        {inSettings && <>
          <header className="inventory-header"><h1>Configurações</h1></header>
          <nav className="actions schema-tabs settings-tabs" aria-label="Seções de configurações">
            {[...catalogTabs, ...(isAdmin ? operationalTabs.filter(item => item.group === 'Configurações') : [])]
              .map(item => <button key={item.table ?? item.namespace}
                aria-pressed={item.table ? schemaTab?.table === item.table : catalogKind === item.namespace}
                onClick={() => selectNavigation(item)}>{item.label}</button>)}
            {isAdmin && <button aria-pressed={inRfid} onClick={() => selectNavigation(rfidNavigation)}>RFID</button>}
            <button aria-pressed={inReference} onClick={() => selectNavigation(referenceNavigation)}>Referência do banco</button>
          </nav>
          {(inRfid || inReference) && <nav className="actions schema-tabs settings-tabs"
            aria-label={inRfid ? 'Seções de RFID' : 'Esquemas de referência do banco'}>
            {(inRfid ? rfidTabs : referenceTabs).map(item => <button key={item.table ?? item.namespace}
              aria-pressed={inRfid ? schemaTab.table === item.table : namespace === item.namespace}
              onClick={() => selectNavigation(item)}>{item.label}</button>)}
          </nav>}
        </>}
        {namespace === 'dashboard' ? <Dashboard equipment={equipment} counts={counts} categories={categories}
          manufacturers={manufacturers} error={error} onRetry={load} onOpen={openDetails}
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
            api={accountApi} isAdmin={isAdmin} inSettings={inSettings} /> : <>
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
              {view === 'tree' && <div className="inventory-filters" role="group" aria-label="Filtros da hierarquia">
                {filters.search}<label>Categoria{filters.category}</label>
                <label>Fabricante{filters.manufacturer}</label><label>Situação{filters.status}</label>
              </div>}
              {hasFilters && <button type="button" onClick={clearFilters}>Limpar filtros</button>}
              <div className="actions view-switch" role="group" aria-label="Visualização do inventário">
                <button className="with-icon" aria-pressed={view === 'tree'} onClick={() => setView('tree')}><ListTree aria-hidden="true" />Hierarquia</button>
                <button className="with-icon" aria-pressed={view === 'table'} onClick={() => setView('table')}><Table2 aria-hidden="true" />Tabela</button>
              </div>
            </div>
            {equipment === null && (error
              ? <p className="list-state"><button onClick={load}>Tentar novamente</button></p>
              : <p className="list-state" role="status">Carregando equipamentos…</p>)}
            {results?.length === 0 && view === 'tree' && <div className="list-state">
              <p>{hasFilters ? 'Nenhum resultado para os filtros.' : 'Nenhum equipamento cadastrado.'}</p>
            </div>}
          {results?.length > 0 && view === 'tree' && (
            <AssetTree key={JSON.stringify([query, statusFilter, activeCategory, activeManufacturer])} equipment={equipment} results={results}
              equipmentById={equipmentById} catalog={catalog} busy={busy} onOpen={openDetails}
              onEdit={canEdit ? openForm : null} onAddChild={id => openForm(null, id)} />
          )}
          {results && view === 'table' && (
              <div className="table-wrap">
                <table className="inventory-table">
                  <thead>
                  <tr><th>Patrimônio</th><th>Equipamento{filters.search}</th><th>Categoria{filters.category}</th>
                    <th>Fabricante{filters.manufacturer}</th><th>Ativo pai</th><th>Sede / Local</th><th>Veículo</th>
                    <th>Situação{filters.status}</th>{canEdit && <th>Ações</th>}</tr>
                  </thead>
                  <tbody>
                    {results.length === 0 && <tr><td colSpan={canEdit ? 9 : 8} className="table-empty">
                      {hasFilters ? 'Nenhum resultado para os filtros.' : 'Nenhum equipamento cadastrado.'}
                    </td></tr>}
                    {results.map(item => (
                      <tr key={item.id}>
                        <td><code>{item.asset_tag}</code></td>
                        <td><AssetName item={item} onOpen={openDetails} /></td>
                        <td>{item.category || '—'}</td>
                        <td>{item.manufacturer || '—'}</td>
                      <td>{equipmentById.get(item.parent_id)?.name || '—'}</td>
                        <td>{catalogById.get(item.site_id)?.name || item.location || '—'}</td>
                        <td>{catalogById.get(item.vehicle_id)?.plate || '—'}</td>
                        <td><span className="status" data-status={item.status}>{statuses[item.status]}</span></td>
                        {canEdit && <td><div className="actions">
                          <button disabled={busy} aria-label={'Editar ' + item.name} onClick={() => openForm(item)}>Editar</button>
                          <button className="remove" disabled={busy} aria-label={'Remover ' + item.name}
                            onClick={() => remove(item)}>Remover</button>
                        </div></td>}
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
      <dialog className="asset-drawer" ref={formPanel} aria-labelledby="asset-drawer-title" onCancel={event => {
        if (busy) event.preventDefault();
      }}>
        <header className="drawer-header">
          <h2 id="asset-drawer-title">{detail?.name ?? (editing === null ? 'Novo equipamento' : 'Editar equipamento')}</h2>
          <button type="button" ref={drawerClose} disabled={busy} onClick={() => formPanel.current.close()}>Fechar</button>
        </header>
        <div className="drawer-body">
          {detail ? <AssetDetails item={detail} parent={equipmentById.get(detail.parent_id)} catalogById={catalogById}
            children={equipment.filter(item => item.parent_id === detail.id)} onOpen={openDetails} onEdit={canEdit ? openForm : null} /> : <>
          {formError && <p className="error" role="alert">{formError}</p>}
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
              <label>Local
                <input maxLength={120} value={form.location}
                  onChange={event => setForm({ ...form, location: event.target.value })} />
              </label>
              <label>Sede
                <select value={form.site_id ?? ''} onChange={event => setForm({
                  ...form, site_id: event.target.value ? Number(event.target.value) : null, vehicle_id: null,
                })}>
                  <option value="">Sem sede</option>
                  {catalog.filter(item => item.kind === 'site').map(item => (
                    <option key={item.id} value={item.id}>{[catalogById.get(item.parent_id)?.name, item.name].filter(Boolean).join(' / ')}</option>
                  ))}
                </select>
              </label>
              <label>Veículo
                <select disabled={!form.site_id} value={form.vehicle_id ?? ''} onChange={event => setForm({
                  ...form, vehicle_id: event.target.value ? Number(event.target.value) : null,
                })}>
                  <option value="">Sem veículo</option>
                  {catalog.filter(item => item.kind === 'vehicle' && item.parent_id === form.site_id).map(item => (
                    <option key={item.id} value={item.id}>{item.plate} · {item.name}</option>
                  ))}
                </select>
              </label>
              <label>Categoria
                <input list="asset-categories" maxLength={120} value={form.category}
                  onChange={event => setForm({ ...form, category: event.target.value })} />
                <datalist id="asset-categories">{categories.map(option => <option key={option.key} value={option.label} />)}</datalist>
              </label>
              <label>Fabricante
                <input list="asset-manufacturers" maxLength={120} value={form.manufacturer}
                  onChange={event => setForm({ ...form, manufacturer: event.target.value })} />
                <datalist id="asset-manufacturers">{manufacturers.map(option => <option key={option.key} value={option.label} />)}</datalist>
              </label>
              <label>Ativo pai
                <select value={form.parent_id ?? ''} onChange={event => setForm({
                  ...form, parent_id: event.target.value ? Number(event.target.value) : null,
                })}>
                  <option value="">Nenhum · nível principal</option>
                  {availableParents?.map(item => (
                    <option key={item.id} value={item.id}>{item.name} · {item.asset_tag}</option>
                  ))}
                </select>
              </label>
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
