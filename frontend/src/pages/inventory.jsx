import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import {
  Bell, Boxes, ChevronDown, ClipboardCheck, ClipboardList, Grid3X3, LayoutDashboard, ListTree,
  LogOut, MapPinned, Plus, Settings, ShieldCheck, Table2, UserRound, Users,
} from 'lucide-react';
import { namespaces } from '../schema.js';
import { Avatar, ProfilePage, UsersPage } from './users.jsx';
import { CatalogPage, catalogTypes } from './catalog.jsx';
import CsvTransfer from '../components/csv-transfer.jsx';
import SearchSelect, { searchKey } from '../components/search-select.jsx';
import { apiRequest, request } from '../api.js';
import { EdpLogo } from '../components/edp-logo.jsx';
import {
  dashboardNavigation, geolocationNavigation, structureTabs, localStructureTabs, operationalTabs,
  rfidTabs, rfidNavigation, referenceTabs, referenceNavigation, auditNavigation, masterDataTabs,
  navigation, profileNavigation, adminNavigation, settingsNavigation, QuickMenu, NavigationSearch,
} from '../navigation.jsx';
import { SchemaReference } from './schema-reference.jsx';
import { Dashboard } from './dashboard.jsx';
import { statuses, emptyForm, equipmentCsvFields, ancestorIds, fieldOptions } from '../equipment.js';
import { AssetName, AssetDetails, AssetTree } from '../components/assets.jsx';

const GeolocationPage = lazy(() => import('./geolocation.jsx'));

export function Inventory({ user, onSessionEnd, onUserUpdate }) {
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
