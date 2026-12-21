import { useState } from "react";
import { Printer, Search } from "lucide-react";
import CsvTransfer from "../components/csv-transfer.jsx";
import { searchKey } from "../components/search-select.jsx";
import { groups } from "./records.js";
import { go, PageLink } from "./navigation.jsx";
import "./reports.css";

const reportGroups = {
  Conferências: ["compliance", "unseen"],
  "Equipamentos e frota": ["kits", "due"],
  Planejamento: ["schedule"],
};
const reports = {
  compliance: {
    columns: [
      ["name", "Sede"],
      ["plate", "Placa"],
      ["session_type", "Conferência"],
      ["ended_at", "Fechamento"],
      ["expected_count", "Esperados", "sum"],
      ["found_count", "Encontrados", "sum"],
      ["missing_count", "Ausentes", "sum"],
      ["extra_count", "Extras", "sum"],
      ["unknown_count", "Desconhecidos", "sum"],
      ["is_compliant", "Conforme"],
    ],
    facet: ["name", "Sede", "Todas as sedes"],
    date: "ended_at",
    hasId: true,
  },
  unseen: {
    columns: [
      ["asset_tag", "Patrimônio"],
      ["name", "Equipamento"],
      ["last_seen_at", "Última leitura"],
      ["streak", "Faltas seguidas", "number"],
      ["since", "Ausente desde"],
      ["suspect", "Suspeita de perda"],
    ],
    facet: ["suspect", "Suspeita de perda", "Todas as situações"],
    date: "since",
    hasId: true,
  },
  due: {
    columns: [
      ["asset_tag", "Patrimônio"],
      ["name", "Equipamento"],
      ["alert_type", "Tipo"],
      ["due_on", "Vencimento"],
    ],
    facet: ["alert_type", "Tipo", "Todos os tipos"],
    date: "due_on",
    hasId: true,
  },
  kits: {
    columns: [
      ["plate", "Placa"],
      ["name", "Equipamento ou categoria"],
      ["quantity_required", "Quantidade exigida", "sum"],
      ["assigned", "Quantidade atribuída", "sum"],
    ],
    facet: ["plate", "Veículo", "Todos os veículos"],
  },
  schedule: {
    columns: [
      ["name", "Sede"],
      ["zone", "Zona"],
      ["next_due_on", "Próximo inventário"],
      ["overdue", "Em atraso"],
    ],
    facet: ["name", "Sede", "Todas as sedes"],
    date: "next_due_on",
    hasId: true,
  },
};
const dateFormat = new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Sao_Paulo" });
const countFormat = new Intl.NumberFormat("pt-BR");
const dueKinds = {
  CALIBRATION_DUE: "Calibração",
  MAINTENANCE_DUE: "Manutenção",
  WARRANTY_EXPIRING: "Garantia",
};

function ReportNavigation({ entity }) {
  return (
    <nav className="report-navigation" aria-label="Tipos de relatório">
      <div className="report-nav-links">
        {Object.entries(reportGroups).map(([label, ids]) => (
          <section key={label}>
            <h2>{label}</h2>
            {ids.map((id) => (
              <PageLink key={id} page={id} aria-current={entity === id ? "page" : undefined}>
                {groups.Relatórios[id]}
              </PageLink>
            ))}
          </section>
        ))}
      </div>
      <label className="report-picker">
        Relatório
        <select value={entity} onChange={(event) => go(event.target.value)}>
          {Object.entries(reportGroups).map(([label, ids]) => (
            <optgroup key={label} label={label}>
              {ids.map((id) => (
                <option key={id} value={id}>
                  {groups.Relatórios[id]}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
    </nav>
  );
}

export default function ReportPage({ noExport, hidden, onHidden, entity, rows, ui, error, onRetry }) {
  const [query, setQuery] = useState("");
  const [facet, setFacet] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const {
    columns: allColumns,
    date,
    hasId,
    facet: [field, facetLabel, facetAll],
  } = reports[entity];
  const columns = allColumns.filter(([k]) => !hidden.includes(k));
  const title = groups.Relatórios[entity];
  const displayValue = (key, value) =>
    key === "alert_type" ? (dueKinds[value] ?? ui.value(value)) : ui.value(value);
  const term = searchKey(query);
  const filtered = Boolean(term || facet || start || end);
  const invalidRange = start && end && start > end;
  const options = [
    ...new Map(
      (rows ?? [])
        .filter((row) => row[field] != null)
        .map((row) => [String(row[field]), displayValue(field, row[field])]),
    ).entries(),
  ].sort(([, left], [, right]) => String(left).localeCompare(String(right), "pt-BR"));
  const visible = (rows ?? []).filter((row) => {
    if (facet && String(row[field]) !== facet) return false;
    if (start || end) {
      const value = row[date];
      const day = value?.includes("T") ? dateFormat.format(new Date(value)) : value;
      if (!day || (start && day < start) || (end && day > end)) return false;
    }
    return !term || columns.some(([key]) => searchKey(String(displayValue(key, row[key]))).includes(term));
  });
  const showTotals =
    !columns[0]?.[2] && visible.length > 0 && columns.some(([, , format]) => format === "sum");

  return (
    <div className="report-workspace">
      <ReportNavigation entity={entity} />
      <section className="report-content" aria-labelledby="report-title">
        <header className="report-title">
          <div>
            <p className="eyebrow">Relatórios / Inventário RFID</p>
            <h1 id="report-title">{title}</h1>
          </div>
          <div className="report-actions">
            {rows && !noExport && !invalidRange && (
              <CsvTransfer
                hidden={hidden}
                onHidden={onHidden}
                filename={entity}
                getRows={() => visible}
                fields={[
                  ...(hasId ? [{ name: "id" }] : []),
                  ...allColumns.map(([name, label]) => ({ name, label })),
                ]}
              />
            )}
            <button
              className="tool-icon"
              type="button"
              onClick={() => window.print()}
              disabled={!rows || !!invalidRange}
              aria-label="Imprimir relatório"
              title="Imprimir relatório"
            >
              <Printer aria-hidden="true" />
            </button>
          </div>
        </header>
        {error ? (
          <p className="error" role="alert">
            {error} <button onClick={onRetry}>Tentar novamente</button>
          </p>
        ) : !rows ? (
          <p role="status">Carregando relatório…</p>
        ) : (
          <>
            <div className="report-filters" role="group" aria-label="Filtros do relatório">
              <label className="report-search">
                Pesquisar
                <span>
                  <Search aria-hidden="true" />
                  <input
                    type="search"
                    value={query}
                    placeholder="Pesquisar no relatório"
                    onChange={(event) => setQuery(event.target.value)}
                  />
                </span>
              </label>
              <label>
                {facetLabel}
                <select value={facet} onChange={(event) => setFacet(event.target.value)}>
                  <option value="">{facetAll}</option>
                  {options.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
              {date && (
                <>
                  <label>
                    Data inicial
                    <input type="date" value={start} onChange={(event) => setStart(event.target.value)} />
                  </label>
                  <label>
                    Data final
                    <input type="date" value={end} onChange={(event) => setEnd(event.target.value)} />
                  </label>
                </>
              )}
            </div>
            {invalidRange && (
              <p role="alert" className="error">
                A data final deve ser igual ou posterior à data inicial.
              </p>
            )}
            <div className="report-table" role="region" aria-label={"Tabela de " + title} tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    <th scope="col">Nº</th>
                    {columns.map(([key, label, format]) => (
                      <th key={key} scope="col" className={format ? "report-number" : undefined}>
                        {label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {visible.map((row, index) => (
                    <tr key={index}>
                      <td>{countFormat.format(index + 1)}</td>
                      {columns.map(([key, , format], column) => (
                        <td
                          key={key}
                          className={format ? "report-number" : undefined}
                          data-shortage={
                            (entity === "kits" &&
                              key === "assigned" &&
                              row.assigned < row.quantity_required) ||
                            undefined
                          }
                        >
                          {column === 0 ? (
                            <button
                              type="button"
                              onClick={() => ui.open(row)}
                              aria-label={"Abrir registro: " + displayValue(key, row[key])}
                            >
                              {displayValue(key, row[key])}
                            </button>
                          ) : format && row[key] != null ? (
                            countFormat.format(row[key])
                          ) : (
                            displayValue(key, row[key])
                          )}
                        </td>
                      ))}
                    </tr>
                  ))}
                  {!visible.length && (
                    <tr>
                      <td colSpan={columns.length + 1} className="report-empty">
                        {filtered
                          ? "Nenhum registro corresponde aos filtros."
                          : "Nenhum registro encontrado."}
                      </td>
                    </tr>
                  )}
                </tbody>
                {showTotals && (
                  <tfoot>
                    <tr>
                      <th scope="row" colSpan={2}>
                        Total
                      </th>
                      {columns.slice(1).map(([key, , format]) => (
                        <td key={key} className="report-number">
                          {format === "sum" &&
                            countFormat.format(visible.reduce((sum, row) => sum + Number(row[key] ?? 0), 0))}
                        </td>
                      ))}
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
            <p className="report-count" role="status">
              {countFormat.format(visible.length)} de {countFormat.format(rows.length)} registros
            </p>
          </>
        )}
      </section>
    </div>
  );
}
