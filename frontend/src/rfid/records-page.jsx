import { useState, useEffect } from "react";
import { ListTree, Table2, Plus } from "lucide-react";
import { AssetTree } from "../components/assets.jsx";
import CsvTransfer from "../components/csv-transfer.jsx";
import PageHeader from "../components/page-header.jsx";
import { searchKey } from "../components/search-select.jsx";
import { equipmentCsvFields, statuses } from "../equipment.js";
import { api, all } from "../../../apps/web/common.js";
import { names, groups, registryGroups, pageContext, controller } from "./records.js";
import { go, PageLink } from "./navigation.jsx";
import ReportPage from "./reports.jsx";
import Dashboard from "./dashboard.jsx";
import { Permissions } from "./admin.jsx";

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

export function Records({ entity, tree, user, meta, target, onUserUpdate }) {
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
