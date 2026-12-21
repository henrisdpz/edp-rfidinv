import { useState, useEffect, useRef, lazy, Suspense } from "react";
import { createRoot } from "react-dom/client";
import {
  Boxes,
  Bell,
  ListTree,
  Search,
  Table2,
  MapPinned,
  LayoutDashboard,
  Settings,
  ClipboardList,
  Radio,
  ShieldCheck,
  Users,
  LogOut,
  Plus,
  CarFront,
  FileChartColumn,
  History,
  Wrench,
  FolderOpen,
  BookOpenText,
  PanelLeftClose,
  PanelLeftOpen,
  Moon,
  Sun,
} from "lucide-react";
import { AuthForm } from "../auth.jsx";
import { EdpLogo } from "../components/edp-logo.jsx";
import { AssetTree } from "../components/assets.jsx";
import CsvTransfer from "../components/csv-transfer.jsx";
import PageHeader from "../components/page-header.jsx";
import { searchKey } from "../components/search-select.jsx";
import { equipmentCsvFields, statuses } from "../equipment.js";
import { api, all, notice } from "../../../apps/web/common.js";
import { names, groups, registryGroups, pageContext, controller } from "./records.js";
import { Avatar, SettingsPage } from "./settings.jsx";
import { currentPage, go, navigationEvent, PageLink } from "./navigation.jsx";
import ReportPage from "./reports.jsx";
import "../styles.css";
import "../pages/dashboard.css";
import "../smarttrack.css";
import "./styles.css";
import Dashboard from "./dashboard.jsx";
import { Admin, Permissions } from "./admin.jsx";
import "./controls.css";

const Geolocation = lazy(() => import("../pages/geolocation.jsx"));
const geoApi = (path, opts) =>
  api(path.slice(1), opts?.body ? JSON.parse(opts.body) : undefined, opts?.method);
const sections = [
  ["Inventário", Boxes, ["equipment", "hierarchy", "geolocation", "vehicle"]],
  ["Operações", ClipboardList, ["scan_session", "maintenance_order", "inventory_schedule"]],
  ["Monitoramento", Bell, ["divergences", "alert"]],
  ["Histórico", History, Object.keys(groups.Histórico)],
];
function searchPath(id) {
  const parent =
    sections.find(([, , ids]) => ids.includes(id))?.[0] ||
    (Object.hasOwn(groups["Dados mestres"], id)
      ? "Cadastro"
      : Object.hasOwn(groups.Relatórios, id)
        ? "Relatórios"
        : ["app_user", "settings", "account"].includes(id)
          ? "Sistema"
          : "Área de trabalho");
  return parent + " / " + names[id];
}
const icons = {
  equipment: Table2,
  hierarchy: ListTree,
  geolocation: MapPinned,
  home: LayoutDashboard,
  vehicle: CarFront,
  alert: Bell,
  maintenance_order: Wrench,
  reader: Radio,
  tag: Radio,
  app_user: Users,
  audit_log: ShieldCheck,
  cadastros: FolderOpen,
  reports: FileChartColumn,
  settings: Settings,
};
const documentation = { href: "/docs", target: "_blank", rel: "noopener noreferrer" };
const roleLabels = { ADMIN: "Admin", MANAGER: "Gestor", OPERATOR: "Operador", AUDITOR: "Auditor" };
const byId = (items) => new Map(items.map((i) => [i.id, i]));

function Registry({ page }) {
  const entries = Object.entries(registryGroups);
  const selected = entries.find(([, ids]) => ids.includes(page))[0];
  return (
    <>
      <nav className="settings-hub registry-tabs" aria-label="Categorias de dados mestres">
        {entries.map(([label, ids]) => (
          <PageLink key={label} page={ids[0]} aria-current={selected === label ? "true" : undefined}>
            {label}
          </PageLink>
        ))}
      </nav>
      <nav className="registry-links" aria-label={selected}>
        {registryGroups[selected].map((id) => (
          <PageLink key={id} page={id} aria-current={page === id ? "page" : undefined}>
            {names[id]}
          </PageLink>
        ))}
      </nav>
    </>
  );
}

function Workspace({ user, meta, onUserUpdate, refreshMeta }) {
  const [route, setRoute] = useState(currentPage);
  const [menu, setMenu] = useState(innerWidth > 680);
  const [query, setQuery] = useState("");
  const [themeBusy, setThemeBusy] = useState(false);
  const [notifications, notify] = useState([]);
  useEffect(() => {
    if (meta.denied?.alert?.includes("view")) return;
    const refresh = () =>
      api("notifications")
        .then(notify)
        .catch(() => notify([]));
    refresh();
    const timer = setInterval(refresh, 60000);
    return () => clearInterval(timer);
  }, [meta, route]);
  const [palette, showPalette] = useState(false);
  const [hits, setHits] = useState([]);
  const [target, setTarget] = useState(null);
  const prefs = user.preferences || {};
  useEffect(() => {
    setHits([]);
    if (query.trim().length < 2) return;
    let live = true;
    const timer = setTimeout(async () => {
      const items = await Promise.all(
        ["equipment", "tag", "vehicle", "location"].map(async (entity) => {
          try {
            const page = await api("records/" + entity + "?limit=4&q=" + encodeURIComponent(query.trim()));
            return page.items.map((r) => ({
              entity,
              id: r.id,
              label: r.asset_tag || r.epc || r.plate || r.name,
            }));
          } catch {
            return [];
          }
        }),
      );
      if (live) setHits(items.flat());
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [query]);
  function pick(hit) {
    go(hit.entity);
    setTarget(hit);
  }
  const search = useRef();
  const searchRequested = useRef(false);
  const mobileMenuToggle = useRef();
  const allowed = (id) =>
    Object.hasOwn(names, id) &&
    !meta.denied?.[id]?.includes("view") &&
    (id !== "geolocation" || !user.scoped) &&
    (id !== "settings" || user.role === "ADMIN") &&
    (!["app_user", "audit_log"].includes(id) || meta.entities[id]);
  const page = allowed(route) ? route : "home";
  const registry = Object.hasOwn(groups["Dados mestres"], page);
  const report = Object.hasOwn(groups.Relatórios, page);
  const canManageUsers = Boolean(meta.entities.app_user);
  const dark = user.theme === "dark";
  async function saveTheme(theme) {
    setThemeBusy(true);
    try {
      const profile = await api("auth/profile", { theme }, "PATCH");
      onUserUpdate({ theme: profile.theme });
    } finally {
      setThemeBusy(false);
    }
  }

  async function toggleTheme() {
    try {
      await saveTheme(dark ? "light" : "dark");
    } catch (error) {
      notice(error.message);
    }
  }

  function focusSearch() {
    if (search.current?.getClientRects().length) {
      search.current.focus();
    } else {
      searchRequested.current = true;
      setMenu(true);
    }
  }

  useEffect(() => {
    if (menu && searchRequested.current) {
      searchRequested.current = false;
      search.current?.focus();
    }
  }, [menu]);

  function closeMobileMenu() {
    if (innerWidth > 680) return;
    if (document.activeElement?.closest(".sidebar")) mobileMenuToggle.current?.focus();
    setMenu(false);
  }

  useEffect(() => {
    function navigate() {
      showPalette(false);
      setTarget(null);
      setRoute(currentPage());
      setQuery("");
      closeMobileMenu();
    }
    function shortcut(event) {
      if (prefs.shortcuts === false || document.querySelector("dialog[open]")) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        focusSearch();
        return;
      }
      const modified = (event.ctrlKey || event.altKey) && !event.getModifierState("AltGraph");
      if (
        event.key !== "/" ||
        event.defaultPrevented ||
        event.isComposing ||
        modified ||
        event.metaKey ||
        document.querySelector("dialog[open]")
      )
        return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable || target.closest("input, textarea, select, [role='textbox']"))
      )
        return;
      event.preventDefault();
      focusSearch();
    }
    window.addEventListener("hashchange", navigate);
    window.addEventListener("popstate", navigate);
    window.addEventListener(navigationEvent, navigate);
    document.addEventListener("keydown", shortcut, true);
    return () => {
      window.removeEventListener("hashchange", navigate);
      window.removeEventListener("popstate", navigate);
      window.removeEventListener(navigationEvent, navigate);
      document.removeEventListener("keydown", shortcut, true);
    };
  }, [prefs.shortcuts]);
  const commands = [
    [dark ? "Ativar tema claro" : "Ativar tema escuro", toggleTheme],
    ["Abrir coletor", () => location.assign("/field/")],
    ["Consultar alertas", () => go("alert")],
  ].filter(([title]) => searchKey(title).includes(searchKey(query)));
  function executeCommand(fn) {
    setQuery("");
    showPalette(false);
    search.current?.blur();
    fn();
  }
  const matches = Object.keys(names).filter(
    (id) => allowed(id) && searchKey(searchPath(id)).includes(searchKey(query)),
  );
  function link(id, Icon = icons[id] || ClipboardList, current = page === id, compact = false) {
    return (
      <PageLink
        key={id}
        page={id}
        className={compact ? "tool-icon" : "nav-item"}
        aria-label={compact ? names[id] : undefined}
        title={compact ? names[id] : undefined}
        aria-current={current ? "page" : undefined}
      >
        <Icon aria-hidden="true" />
        {!compact && names[id]}
      </PageLink>
    );
  }
  async function logout() {
    try {
      await api("auth/logout", {});
      localStorage.setItem("rfidLogout", Date.now().toString());
      location.reload();
    } catch (error) {
      notice(error.message);
    }
  }
  const equipment = page === "equipment" || page === "hierarchy";
  return (
    <div className={"workspace" + (menu ? "" : " menu-closed")}>
      <header className="topbar">
        <div className="topbar-mobile-brand">
          <button
            type="button"
            ref={mobileMenuToggle}
            className="tool-icon"
            aria-label={menu ? "Recolher menu lateral" : "Abrir menu lateral"}
            aria-expanded={menu}
            aria-controls="inventory-menu"
            onClick={() => setMenu(!menu)}
          >
            {menu ? <PanelLeftClose aria-hidden="true" /> : <PanelLeftOpen aria-hidden="true" />}
          </button>
          <span>SmartTrack</span>
        </div>
        <div className="topbar-tools">
          <a className="tool-icon collector" href="/field/" aria-label="Abrir coletor" title="Abrir coletor">
            <Radio aria-hidden="true" />
          </a>
          <button
            className="tool-icon"
            aria-label="Alertas"
            title="Notificações no aplicativo"
            onClick={() => {
              go("alert");
              setTarget({ id: "inbox", ids: notifications });
            }}
          >
            <Bell aria-hidden="true" />
            {notifications.length > 0 && <small>{notifications.length}</small>}
          </button>
          <button
            className="tool-icon profile-shortcut"
            title={"Configurações · " + user.username}
            aria-label={"Configurações da conta: " + user.username}
            onClick={() => go("account")}
          >
            <Settings aria-hidden="true" />
            <Avatar user={user} />
          </button>
          <button className="tool-icon" aria-label="Sair" title="Sair" onClick={logout}>
            <LogOut aria-hidden="true" />
          </button>
        </div>
      </header>
      <aside className="sidebar">
        <div className="identity sidebar-brand">
          <EdpLogo />
        </div>
        <button
          type="button"
          className="tool-icon sidebar-toggle"
          aria-label={menu ? "Recolher menu lateral" : "Abrir menu lateral"}
          title={menu ? "Recolher menu lateral" : "Abrir menu lateral"}
          aria-expanded={menu}
          aria-controls="inventory-menu"
          onClick={() => setMenu(!menu)}
        >
          {menu ? <PanelLeftClose aria-hidden="true" /> : <PanelLeftOpen aria-hidden="true" />}
        </button>
        <div className="sidebar-rail">
          <nav aria-label="Atalhos da área de trabalho">
            {link("home", LayoutDashboard, page === "home", true)}
            {link("equipment", Boxes, page === "equipment", true)}
            {link("scan_session", Radio, page === "scan_session", true)}
            {link("reports", FileChartColumn, report, true)}
            <button
              type="button"
              className="tool-icon"
              aria-label="Pesquisar no menu"
              title="Pesquisar no menu (/)"
              onClick={focusSearch}
            >
              <Search aria-hidden="true" />
            </button>
          </nav>
          <div className="sidebar-rail-tools">
            <a
              className="tool-icon rail-documentation"
              {...documentation}
              aria-label="Documentação da API"
              title="Documentação da API"
            >
              <BookOpenText aria-hidden="true" />
            </a>
            <button
              type="button"
              className="tool-icon theme-toggle"
              aria-label="Tema escuro"
              aria-pressed={dark}
              title={dark ? "Ativar tema claro" : "Ativar tema escuro"}
              disabled={themeBusy}
              onClick={toggleTheme}
            >
              {dark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
            </button>
            <PageLink
              className="tool-icon rail-profile"
              page="account"
              aria-label={"Configurações da conta: " + user.username}
              title={"Configurações · " + user.username}
            >
              <Avatar user={user} />
            </PageLink>
          </div>
        </div>
        <div className="sidebar-content" id="inventory-menu" hidden={!menu}>
          <div className="sidebar-title">SmartTrack</div>
          <div
            className="navigation-search"
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) {
                setQuery("");
                showPalette(false);
              }
            }}
          >
            <Search className="navigation-search-icon" aria-hidden="true" />
            <input
              ref={search}
              aria-label="Pesquisar no menu"
              aria-keyshortcuts="/ Control+k"
              placeholder="Busca global"
              onFocus={() => showPalette(true)}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  e.currentTarget.parentElement.querySelector(".navigation-results button")?.focus();
                }
                if (e.key === "Escape") {
                  setQuery("");
                  e.currentTarget.blur();
                }
                if (e.key === "Enter" && hits.length) pick(hits[0]);
                else if (e.key === "Enter" && matches.length) {
                  go(matches[0]);
                } else if (e.key === "Enter" && commands.length) executeCommand(commands[0][1]);
              }}
            />
            <button
              type="button"
              className="search-shortcut"
              aria-label="Focar a pesquisa do menu"
              title="Atalho de pesquisa (/)"
              onClick={focusSearch}
            >
              <kbd>Ctrl K</kbd>
            </button>
            {palette && (
              <div
                className="navigation-results"
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                    e.preventDefault();
                    (e.key === "ArrowDown"
                      ? e.target.nextElementSibling
                      : e.target.previousElementSibling || search.current
                    )?.focus();
                  } else if (e.key === "Escape") {
                    showPalette(false);
                    setQuery("");
                    search.current?.focus();
                    search.current?.blur();
                  }
                }}
              >
                {hits.map((hit) => (
                  <button key={hit.id} onClick={() => pick(hit)}>
                    {searchPath(hit.entity)} · {hit.label}
                  </button>
                ))}
                {matches.slice(0, 9).map((id) => (
                  <button key={id} onClick={() => go(id)}>
                    {searchPath(id)}
                  </button>
                ))}
                {commands.map(([title, fn]) => (
                  <button key={title} onClick={() => executeCommand(fn)}>
                    {title}
                  </button>
                ))}
                {!matches.length && !hits.length && !commands.length && (
                  <div className="navigation-empty">Nenhum resultado</div>
                )}
              </div>
            )}
          </div>
          <nav className="sidebar-pages" aria-label="Menu principal">
            <section className="sidebar-section" aria-labelledby="workspace-navigation">
              <h2 className="nav-heading sidebar-label" id="workspace-navigation">
                Área de trabalho
              </h2>
              {link("home")}
              {sections.map(([title, Icon, ids]) => (
                <details className="menu-group" key={title} open={ids.includes(page)}>
                  <summary>
                    <Icon aria-hidden="true" />
                    {title}
                  </summary>
                  <div className="nav-filters">
                    {ids.filter(allowed).map((id) => link(id, icons[id] || Icon))}
                  </div>
                </details>
              ))}
              {link("reports", FileChartColumn, report)}
              {link("cadastros", FolderOpen, registry)}
            </section>
            <section className="sidebar-section" aria-labelledby="system-navigation">
              <h2 className="nav-heading sidebar-label" id="system-navigation">
                Sistema
              </h2>
              {canManageUsers && link("settings")}
              {canManageUsers && link("app_user")}
              <a className="nav-item" {...documentation} title="Documentação da API">
                <BookOpenText aria-hidden="true" />
                Documentação
              </a>
            </section>
          </nav>
          <section className="sidebar-account" aria-label="Conta">
            <PageLink
              className="sidebar-account-profile"
              page="account"
              aria-label={"Configurações da conta: " + user.username}
              title={"Configurações · " + user.username}
            >
              <Avatar user={user} />
              <span className="sidebar-account-details">
                <strong>{user.username}</strong>
                <small>{roleLabels[user.role] ?? user.role}</small>
              </span>
            </PageLink>
            <button type="button" className="tool-icon sidebar-logout" onClick={logout}>
              <LogOut aria-hidden="true" />
              Sair
            </button>
          </section>
        </div>
      </aside>

      <main className={"workspace-main" + (equipment ? " inventory-page" : "")}>
        {page === "settings" ? (
          <Admin meta={meta} refreshMeta={refreshMeta} />
        ) : page === "account" ? (
          <SettingsPage
            passwordPolicy={meta.password_policy}
            user={user}
            canManageUsers={canManageUsers}
            logout={logout}
            manageUsers={() => go("app_user")}
            onUserUpdate={onUserUpdate}
            saveTheme={saveTheme}
            themeBusy={themeBusy}
          />
        ) : page === "geolocation" ? (
          <Suspense fallback="Carregando mapa…">
            <Geolocation
              api={geoApi}
              canEdit={["ADMIN", "MANAGER", "OPERATOR"].includes(user.role)}
              canEditGeofence={["ADMIN", "MANAGER"].includes(user.role)}
            />
          </Suspense>
        ) : (
          <Records
            key={(equipment ? "equipment" : page) + (target?.id || "")}
            target={target}
            onUserUpdate={onUserUpdate}
            entity={equipment ? "equipment" : page}
            tree={page === "hierarchy"}
            user={user}
            meta={meta}
          />
        )}
      </main>
    </div>
  );
}

function Grid({ ui, rows, actions = false, hidden }) {
  return (
    <div
      onClick={(e) => {
        const b = e.target.closest("[data-i]");
        if (b) ui.open(rows[Number(b.dataset.i)]);
      }}
      dangerouslySetInnerHTML={{ __html: ui.table(rows, actions, undefined, hidden) }}
    />
  );
}

function enrich(ui, rows) {
  const models = byId(ui.refs.equipment_model),
    categories = byId(ui.refs.equipment_category);
  const vehicles = byId(ui.refs.vehicle),
    sites = byId(ui.refs.location),
    zones = byId(ui.refs.location_zone);
  const hierarchy = [];
  const equipment = rows.map((r) => {
    const v = vehicles.get(r.current_vehicle_id),
      m = models.get(r.equipment_model_id);
    const site_id =
      v?.current_location_id || v?.base_location_id || r.current_location_id || r.home_location_id;
    const site = sites.get(site_id),
      zone = zones.get(v?.current_zone_id || r.current_zone_id);
    hierarchy.push({
      equipment_id: r.id,
      organization_id: "edp",
      organization_name: "EDP",
      location_id: site_id,
      location_name: site?.name || "Sem localização",
      zone_id: zone?.id,
      zone_name: zone?.name,
      vehicle_id: v?.id,
      vehicle_name: v?.plate,
    });
    return {
      ...r,
      site_id,
      vehicle_id: v?.id,
      location: site?.name,
      category: categories.get(m?.equipment_category_id)?.name,
      manufacturer: m?.manufacturer,
    };
  });
  return { equipment, hierarchy };
}

function Records({ entity, tree, user, meta, target, onUserUpdate }) {
  const [data, setData] = useState(null),
    [error, setError] = useState(""),
    [revision, setRevision] = useState(0);
  const [query, setQuery] = useState(target?.label || ""),
    [status, setStatus] = useState(""),
    [pending, setPending] = useState(true);
  const [inbox, showInbox] = useState(!!target?.ids);
  const [offset, setOffset] = useState(0);
  const size = Number(user.preferences?.limit) || 25;
  const storeKey = "columns." + user.id + "." + entity;
  const [hidden, hide] = useState(() =>
    user.preferences?.remember === false ? [] : JSON.parse(localStorage.getItem(storeKey) || "[]"),
  );
  const users = entity === "app_user";
  const blocked = meta.denied?.[entity] || [];
  const noExport = meta.denied?.reports?.includes("export");
  useEffect(() => {
    setOffset(0);
  }, [query, status, pending, revision, inbox]);
  const config = meta.entities[entity],
    assets = entity === "equipment";
  useEffect(() => {
    let live = true;
    const ui = controller(user, meta, entity, () => setRevision((v) => v + 1));
    async function load() {
      if (entity === "home") {
        await ui.loadRefs(["location", "vehicle", "location_zone", "equipment_model", "equipment_category"]);
        const optional = (promise) =>
          promise.catch((e) => {
            if (e.status === 403) return [];
            throw e;
          });
        const [assets, alerts, checks, gaps, due] = await Promise.all(
          [
            all("equipment"),
            all("alert"),
            api("reports/compliance"),
            api("reports/divergences"),
            api("reports/schedule"),
          ].map(optional),
        );
        return {
          assets: enrich(ui, assets).equipment,
          sites: ui.refs.location,
          alerts,
          checks,
          gaps,
          due,
          ui,
        };
      }
      const rows = config ? await all(entity) : await api("reports/" + entity);
      if (assets) ui.register("equipment", rows);
      if (config)
        await ui.loadRefs([
          ...Object.values(config.columns).map((x) => x.ref),
          ...(assets ? ["equipment_category"] : []),
        ]);
      return { ui, rows, ...(assets ? enrich(ui, rows) : {}) };
    }
    setError("");
    load().then(
      (d) => {
        if (live) setData(d);
      },
      (e) => {
        if (live) setError(e.message);
      },
    );
    return () => {
      live = false;
    };
  }, [revision, entity, user, meta]);
  if (Object.hasOwn(groups.Relatórios, entity)) {
    return (
      <ReportPage
        noExport={noExport}
        entity={entity}
        rows={data?.rows}
        hidden={hidden}
        onHidden={(next) => {
          hide(next);
          if (user.preferences?.remember !== false) localStorage.setItem(storeKey, JSON.stringify(next));
        }}
        ui={data?.ui}
        error={error}
        onRetry={() => setRevision((value) => value + 1)}
      />
    );
  }
  if (error)
    return (
      <p className="error" role="alert">
        {error} <button onClick={() => setRevision((v) => v + 1)}>Tentar novamente</button>
      </p>
    );
  if (!data) return <p role="status">Carregando…</p>;
  const { ui, rows, equipment, hierarchy } = data;
  if (entity === "home") return <Dashboard data={data} user={user} Grid={Grid} onUserUpdate={onUserUpdate} />;
  const term = searchKey(query);
  const found = (equipment || rows).filter(
    (r) =>
      (!inbox || target?.ids?.includes(r.id)) &&
      (!status || r.status === status) &&
      (entity !== "divergences" || !pending || r.resolution_status === "PENDING") &&
      (!term || Object.values(r).some((x) => searchKey(ui.value(x)).includes(term))),
  );
  const pageStart = offset >= found.length ? 0 : offset;
  const visible = found.slice(pageStart, pageStart + size);
  const editable = !!Object.keys(config?.form || {}).length;
  const importPath =
    editable &&
    !blocked.includes("create") &&
    ({ app_user: "admin/users/import", tag: "tags/import", reader: "readers/import" }[entity] ||
      (Object.hasOwn(groups["Dados mestres"], entity) && "records/" + entity + "/import"));
  const fields = assets
    ? equipmentCsvFields
    : (entity === "tag" && importPath ? ["epc", "tid"] : ["id", ...Object.keys(config?.columns || {})]).map(
        (name) => ({ name, label: config?.columns[name]?.label }),
      );
  const importFields = importPath
    ? [...fields, ...(users ? [{ name: "password" }] : [])].map(({ name }) => {
        const field = config.form[name];
        if (!field) return { name, readOnly: true };
        const numeric = !field.ref && /^(smallint|bigint|integer|numeric|rfid.power_dbm)/.test(field.type);
        return {
          name,
          required: name === "password" || field.required || (entity === "tag" && name === "epc"),
          type: numeric ? "number" : field.type === "jsonb" ? "json" : field.type,
          decimal: /^(numeric|rfid.power_dbm)/.test(field.type),
          reference: field.ref && names[field.ref],
          choices: meta.enums[field.type] && Object.keys(meta.enums[field.type]),
        };
      })
    : undefined;
  async function importRows(batch) {
    const saved = await api(importPath, batch);
    setRevision((value) => value + 1);
    return {
      count: saved.length,
      credentials:
        entity === "reader"
          ? saved.map(({ device_token }, index) => ({
              code: batch[index].code,
              token: device_token,
            }))
          : undefined,
    };
  }
  const index = byId(equipment || []);
  function add({ site_id, zone_id, vehicle_id, parent_id, home_location_id }) {
    ui.edit({
      parent_id,
      current_location_id: site_id,
      current_zone_id: zone_id,
      initial_vehicle_id: vehicle_id,
      home_location_id: home_location_id || site_id,
    });
  }
  return (
    <>
      <PageHeader
        listing
        context={pageContext(tree ? "hierarchy" : entity)}
        title={tree ? "Hierarquia" : assets ? "Todos os equipamentos" : names[entity]}
      >
        {config && (importPath || !blocked.includes("export")) ? (
          <CsvTransfer
            filename={assets ? "equipamentos" : entity === "tag" ? "tags" : entity}
            fields={fields}
            getRows={() => (tree ? equipment : found)}
            hidden={hidden}
            onHidden={(next) => {
              hide(next);
              if (user.preferences?.remember !== false) localStorage.setItem(storeKey, JSON.stringify(next));
            }}
            canExport={!blocked.includes("export")}
            importFields={importFields}
            importRows={importPath ? importRows : undefined}
          />
        ) : (
          !config &&
          !noExport && (
            <CsvTransfer
              filename={entity}
              fields={Object.keys(rows[0] || {}).map((name) => ({ name }))}
              getRows={() => found}
            />
          )
        )}
        {editable && !blocked.includes("create") && (
          <button className="primary with-icon" onClick={() => ui.edit()}>
            <Plus aria-hidden="true" />
            {assets ? "Novo equipamento" : "Novo registro"}
          </button>
        )}
      </PageHeader>
      {Object.hasOwn(groups["Dados mestres"], entity) && <Registry page={entity} />}
      {users && <Permissions meta={meta} />}
      <section className="listing">
        <div className="inventory-toolbar">
          <div className="inventory-toolbar-row">
            <input
              className="rfid-search"
              type="search"
              aria-label="Pesquisar nesta lista"
              placeholder={assets ? "Nome, patrimônio, categoria ou localização" : "Pesquisar nesta lista"}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {inbox && <button onClick={() => showInbox(false)}>Ver todos os alertas</button>}
            {entity === "divergences" && (
              <select
                aria-label="Tratamento"
                value={pending ? "pending" : "all"}
                onChange={(e) => setPending(e.target.value === "pending")}
              >
                <option value="pending">Pendentes</option>
                <option value="all">Todas</option>
              </select>
            )}
            {assets && (
              <>
                <select aria-label="Situação" value={status} onChange={(e) => setStatus(e.target.value)}>
                  <option value="">Todas as situações</option>
                  {Object.entries(statuses).map(([id, title]) => (
                    <option key={id} value={id}>
                      {title}
                    </option>
                  ))}
                </select>
                <button
                  disabled={!query && !status}
                  onClick={() => {
                    setStatus("");
                    setQuery("");
                  }}
                >
                  Limpar filtros
                </button>
                <div className="actions view-switch">
                  <button className="with-icon" aria-pressed={tree} onClick={() => go("hierarchy")}>
                    <ListTree />
                    Hierarquia
                  </button>
                  <button className="with-icon" aria-pressed={!tree} onClick={() => go("equipment")}>
                    <Table2 />
                    Tabela
                  </button>
                </div>
              </>
            )}
          </div>
          <div className="inventory-results">
            {found.length} de {rows.length} registros
          </div>
        </div>
        {tree && found.length ? (
          <AssetTree
            key={JSON.stringify([term, status])}
            filtering={!!(term || status)}
            equipment={equipment}
            equipmentById={index}
            results={found}
            hierarchy={hierarchy}
            busy={false}
            onOpen={(r) => ui.open(rows.find((x) => x.id === r.id))}
            onEdit={editable ? ui.edit : null}
            onAddAsset={editable ? add : null}
            onAddChild={(id) => {
              const p = index.get(id);
              add({ ...p, parent_id: id, zone_id: p.current_zone_id });
            }}
          />
        ) : (
          <Grid
            ui={ui}
            rows={
              assets
                ? visible.map((r) => ({
                    ...r,
                    site_id: undefined,
                    vehicle_id: undefined,
                  }))
                : visible
            }
            hidden={hidden}
            actions
          />
        )}
        {!tree && found.length > size && (
          <div className="actions">
            <button disabled={!pageStart} onClick={() => setOffset(pageStart - size)}>
              Anterior
            </button>
            <span>
              {pageStart + 1}–{pageStart + visible.length} de {found.length}
            </span>
            <button disabled={pageStart + size >= found.length} onClick={() => setOffset(pageStart + size)}>
              Próxima
            </button>
          </div>
        )}
      </section>
    </>
  );
}
function App() {
  const [session, setSession] = useState(),
    [error, setError] = useState("");
  async function start(user) {
    if (location.pathname === "/" && !location.hash && user.preferences?.home) go(user.preferences.home);
    setSession({ user, meta: await api("schema") });
  }
  useEffect(() => {
    api("auth/me")
      .then(start)
      .catch((e) => (e.status === 401 ? setSession(null) : setError(e.message)));
  }, []);
  const theme = session?.user.theme ?? "light";
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    const prefs = session?.user.preferences || {};
    for (const k of ["contrast", "large", "dense"]) root.classList.toggle(k, !!prefs[k]);
  }, [theme, session]);
  if (error) return <p role="alert">{error}</p>;
  if (session === undefined) return <main className="auth">Verificando sessão…</main>;
  if (!session) return <AuthForm authenticate={(d) => api("auth/login", d)} onLogin={start} />;
  return (
    <Workspace
      {...session}
      refreshMeta={async () => {
        const meta = await api("schema");
        setSession((current) => ({ ...current, meta }));
      }}
      onUserUpdate={(changes) =>
        setSession((current) => ({
          ...current,
          user: { ...current.user, ...changes },
        }))
      }
    />
  );
}
createRoot(document.getElementById("root")).render(<App />);
