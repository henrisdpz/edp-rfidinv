import { searchKey } from './components/search-select.jsx';

export const statuses = {
  IN_STOCK: 'Em estoque',
  ASSIGNED: 'Alocado',
  IN_TRANSIT: 'Em trânsito',
  IN_MAINTENANCE: 'Em manutenção',
  LOANED: 'Emprestado',
  QUARANTINE: 'Em quarentena',
  LOST: 'Extraviado',
  DISCARDED: 'Descartado',
};

export const emptyForm = { asset_tag: '', name: '', location: '', category: '', manufacturer: '', status: 'IN_STOCK',
  parent_id: null, site_id: null, vehicle_id: null };
export const equipmentCsvFields = [
  { name: 'id', readOnly: true },
  { name: 'asset_tag', required: true }, { name: 'name', required: true },
  { name: 'location' }, { name: 'category' }, { name: 'manufacturer' },
  { name: 'status', choices: Object.keys(statuses) },
  ...['parent_id', 'site_id', 'vehicle_id'].map(name => ({ name, type: 'number' })),
];

export function ancestorIds(item, equipmentById) {
  const ancestors = new Set();
  let parent = equipmentById.get(item.parent_id);
  while (parent && !ancestors.has(parent.id)) {
    ancestors.add(parent.id);
    parent = equipmentById.get(parent.parent_id);
  }
  return ancestors;
}

// Build the child index once instead of walking every candidate's ancestors.
export function parentOptions(items, editing) {
  if (editing == null) return items;
  const children = new Map();
  for (const item of items) {
    if (item.parent_id == null) continue;
    if (!children.has(item.parent_id)) children.set(item.parent_id, []);
    children.get(item.parent_id).push(item.id);
  }
  const excluded = new Set([editing]);
  for (const id of excluded) {
    for (const child of children.get(id) ?? []) excluded.add(child);
  }
  return items.filter(item => !excluded.has(item.id));
}

export function groupedOptions(groups = []) {
  const labels = new Map();
  for (const { label, n } of groups) {
    const key = searchKey(label);
    if (key) labels.set(key, { key, label, count: (labels.get(key)?.count ?? 0) + n });
  }
  return [...labels.values()].sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
}

export function linkOptions(summary, catalog) {
  const options = { parent: new Map(), vehicle: new Map(), location: new Map() };
  if (!summary) return options;
  for (const { ref, label } of summary.parent) options.parent.set(String(ref), label);
  for (const { ref } of summary.vehicle) {
    const vehicle = catalog.vehicles.get(ref);
    if (vehicle) options.vehicle.set(String(ref), [vehicle.plate, vehicle.name].filter(Boolean).join(' · '));
  }
  for (const { ref, label } of summary.location) {
    if (ref != null) options.location.set(String(ref), catalog.locations.get(ref)?.name || 'Sem localização');
    else if (label) options.location.set('text:' + searchKey(label), label);
  }
  return options;
}
