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

const Geolocation = lazy(() => import("../pages/geolocation.jsx"));
const geoApi = (path, opts) =>
  api(
    path.slice(1),
    opts?.body ? JSON.parse(opts.body) : undefined,
    opts?.method,
  );
const sections = [
  ["Inventário", Boxes, ["equipment", "hierarchy", "geolocation", "vehicle"]],
  [
    "Operações",
    ClipboardList,
    [
      "scan_session",
      "maintenance_order",
      "inventory_schedule",
    ],
  ],
  ["Monitoramento", Bell, ["divergences", "alert"]],
  ["Histórico", History, Object.keys(groups.Histórico)],
];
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
          <PageLink key={label} page={ids[0]} aria-current={selected === label ? "true" : undefined}>{label}</PageLink>
        ))}
      </nav>
      <nav className="registry-links" aria-label={selected}>
        {registryGroups[selected].map((id) => (
          <PageLink key={id} page={id} aria-current={page === id ? "page" : undefined}>{names[id]}</PageLink>
        ))}
      </nav>
    </>
  );
}

function Workspace({ user, meta, onUserUpdate }) {
  const [route, setRoute] = useState(currentPage);
  const [menu, setMenu] = useState(innerWidth > 680);
  const [query, setQuery] = useState("");
  const [themeBusy, setThemeBusy] = useState(false);
  const search = useRef();
  const searchRequested = useRef(false);
  const mobileMenuToggle = useRef();
  const allowed = (id) =>
    Object.hasOwn(names, id) &&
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
      setRoute(currentPage());
      setQuery("");
      closeMobileMenu();
    }
    function shortcut(event) {
      const modified = (event.ctrlKey || event.altKey) && !event.getModifierState("AltGraph");
      if (event.key !== "/" || event.defaultPrevented || event.isComposing ||
          modified || event.metaKey ||
          document.querySelector("dialog[open]")) return;
      const target = event.target;
      if (target instanceof HTMLElement &&
          (target.isContentEditable || target.closest("input, textarea, select, [role='textbox']"))) return;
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
  }, []);
  const matches = Object.keys(names).filter(
    (id) => allowed(id) && searchKey(names[id]).includes(searchKey(query)),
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
          <button className="tool-icon" aria-label="Alertas" title="Alertas" onClick={() => go("alert")}>
            <Bell aria-hidden="true" />
          </button>
          <button className="tool-icon profile-shortcut" title={"Configurações · " + user.username}
            aria-label={"Configurações da conta: " + user.username} onClick={() => go("settings")}>
            <Settings aria-hidden="true" />
            <Avatar user={user} />
          </button>
          <button
            className="tool-icon"
            aria-label="Sair"
            title="Sair"
            onClick={logout}
          >
            <LogOut aria-hidden="true" />
          </button>
        </div>
      </header>
      <aside className="sidebar">
        <div className="identity sidebar-brand"><EdpLogo /></div>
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
            <button type="button" className="tool-icon" aria-label="Pesquisar no menu"
              title="Pesquisar no menu (/)" onClick={focusSearch}>
              <Search aria-hidden="true" />
            </button>
          </nav>
          <div className="sidebar-rail-tools">
            <a className="tool-icon rail-documentation" {...documentation} aria-label="Documentação da API"
              title="Documentação da API">
              <BookOpenText aria-hidden="true" />
            </a>
            <button type="button" className="tool-icon theme-toggle" aria-label="Tema escuro" aria-pressed={dark}
              title={dark ? "Ativar tema claro" : "Ativar tema escuro"} disabled={themeBusy} onClick={toggleTheme}>
              {dark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
            </button>
            <PageLink className="tool-icon rail-profile" page="settings" aria-label={"Configurações da conta: " + user.username}
              title={"Configurações · " + user.username}>
              <Avatar user={user} />
            </PageLink>
          </div>
        </div>
        <div className="sidebar-content" id="inventory-menu" hidden={!menu}>
          <div className="sidebar-title">SmartTrack</div>
          <div
            className="navigation-search"
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget)) setQuery("");
            }}
          >
            <Search className="navigation-search-icon" aria-hidden="true" />
            <input
              ref={search}
              aria-label="Pesquisar no menu"
              aria-keyshortcuts="/"
              placeholder="Pesquisar no menu"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setQuery("");
                  e.currentTarget.blur();
                }
                if (e.key === "Enter" && matches.length) {
                  go(matches[0]);
                }
              }}
            />
            <button type="button" className="search-shortcut" aria-label="Focar a pesquisa do menu"
              title="Atalho de pesquisa (/)" onClick={focusSearch}>
              <kbd>/</kbd>
            </button>
            {query && (
              <div className="navigation-results">
                {matches.slice(0, 9).map((id) => (
                  <button
                    key={id}
                    onClick={() => go(id)}
                  >
                    {names[id]}
                  </button>
                ))}
                {!matches.length && (
                  <div className="navigation-empty">Nenhuma página encontrada</div>
                )}
              </div>
            )}
          </div>
          <nav className="sidebar-pages" aria-label="Menu principal">
            <section className="sidebar-section" aria-labelledby="workspace-navigation">
              <h2 className="nav-heading sidebar-label" id="workspace-navigation">Área de trabalho</h2>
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
              <h2 className="nav-heading sidebar-label" id="system-navigation">Sistema</h2>
              {link("settings")}
              {canManageUsers && link("app_user")}
              <a className="nav-item" {...documentation} title="Documentação da API">
                <BookOpenText aria-hidden="true" />Documentação
              </a>
            </section>
          </nav>
          <section className="sidebar-account" aria-label="Conta">
            <PageLink className="sidebar-account-profile" page="settings" title={"Configurações · " + user.username}>
              <Avatar user={user} />
              <span className="sidebar-account-details">
                <strong>{user.username}</strong>
                <small>{roleLabels[user.role] ?? user.role}</small>
              </span>
            </PageLink>
            <button type="button" className="tool-icon sidebar-logout" onClick={logout}>
              <LogOut aria-hidden="true" />Sair
            </button>
          </section>
        </div>
      </aside>

      <main className={"workspace-main" + (equipment ? " inventory-page" : "")}>
        {page === "settings" ? (
          <SettingsPage user={user} canManageUsers={canManageUsers} logout={logout}
            manageUsers={() => go("app_user")} onUserUpdate={onUserUpdate}
            saveTheme={saveTheme} themeBusy={themeBusy} />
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
            key={equipment ? "equipment" : page}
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

function Dashboard({ data, ui }) {
  const { assets, alerts, checks, gaps, due } = data;
  const metrics = [
    ["equipment", "Equipamentos", assets.length, "Patrimônios cadastrados"],
    [
      "alert",
      "Alertas ativos",
      alerts.filter((x) => !["RESOLVED", "DISMISSED"].includes(x.status))
        .length,
      "Acompanhamento",
    ],
    [
      "divergences",
      "Divergências",
      gaps.filter((x) => x.resolution_status === "PENDING").length,
      "Pendentes",
    ],
    [
      "schedule",
      "Inventários atrasados",
      due.filter((x) => x.overdue).length,
      "Por sede e zona",
    ],
  ];
  return (
    <section className="stock-dashboard">
      <PageHeader context="Visão geral / Operação RFID" title="Dashboard">
        <button className="primary with-icon" onClick={() => go("equipment")}>
          <Boxes />
          Inventário
        </button>
      </PageHeader>
      <div className="rfid-metrics">
        {metrics.map(([id, title, n, hint]) => (
          <button key={id} className="metric" onClick={() => go(id)}>
            <span>{title}</span>
            <small>{hint}</small>
            <strong>{n}</strong>
          </button>
        ))}
      </div>
      {[
        [checks, "Últimas conferências", "compliance"],
        [due, "Próximos inventários", "schedule"],
        [
          assets
            .slice()
            .sort((a, b) => b.created_at.localeCompare(a.created_at))
            .map(({ name, asset_tag, status }) => ({
              name,
              asset_tag,
              status,
            })),
          "Últimos equipamentos",
          "equipment",
        ],
      ].map(([rows, title, id]) => (
        <section className="board-panel rfid-block" key={id}>
          <header>
            <h2>{title}</h2>
            <button onClick={() => go(id)}>Ver todos</button>
          </header>
          <Grid ui={ui} rows={rows.slice(0, 5)} />
        </section>
      ))}
    </section>
  );
}

function Grid({ ui, rows, actions = false }) {
  return (
    <div
      onClick={(e) => {
        const b = e.target.closest("[data-i]");
        if (b) ui.open(rows[Number(b.dataset.i)]);
      }}
      dangerouslySetInnerHTML={{ __html: ui.table(rows, actions) }}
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
      v?.current_location_id ||
      v?.base_location_id ||
      r.current_location_id ||
      r.home_location_id;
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
  return {equipment, hierarchy};

}

function Records({ entity, tree, user, meta }) {
  const [data, setData] = useState(null),
    [error, setError] = useState(""),
    [revision, setRevision] = useState(0);
  const [query, setQuery] = useState(""),
    [status, setStatus] = useState(""),
    [pending, setPending] = useState(true);
  const config = meta.entities[entity],
    assets = entity === "equipment";
  useEffect(() => {
    let live = true;
    const ui = controller(user, meta, entity, () => setRevision((v) => v + 1));
    async function load() {
      if (entity === "home") {
        const [assets, alerts, checks, gaps, due] = await Promise.all([
          all("equipment"),
          all("alert"),
          api("reports/compliance"),
          api("reports/divergences"),
          api("reports/schedule"),
        ]);
        return { assets, alerts, checks, gaps, due, ui };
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
    return <ReportPage entity={entity} rows={data?.rows} ui={data?.ui} error={error}
      onRetry={() => setRevision((value) => value + 1)} />;
  }
  if (error)
    return (
      <p className="error" role="alert">
        {error}{" "}
        <button onClick={() => setRevision((v) => v + 1)}>
          Tentar novamente
        </button>
      </p>
    );
  if (!data) return <p role="status">Carregando…</p>;
  const { ui, rows, equipment, hierarchy } = data;
  if (entity === "home") return <Dashboard data={data} ui={ui} />;
  const term = searchKey(query);
  const found = (equipment || rows).filter(
    (r) =>
      (!status || r.status === status) &&
      (entity !== "divergences" ||
        !pending ||
        r.resolution_status === "PENDING") &&
      (!term ||
        Object.values(r).some((x) => searchKey(ui.value(x)).includes(term))),
  );
  const editable = !!Object.keys(config?.form || {}).length;
  const importPath = editable && { tag: "tags/import", reader: "readers/import" }[entity];
  const fields = assets
    ? equipmentCsvFields
    : (entity === "tag" && importPath ? ["epc", "tid"] : ["id", ...Object.keys(config?.columns || {})])
      .map((name) => ({ name }));
  const importFields = importPath ? fields.map(({ name }) => {
    const field = config.form[name];
    if (!field) return { name, readOnly: true };
    const numeric = /^(smallint|bigint|integer|numeric|power_dbm)/.test(field.type);
    return {
      name,
      required: field.required || (entity === "tag" && name === "epc"),
      type: numeric ? "number" : field.type === "jsonb" ? "json" : field.type,
      decimal: /^(numeric|power_dbm)/.test(field.type),
      choices: meta.enums[field.type] && Object.keys(meta.enums[field.type]),
    };
  }) : undefined;
  async function importRows(batch) {
    const saved = await api(importPath, batch);
    setRevision((value) => value + 1);
    return {
      count: saved.length,
      credentials: entity === "reader" ? saved.map(({ device_token }, index) => ({
        code: batch[index].code,
        token: device_token,
      })) : undefined,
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
      <PageHeader listing context={pageContext(tree ? "hierarchy" : entity)}
        title={tree ? "Hierarquia" : assets ? "Todos os equipamentos" : names[entity]}>
        {config ? (
          <CsvTransfer
            filename={assets ? "equipamentos" : entity === "tag" ? "tags" : entity}
            fields={fields}
            getRows={() => equipment || rows}
            importFields={importFields}
            importRows={importPath ? importRows : undefined}
          />
        ) : (
          <div className="csv-actions">
            <a className="csv-export" href={"/api/v1/reports/" + entity + "?download=true"}>
              Exportar CSV
            </a>
          </div>
        )}
        {editable && (
          <button className="primary with-icon" onClick={() => ui.edit()}>
            <Plus aria-hidden="true" />
            {assets ? "Novo equipamento" : "Novo registro"}
          </button>
        )}
      </PageHeader>
      {Object.hasOwn(groups["Dados mestres"], entity) && <Registry page={entity} />}
      <section className="listing">
        <div className="inventory-toolbar">
          <div className="inventory-toolbar-row">
            <input
              className="rfid-search"
              type="search"
              aria-label="Pesquisar nesta lista"
              placeholder={
                assets
                  ? "Nome, patrimônio, categoria ou localização"
                  : "Pesquisar nesta lista"
              }
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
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
                <select
                  aria-label="Situação"
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                >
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
                  <button
                    className="with-icon"
                    aria-pressed={tree}
                    onClick={() => go("hierarchy")}
                  >
                    <ListTree />
                    Hierarquia
                  </button>
                  <button
                    className="with-icon"
                    aria-pressed={!tree}
                    onClick={() => go("equipment")}
                  >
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
                ? found.map((r) => ({
                    ...r,
                    site_id: undefined,
                    vehicle_id: undefined,
                  }))
                : found
            }
            actions
          />
        )}
      </section>
    </>
  );
}
function App() {
  const [session, setSession] = useState(),
    [error, setError] = useState("");
  async function start(user) {
    setSession({ user, meta: await api("schema") });
  }
  useEffect(() => {
    api("auth/me")
      .then(start)
      .catch((e) =>
        e.status === 401 ? setSession(null) : setError(e.message),
      );
  }, []);
  const theme = session?.user.theme ?? "light";
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  if (error) return <p role="alert">{error}</p>;
  if (session === undefined)
    return <main className="auth">Verificando sessão…</main>;
  if (!session)
    return (
      <AuthForm
        authenticate={(d) => api("auth/login", d)}
        onLogin={start}
      />
    );
  return <Workspace {...session} onUserUpdate={(changes) => setSession((current) => ({
    ...current,
    user: { ...current.user, ...changes },
  }))} />;
}
createRoot(document.getElementById("root")).render(<App />);
