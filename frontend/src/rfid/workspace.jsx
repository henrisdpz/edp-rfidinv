import { useState, useEffect, useRef, lazy, Suspense } from "react";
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
import { EdpLogo } from "../components/edp-logo.jsx";
import { searchKey } from "../components/search-select.jsx";
import { api, notice } from "../../../apps/web/common.js";
import { names, groups } from "./records.js";
import { Avatar, SettingsPage } from "./settings.jsx";
import { currentPage, go, navigationEvent, PageLink } from "./navigation.jsx";
import { Admin } from "./admin.jsx";
import { Records } from "./records-page.jsx";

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

export function Workspace({ user, meta, onUserUpdate, refreshMeta }) {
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
