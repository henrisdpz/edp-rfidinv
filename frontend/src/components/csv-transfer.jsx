import { useId, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { encodeCsv, parseCsv, validateCsv } from '../csv.js';

export default function CsvTransfer({ filename, fields, getRows, importRows }) {
  const previewTitle = useId();
  const dialog = useRef(null);
  const menu = useRef(null);
  const [mode, setMode] = useState('export');
  const [separator, setSeparator] = useState(';');
  const [content, setContent] = useState('');
  const [exportRows, setExportRows] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const columns = fields.map(field => field.name);
  let parsed = [];
  let values;
  let validationError;
  if (mode === 'import' && content) {
    try {
      parsed = parseCsv(content, separator);
      values = validateCsv(parsed, fields);
    } catch (failure) {
      validationError = failure.message;
    }
  }
  const preview = mode === 'export' ? [columns, ...(exportRows?.slice(0, 5) ?? [])] : parsed.slice(0, 6);

  async function loadExport() {
    setBusy(true);
    setError('');
    setExportRows(null);
    try {
      const rows = await getRows();
      setExportRows(rows.map(row => columns.map(column => row[column])));
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  function open(operation) {
    if (menu.current) menu.current.open = false;
    setMode(operation);
    setError('');
    setContent('');
    setNotice('');
    dialog.current.showModal();
    if (operation === 'export') loadExport();
  }

  async function readFile(file) {
    setContent('');
    setNotice('');
    setError('');
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError('Escolha um arquivo CSV de até 5 MB.');
      return;
    }
    setBusy(true);
    try {
      setContent(new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()));
    } catch {
      setError('Não foi possível ler o arquivo. Salve-o com codificação UTF-8.');
    } finally {
      setBusy(false);
    }
  }

  function download() {
    const blob = new Blob([encodeCsv(columns, exportRows, separator)], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename + '.csv';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function submitImport() {
    setBusy(true);
    setError('');
    try {
      const { count } = await importRows(values);
      setContent('');
      setNotice(count === 1 ? '1 registro importado.' : count + ' registros importados.');
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return <>
    <div className="csv-actions">
      {importRows && <details className="csv-menu" ref={menu}
        onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false; }}
        onKeyDown={event => {
          if (event.key === 'Escape') {
            event.currentTarget.open = false;
            event.currentTarget.querySelector('summary').focus();
          }
        }}>
        <summary>Importar <ChevronDown aria-hidden="true" /></summary>
        <div className="csv-options"><button type="button" onClick={() => open('import')}>CSV</button></div>
      </details>}
      <button type="button" className="csv-export" onClick={() => open('export')}>Exportar CSV</button>
    </div>
    <dialog className="panel csv-dialog" ref={dialog} aria-label={mode === 'import' ? 'Importar CSV' : 'Exportar CSV'}
      onCancel={event => { if (busy) event.preventDefault(); }}>
      <div className="list-header"><h2>{mode === 'import' ? 'Importar CSV' : 'Exportar CSV'}</h2></div>
      <fieldset disabled={busy}>
        <label>Separador<select value={separator} onChange={event => setSeparator(event.target.value)}>
          <option value=";">Ponto e vírgula (;)</option><option value=",">Vírgula (,)</option>
          <option value={'\t'}>Tabulação</option><option value="|">Barra vertical (|)</option>
        </select></label>
        {mode === 'import' && <>
          <label>Arquivo CSV<input key={notice || 'file'} type="file" accept=".csv,.tsv,text/csv,text/tab-separated-values"
            onChange={event => readFile(event.target.files[0])} /></label>
          <p>Colunas editáveis (* obrigatória): <code>{fields.filter(field => !field.readOnly)
            .map(field => field.name + (field.required ? '*' : '')).join(separator === '\t' ? ' · ' : separator + ' ')}</code></p>
          {fields.some(field => field.readOnly) && <p>Os identificadores dos registros importados são gerados pelo sistema.</p>}
        </>}
        {busy && <p role="status">Processando…</p>}
        {notice && <p role="status">{notice}</p>}
        {(error || validationError) && <p role="alert" className="error">{error || validationError}</p>}
        {preview.length > 0 && <div className="csv-preview">
          <h3 id={previewTitle}>Prévia das primeiras cinco linhas</h3>
          <div className="table-wrap wide-table-scroll" role="region" aria-labelledby={previewTitle} tabIndex={0}>
            <table>
              <thead><tr>{preview[0].map((cell, index) => <th key={index} scope="col">{cell}</th>)}</tr></thead>
              <tbody>{preview.slice(1).map((row, index) => <tr key={index}>
                {row.map((cell, column) => <td key={column}>{String(cell ?? '')}</td>)}</tr>)}</tbody>
            </table>
          </div>
        </div>}
        <div className="actions">
          {mode === 'export' ? <button type="button" className="primary" disabled={!exportRows} onClick={download}>Baixar CSV</button>
            : <button type="button" className="primary" disabled={!values} onClick={submitImport}>Confirmar importação</button>}
          <button type="button" onClick={() => dialog.current.close()}>Fechar</button>
        </div>
      </fieldset>
    </dialog>
  </>;
}
