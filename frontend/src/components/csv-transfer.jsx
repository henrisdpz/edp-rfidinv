import { useId, useRef, useState } from "react";
import { downloadCsv, parseCsv, validateCsv } from "../csv.js";

export default function CsvTransfer({
  filename,
  fields,
  getRows,
  canExport = true,
  importRows,
  importFields = fields,
  hidden,
  onHidden,
}) {
  const previewTitle = useId();
  const dialog = useRef(null);
  const [mode, setMode] = useState("export");
  const [separator, setSeparator] = useState(";");
  const [content, setContent] = useState("");
  const [exportRows, setExportRows] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [credentials, setCredentials] = useState([]);
  const [excluded, setExcluded] = useState([]);
  const omit = hidden ?? excluded;
  const setOmit = onHidden ?? setExcluded;
  const columns = fields.map((field) => field.name).filter((k) => !omit.includes(k));
  const project = (rows) => rows.map((row) => columns.map((column) => row[column]));
  let parsed = [];
  let values;
  let validationError;
  if (mode === "import" && content) {
    try {
      parsed = parseCsv(content, separator);
      values = validateCsv(parsed, importFields);
    } catch (failure) {
      validationError = failure.message;
    }
  }
  const preview =
    mode === "export" ? [columns, ...project(exportRows?.slice(0, 5) ?? [])] : parsed.slice(0, 6);

  async function loadExport() {
    setBusy(true);
    setError("");
    setExportRows(null);
    try {
      const rows = await getRows();
      setExportRows(rows);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  function open(operation) {
    setMode(operation);
    setError("");
    setContent("");
    setNotice("");
    dialog.current.showModal();
    if (operation === "export") loadExport();
  }

  async function readFile(file) {
    setContent("");
    setNotice("");
    setError("");
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError("Escolha um arquivo CSV de até 5 MB.");
      return;
    }
    setBusy(true);
    try {
      setContent(new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer()));
    } catch {
      setError("Não foi possível ler o arquivo. Salve-o com codificação UTF-8.");
    } finally {
      setBusy(false);
    }
  }

  async function submitImport() {
    setBusy(true);
    setError("");
    try {
      const { count, credentials: issued = [] } = await importRows(values);
      setContent("");
      setNotice(count === 1 ? "1 registro importado." : count + " registros importados.");
      setCredentials(issued);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="csv-actions">
        {importRows && (
          <button type="button" className="csv-import" onClick={() => open("import")}>
            Importar CSV
          </button>
        )}
        {canExport && (
          <button type="button" className="csv-export" onClick={() => open("export")}>
            Exportar CSV
          </button>
        )}
      </div>
      <dialog
        className="panel csv-dialog"
        ref={dialog}
        aria-label={mode === "import" ? "Importar CSV" : "Exportar CSV"}
        onCancel={(event) => {
          if (busy) event.preventDefault();
        }}
        onClose={() => {
          setCredentials([]);
          setContent("");
          setExportRows(null);
        }}
      >
        <div className="list-header">
          <h2>{mode === "import" ? "Importar CSV" : "Exportar CSV"}</h2>
        </div>
        <fieldset disabled={busy}>
          <label>
            Separador
            <select value={separator} onChange={(event) => setSeparator(event.target.value)}>
              <option value=";">Ponto e vírgula (;)</option>
              <option value=",">Vírgula (,)</option>
              <option value={"\t"}>Tabulação</option>
              <option value="|">Barra vertical (|)</option>
            </select>
          </label>
          {mode === "import" && !credentials.length && (
            <>
              <label>
                Arquivo CSV
                <input
                  key={notice || "file"}
                  type="file"
                  accept=".csv,.tsv,text/csv,text/tab-separated-values"
                  onChange={(event) => readFile(event.target.files[0])}
                />
              </label>
              <p>
                Colunas editáveis (* obrigatória):{" "}
                <code>
                  {importFields
                    .filter((field) => !field.readOnly)
                    .map((field) => field.name + (field.required ? "*" : ""))
                    .join(separator === "\t" ? " · " : separator + " ")}
                </code>
              </p>
              <button
                type="button"
                onClick={() =>
                  downloadCsv(
                    filename + "-modelo",
                    importFields.filter((f) => !f.readOnly).map((f) => f.name),
                    [],
                    separator,
                  )
                }
              >
                Baixar modelo CSV
              </button>
              {importFields.some((f) => f.reference) && (
                <p>
                  Use o identificador (id) do cadastro relacionado nas colunas{" "}
                  {importFields
                    .filter((f) => f.reference)
                    .map((f) => f.name + " (" + f.reference + ")")
                    .join(", ")}
                  .
                </p>
              )}
              {importFields.some((field) => field.readOnly) && (
                <p>Os identificadores dos registros importados são gerados pelo sistema.</p>
              )}
            </>
          )}
          {mode === "export" && (
            <details className="columns">
              <summary>Colunas da tabela e do CSV ({columns.length})</summary>
              {fields.map(({ name, label }) => (
                <label key={name}>
                  <input
                    type="checkbox"
                    checked={!omit.includes(name)}
                    disabled={columns.length === 1 && columns.includes(name)}
                    onChange={() =>
                      setOmit(omit.includes(name) ? omit.filter((k) => k !== name) : [...omit, name])
                    }
                  />
                  {label || name}
                </label>
              ))}
            </details>
          )}
          {busy && <p role="status">Processando…</p>}
          {notice && <p role="status">{notice}</p>}
          {credentials.length > 0 && (
            <section>
              <h3>Tokens dos coletores</h3>
              <p>Guarde os tokens antes de fechar. Eles são exibidos uma única vez.</p>
              <dl>
                {credentials.map(({ code, token }) => (
                  <div key={code}>
                    <dt>{code}</dt>
                    <dd>
                      <code>{token}</code>
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
          {(error || validationError) && (
            <p role="alert" className="error">
              {error || validationError}
            </p>
          )}
          {preview.length > 0 && (
            <div className="csv-preview">
              <h3 id={previewTitle}>Prévia das primeiras cinco linhas</h3>
              <div
                className="table-wrap wide-table-scroll"
                role="region"
                aria-labelledby={previewTitle}
                tabIndex={0}
              >
                <table>
                  <thead>
                    <tr>
                      {preview[0].map((cell, index) => (
                        <th key={index} scope="col">
                          {cell}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.slice(1).map((row, index) => (
                      <tr key={index}>
                        {row.map((cell, column) => (
                          <td key={column}>
                            {mode === "import" && preview[0][column] === "password"
                              ? "••••••••"
                              : String(cell ?? "")}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          <div className="actions">
            {mode === "export" ? (
              <button
                type="button"
                className="primary"
                disabled={!exportRows || !columns.length}
                onClick={() => downloadCsv(filename, columns, project(exportRows), separator)}
              >
                Baixar CSV
              </button>
            ) : (
              !credentials.length && (
                <button type="button" className="primary" disabled={!values} onClick={submitImport}>
                  Confirmar importação
                </button>
              )
            )}
            <button type="button" onClick={() => dialog.current.close()}>
              Fechar
            </button>
          </div>
        </fieldset>
      </dialog>
    </>
  );
}
