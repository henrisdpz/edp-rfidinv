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

export function fieldOptions(equipment, field) {
  const options = new Map();
  for (const item of equipment ?? []) {
    const key = searchKey(item[field]);
    if (key) options.set(key, item[field]);
  }
  return Array.from(options, ([key, label]) => ({ key, label })).sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
}
