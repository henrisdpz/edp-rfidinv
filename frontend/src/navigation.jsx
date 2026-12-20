import { useEffect, useRef, useState } from 'react';
import {
  Archive, Bell, Box, Boxes, ChevronRight, ClipboardList, Database, LayoutDashboard, ListTree,
  MapPinned, PackageCheck, Radio, Search, Settings, ShieldCheck, Table2, TriangleAlert, UserRound,
  Users, Wrench,
} from 'lucide-react';
import { namespaces } from './schema.js';
import { catalogTypes } from './pages/catalog.jsx';
import { searchKey } from './components/search-select.jsx';
import { statuses } from './equipment.js';

const statusIcons = { IN_STOCK: Archive, ASSIGNED: PackageCheck, IN_TRANSIT: MapPinned, IN_MAINTENANCE: Wrench,
  LOANED: Box, QUARANTINE: ShieldCheck, LOST: TriangleAlert, DISCARDED: Archive };
const schemaIcons = { core: Database, ops: ClipboardList, rfid: Radio, audit: ShieldCheck };
export const dashboardNavigation = { label: 'Dashboard', group: 'Visão geral', icon: LayoutDashboard, namespace: 'dashboard' };
export const stockNavigation = { label: 'Estoque', group: 'Inventário', icon: PackageCheck, namespace: 'stock' };
export const geolocationNavigation = { label: 'Geolocalização', group: 'Inventário', icon: MapPinned, namespace: 'geolocation' };
export const structureTabs = [
  { namespace: 'core', table: 'core.organization', label: 'Organizações', icon: Database },
  { namespace: 'core', table: 'core.location', label: 'Localizações', icon: MapPinned },
  { namespace: 'core', table: 'core.location_zone', label: 'Zonas', icon: MapPinned },
  { namespace: 'core', table: 'core.vehicle', label: 'Veículos', icon: Box },
  { namespace: 'core', table: 'core.equipment', label: 'Equipamentos', icon: Boxes },
].map(item => ({ ...item, group: 'Configurações' }));
export const localStructureTabs = Object.entries(catalogTypes).map(([namespace, { title: label, icon }]) =>
  ({ namespace, label, icon, group: 'Configurações' }));
export const operationalTabs = [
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
export const rfidTabs = operationalTabs.filter(item => item.group === 'RFID');
export const rfidNavigation = { ...rfidTabs[0], label: 'RFID' };
export const referenceTabs = Object.entries(namespaces).filter(([namespace]) => namespace !== 'audit')
  .map(([namespace, label]) => ({ namespace, label, group: 'Referência do banco', icon: schemaIcons[namespace] }));
export const referenceNavigation = { ...referenceTabs[0], label: 'Referência do banco' };
export const auditNavigation = operationalTabs.find(item => item.namespace === 'audit');
export const masterDataTabs = operationalTabs.filter(item => item.group === 'Configurações');
export const navigation = [
  dashboardNavigation,
  stockNavigation,
  geolocationNavigation,
  { label: 'Todos os equipamentos', group: 'Inventário', icon: Boxes },
  { label: 'Hierarquia', group: 'Inventário', icon: ListTree, view: 'tree' },
  { label: 'Tabela', group: 'Inventário', icon: Table2, view: 'table' },
  ...Object.entries(statuses).map(([status, label]) => ({ label, group: 'Por situação', icon: statusIcons[status], status })),
  referenceNavigation,
  ...referenceTabs,
];

export const profileNavigation = { label: 'Meu perfil', group: 'Configurações', icon: UserRound, namespace: 'profile' };
export const adminNavigation = { label: 'Usuários e permissões', group: 'Configurações', icon: Users, namespace: 'users' };
export const settingsNavigation = { label: 'Configurações', group: 'Configurações', icon: Settings,
  namespace: 'settings' };

export function QuickMenu({ label, trigger, children, className = '' }) {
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

export function NavigationSearch({ onSelect, isAdmin, postgres, settingsStructure }) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(false);
  const input = useRef(null);
  const term = searchKey(query);
  const options = [...navigation, settingsNavigation, ...settingsStructure, profileNavigation,
    ...(isAdmin ? [adminNavigation] : []),
    ...(isAdmin && postgres ? [rfidNavigation, ...operationalTabs.filter(item => item !== auditNavigation)] : [])];
  const results = options.filter(item => searchKey([item.label, item.group, item.namespace].join(' ')).includes(term));
  const expanded = active && Boolean(term);
  useEffect(() => {
    function focusSearch(event) {
      if (event.key !== '/' || event.altKey || event.ctrlKey || event.metaKey ||
          event.target.closest?.('input, textarea, select, [contenteditable], [role="textbox"]') ||
          document.querySelector('dialog[open], [aria-modal="true"]')) return;
      event.preventDefault();
      input.current.focus();
      input.current.select();
    }
    window.addEventListener('keydown', focusSearch);
    return () => window.removeEventListener('keydown', focusSearch);
  }, []);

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
      <kbd aria-hidden="true">/</kbd>
      <input ref={input} type="search" aria-label="Buscar no menu" placeholder="Buscar no menu" aria-keyshortcuts="/"
        aria-controls="navigation-results" value={query} onFocus={() => setActive(true)}
        onChange={event => { setQuery(event.target.value); setActive(true); }}
        onKeyDown={event => {
          if (event.key === 'Enter' && expanded && results.length) select(results[0]);
        }} />
      <ul id="navigation-results" className="navigation-results" hidden={!expanded}>
        {results.length ? results.map(({ icon: Icon, ...item }) => (
          <li key={(item.table ?? item.group) + ':' + item.label}>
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
