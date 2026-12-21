const paths = {
  home: "/",
  equipment: "/inventory/equipment",
  hierarchy: "/inventory/hierarchy",
  geolocation: "/inventory/geolocation",
  vehicle: "/inventory/vehicles",
  scan_session: "/operations/scan-sessions",
  maintenance_order: "/operations/maintenance-orders",
  inventory_schedule: "/operations/inventory-schedule",
  divergences: "/monitoring/divergences",
  alert: "/monitoring/alerts",
  movement: "/history/movements",
  equipment_assignment: "/history/equipment-assignments",
  vehicle_location_assignment: "/history/vehicle-bases",
  tag_binding: "/history/tag-bindings",
  scan_result: "/history/scan-results",
  audit_log: "/history/audit-log",
  compliance: "/reports/compliance",
  unseen: "/reports/unseen",
  kits: "/reports/kits",
  due: "/reports/due",
  schedule: "/reports/schedule",
  location: "/master-data/sites",
  location_zone: "/master-data/zones",
  vehicle_compartment: "/master-data/vehicle-compartments",
  person: "/master-data/people",
  supplier: "/master-data/suppliers",
  equipment_category: "/master-data/equipment-categories",
  equipment_model: "/master-data/equipment-models",
  equipment_kit: "/master-data/equipment-kits",
  equipment_kit_item: "/master-data/equipment-kit-items",
  tag: "/master-data/tags",
  reader: "/master-data/readers",
  account: "/system/account",
  settings: "/system/settings",
  app_user: "/system/users",
};

const aliases = { cadastros: "location", reports: "kits" };
const pagesByPath = new Map(Object.entries(paths).map(([id, path]) => [path, id]));
export const navigationEvent = "smarttrack:navigate";

function pathFor(id) {
  const page = Object.hasOwn(aliases, id) ? aliases[id] : id;
  return Object.hasOwn(paths, page) ? paths[page] : undefined;
}

export function currentPage() {
  const { pathname, hash, search } = location;
  if (pathname === "/" || pathname === "/index.html") {
    const legacyPath = pathFor(hash.slice(1));
    if (legacyPath) {
      history.replaceState(history.state, "", legacyPath + search);
      return pagesByPath.get(legacyPath);
    }
  }
  return pagesByPath.get(pathname.replace(/\/$/, "") || "/") ?? "home";
}

export function go(id) {
  const path = pathFor(id);
  if (!path) return;
  if (location.pathname !== path || location.hash) history.pushState(null, "", path);
  window.dispatchEvent(new Event(navigationEvent));
}

export function PageLink({ page, ...props }) {
  function follow(event) {
    if (event.defaultPrevented || event.button !== 0 ||
        event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    go(page);
  }

  return <a {...props} href={pathFor(page)} onClick={follow} />;
}
