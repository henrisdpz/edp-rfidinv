import { useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { api, notice } from "../../../apps/web/common.js";
import PageHeader from "../components/page-header.jsx";
import { go } from "./navigation.jsx";

const titles = {
  equipment: "Equipamentos",
  alert: "Alertas ativos",
  divergences: "Divergências pendentes",
  schedule: "Inventários atrasados",
  sites: "Conformidade por sede",
  fleet: "Conformidade por veículo",
  checks: "Últimas conferências",
  due: "Próximos inventários",
  assets: "Últimos equipamentos",
};

function Compliance({ rows, field, limit }) {
  const groups = new Map();
  for (const row of rows) {
    const id = field === "name" ? row.site_id : row.plate;
    if (!id) continue;
    if (!groups.has(id)) groups.set(id, { title: row[field], total: 0, ok: 0 });
    const item = groups.get(id);
    if (limit && item.total >= limit) continue;
    item.total++;
    if (row.is_compliant) item.ok++;
  }
  if (!groups.size) return <p>Nenhuma conferência concluída.</p>;
  return (
    <div className="rates">
      {Array.from(groups, ([id, { title, total, ok }]) => (
        <div key={id}>
          <span>{title}</span>
          <small>
            {ok} de {total}
          </small>
          <progress value={ok} max={total} aria-label={title} />
          <strong>
            {(ok / total).toLocaleString("pt-BR", { style: "percent", maximumFractionDigits: 1 })}
          </strong>
        </div>
      ))}
    </div>
  );
}

export default function Dashboard({ data, user, onUserUpdate, Grid }) {
  const { ui, sites } = data;
  const prefs = user.preferences || {};
  const [site, setSite] = useState(sites.some((s) => s.id === prefs.site) ? prefs.site : "");
  const [limit, setLimit] = useState(5);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [editing, setEditing] = useState(false);
  const [hidden, setHidden] = useState(prefs.hidden || []);
  const [order, setOrder] = useState(() =>
    [...new Set([...(prefs.order || []), ...Object.keys(titles)])].filter((k) => Object.hasOwn(titles, k)),
  );
  const [saving, setSaving] = useState(false);
  async function save() {
    setSaving(true);
    try {
      onUserUpdate(await api("auth/profile", { preferences: { order, hidden } }, "PATCH"));
      setEditing(false);
    } catch (e) {
      notice(e.message);
    } finally {
      setSaving(false);
    }
  }
  function move(index, offset) {
    const next = order.slice();
    next.splice(index + offset, 0, next.splice(index, 1)[0]);
    setOrder(next);
  }
  const dateFormat = new Intl.DateTimeFormat("sv-SE", { timeZone: prefs.zone || "America/Sao_Paulo" });
  function matches(id, stamp) {
    const day = stamp?.includes("T") ? dateFormat.format(new Date(stamp)) : stamp;
    return (!site || site === id) && (!from || day >= from) && (!to || day <= to);
  }
  const assetSite = new Map(data.assets.map((a) => [a.id, a.site_id]));
  const assets = data.assets
    .filter((a) => matches(a.site_id, a.created_at))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const checks = data.checks.filter((c) => matches(c.site_id, c.ended_at));
  const due = data.due.filter((i) => matches(i.site_id, i.next_due_on));
  const counts = {
    equipment: assets.length,
    alert: data.alerts.filter(
      (a) =>
        matches(a.location_id || assetSite.get(a.equipment_id), a.created_at) &&
        !["RESOLVED", "DISMISSED"].includes(a.status),
    ).length,
    divergences: data.gaps.filter((g) => matches(g.site_id, g.ended_at) && g.resolution_status === "PENDING")
      .length,
    schedule: due.filter((i) => i.overdue).length,
  };
  const tables = {
    checks: [
      "compliance",
      checks.map(({ name, plate, ended_at, is_compliant }) => ({ name, plate, ended_at, is_compliant })),
    ],
    due: ["schedule", due.map(({ name, zone, next_due_on }) => ({ name, zone, next_due_on }))],
    assets: ["equipment", assets.map(({ name, asset_tag, status }) => ({ name, asset_tag, status }))],
  };
  return (
    <section className="stock-dashboard">
      <PageHeader context="Visão geral / Operação RFID" title="Dashboard">
        <button className="with-icon" onClick={() => setEditing(!editing)}>
          <SlidersHorizontal />
          Personalizar
        </button>
        <button className="primary" onClick={() => go("equipment")}>
          Inventário
        </button>
      </PageHeader>
      <section className="panel controls">
        <div className="control-row">
          <label>
            Sede
            <select value={site} onChange={(e) => setSite(e.target.value)}>
              <option value="">Todas as sedes</option>
              {sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            De
            <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label>
            Até
            <input type="date" min={from} value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
          <label>
            Conformidade por grupo
            <select value={limit} onChange={(e) => setLimit(+e.target.value)}>
              <option value={5}>Últimas 5 conferências</option>
              <option value={10}>Últimas 10 conferências</option>
              <option value={0}>Todas no período</option>
            </select>
          </label>
          <button
            onClick={() => {
              setSite("");
              setFrom("");
              setTo("");
              setLimit(5);
            }}
          >
            Limpar filtros
          </button>
        </div>
        {from && to && from > to ? (
          <p role="alert">Confira a ordem das datas.</p>
        ) : (
          <small>
            O período considera cadastros, abertura de alertas, conclusão das conferências e vencimentos da
            agenda.
          </small>
        )}
        {editing && (
          <div className="widget-list">
            {order.map((k, i) => (
              <div key={k}>
                <label>
                  <input
                    type="checkbox"
                    checked={!hidden.includes(k)}
                    onChange={() =>
                      setHidden(hidden.includes(k) ? hidden.filter((x) => x !== k) : [...hidden, k])
                    }
                  />
                  {titles[k]}
                </label>
                <button aria-label={"Subir " + titles[k]} disabled={!i} onClick={() => move(i, -1)}>
                  ↑
                </button>
                <button
                  aria-label={"Descer " + titles[k]}
                  disabled={i === order.length - 1}
                  onClick={() => move(i, 1)}
                >
                  ↓
                </button>
              </div>
            ))}
            <button className="primary" disabled={saving} onClick={save}>
              Salvar disposição
            </button>
          </div>
        )}
      </section>
      <div className="widgets">
        {order
          .filter((k) => !hidden.includes(k))
          .map((k) => {
            if (Object.hasOwn(counts, k))
              return (
                <button key={k} className="metric" onClick={() => go(k)}>
                  <span>{titles[k]}</span>
                  <strong>{counts[k]}</strong>
                </button>
              );
            const table = tables[k];
            return (
              <section key={k} className={"board-panel rfid-block " + (table ? "full" : "")}>
                <header>
                  <h2>{titles[k]}</h2>
                  <button onClick={() => go(table?.[0] || "compliance")}>Ver todos</button>
                </header>
                {table ? (
                  <Grid ui={ui} rows={table[1].slice(0, 5)} />
                ) : (
                  <Compliance limit={limit} rows={checks} field={k === "sites" ? "name" : "plate"} />
                )}
              </section>
            );
          })}
      </div>
    </section>
  );
}
