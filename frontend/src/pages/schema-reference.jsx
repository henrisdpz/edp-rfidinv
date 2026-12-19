import { useState } from 'react';
import { namespaces, tables } from '../schema.js';
import SchemaRecords from '../components/schema-records.jsx';

export function SchemaReference({ namespace, initialTable, title, api, isAdmin, inSettings, onChange }) {
  const entries = tables.filter(table => table.namespace === namespace);
  const showIndex = !inSettings || !initialTable;
  const [selected, setSelected] = useState(initialTable ?? entries[0]?.identifier);
  const [tab, setTab] = useState(isAdmin ? 'records' : 'structure');
  const table = entries.find(entry => entry.identifier === selected);
  const hasRecords = isAdmin;

  return (
    <>
      {!inSettings && <header className="inventory-header">
        <div>
          <p className="eyebrow">PostgreSQL / {namespace}</p>
          <h1>{title ?? namespaces[namespace]}</h1>
        </div>
      </header>}
      <div className={showIndex ? 'layout' : undefined}>
        <div className="schema-content">
        <div className="actions schema-tabs" role="group" aria-label="Visualização da tabela">
          {hasRecords && <button aria-pressed={tab === 'records'} onClick={() => setTab('records')}>Registros</button>}
          <button aria-pressed={tab === 'structure' || !hasRecords} onClick={() => setTab('structure')}>Estrutura SQL</button>
        </div>
        {tab === 'records' && hasRecords ? <SchemaRecords key={selected} identifier={selected} api={api}
          sideEditor={inSettings && Boolean(initialTable)} onChange={onChange} />
          : <section className="panel listing" aria-labelledby="schema-table-title">
          <div className="list-header">
            <h2 id="schema-table-title">{table?.identifier}</h2>
            <p>{table?.columns.length} colunas</p>
          </div>
          <div className="table-wrap">
            <table className="schema-table">
              <thead><tr><th>Coluna</th><th>Definição SQL</th><th>Descrição</th></tr></thead>
              <tbody>
                {table?.columns.map(field => (
                  <tr key={field.column}>
                    <td><code>{field.column}</code></td>
                    <td><code>{field.definition}</code></td>
                    <td>{field.comment || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>}
        </div>
        {showIndex && <section className="panel schema-index" aria-labelledby="schema-index-title">
          <h2 id="schema-index-title">Tabelas do esquema</h2>
          <label>Tabela
            <select value={selected} onChange={event => setSelected(event.target.value)}>
              {entries.map(entry => <option key={entry.identifier}>{entry.identifier}</option>)}
            </select>
          </label>
          {table?.comment && (
            <figure className="schema-quote">
              <blockquote>{table.comment}</blockquote>
              <figcaption>Comentário de tabela em <code>init.sql</code></figcaption>
            </figure>
          )}
        </section>}
      </div>
    </>
  );
}
