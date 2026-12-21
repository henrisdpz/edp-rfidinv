import { useState } from 'react';
import { Building2, CarFront, ChevronRight, Folder, Plus, Settings } from 'lucide-react';
import { statuses, ancestorIds } from '../equipment.js';

function AssetName({ item, onOpen }) {
  return <button className="asset-name" type="button" onClick={() => onOpen(item)}><Settings aria-hidden="true" />{item.name}</button>;
}

export function AssetTree({ equipment, results, equipmentById, hierarchy, busy, onOpen, onEdit, onAddChild, onAddAsset }) {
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
  function levelsFor(placement) {
    return [
      { type: 'organization', id: placement.organization_id, label: placement.organization_name ?? 'Organização',
        context: { organization_id: placement.organization_id } },
      { type: 'location', id: placement.location_id, label: placement.location_name,
        context: { organization_id: placement.organization_id, site_id: placement.location_id } },
      { type: 'zone', id: placement.zone_id, label: placement.zone_name,
        context: { organization_id: placement.organization_id, site_id: placement.location_id, zone_id: placement.zone_id } },
      { type: 'vehicle', id: placement.vehicle_id, label: placement.vehicle_name || 'Veículo',
        context: { organization_id: placement.organization_id, site_id: placement.location_id,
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
    {childrenByParent.has('site-none') && <details className="site-folder" open>
      {folderSummary('Ativos sem localização', 'location', {})}
      <div className="site-folder-children">{renderBranch('site-none')}</div>
    </details>}
  </div>;
}
