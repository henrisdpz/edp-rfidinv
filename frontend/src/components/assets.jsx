import { useState } from 'react';
import { Building2, CarFront, ChevronRight, Folder, Pencil, Plus, Settings } from 'lucide-react';
import { statuses, ancestorIds } from '../equipment.js';

export function AssetName({ item, onOpen }) {
  return <button className="asset-name" type="button" onClick={() => onOpen(item)}><Settings aria-hidden="true" />{item.name}</button>;
}

export function AssetDetails({ item, parent, children, catalogById, details, detailsUnavailable, onOpen, onEdit }) {
  const site = catalogById.locations.get(item.site_id);
  const vehicle = catalogById.vehicles.get(item.vehicle_id);
  return (
    <div className="asset-record">
      <dl className="asset-specs">
        <div><dt>Patrimônio</dt><dd>{item.asset_tag}</dd></div>
        <div><dt>Local</dt><dd>{item.location || 'Sem local informado'}</dd></div>
        <div><dt>Localização superior</dt><dd>{catalogById.locations.get(site?.parent_id)?.name || '—'}</dd></div>
        <div><dt>Localização</dt><dd>{site?.name || '—'}</dd></div>
        <div><dt>Veículo</dt><dd>{vehicle ? vehicle.name + ' · ' + vehicle.plate : '—'}</dd></div>
        <div><dt>Situação</dt><dd>{statuses[item.status]}</dd></div>
        {item.status === 'IN_STOCK' && details && <div><dt>Tempo em estoque</dt>
          <dd>{details.stock_days == null ? 'Sem data conhecida' : details.stock_days + (details.stock_days === 1 ? ' dia' : ' dias')}</dd>
        </div>}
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
      {detailsUnavailable && <p role="status">Dados técnicos e vínculos indisponíveis nesta sessão.</p>}
      {details?.description && <section><h3>Descrição</h3><p>{details.description}</p></section>}
      {details?.notes && <section><h3>Observações</h3><p>{details.notes}</p></section>}
      {!details && !detailsUnavailable && <p role="status">Carregando vínculos…</p>}
      {details && <>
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
      </>}
      {onEdit && <button className="primary with-icon" onClick={() => onEdit(item)}><Pencil aria-hidden="true" />Editar ativo</button>}
    </div>
  );
}

export function AssetTree({ equipment, results, equipmentById, catalog, hierarchy, busy, onOpen, onEdit, onAddChild, onAddAsset }) {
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
    const vehicle = vehicleById.get(placement.vehicle_id);
    return [
      { type: 'organization', id: placement.organization_id, label: placement.organization_name ?? 'Organização',
        context: { organization_id: placement.organization_id } },
      { type: 'location', id: placement.location_id, label: placement.location_name,
        context: { organization_id: placement.organization_id, site_id: placement.location_id } },
      { type: 'zone', id: placement.zone_id, label: placement.zone_name,
        context: { organization_id: placement.organization_id, site_id: placement.location_id, zone_id: placement.zone_id } },
      { type: 'vehicle', id: placement.vehicle_id, label: placement.vehicle_name || vehicle?.plate || 'Veículo',
        context: { organization_id: placement.organization_id, site_id: vehicle?.parent_id ?? placement.location_id,
          vehicle_id: placement.vehicle_id } },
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
