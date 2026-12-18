import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

const statuses = {
  IN_STOCK: 'Em estoque',
  ASSIGNED: 'Alocado',
  IN_MAINTENANCE: 'Em manutenção',
  LOST: 'Extraviado',
};

const emptyForm = { asset_tag: '', name: '', location: '', status: 'IN_STOCK' };

async function request(path = '', options = {}) {
  const response = await fetch('/api/equipment' + path, options);
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    if (typeof body?.detail === 'string') throw new Error(body.detail);
    if (response.status === 422) throw new Error('Confira os campos do equipamento.');
    throw new Error('Falha na comunicação com a API.');
  }
  if (response.status !== 204) return response.json();
}

function App() {
  const [equipment, setEquipment] = useState(null);
  const [form, setForm] = useState(emptyForm);
  const [editing, setEditing] = useState(null);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function load() {
    setError('');
    try {
      setEquipment(await request());
    } catch {
      setError('Não foi possível carregar o inventário. Verifique se a API está em execução.');
    }
  }

  useEffect(() => { load(); }, []);

  function resetForm() {
    setEditing(null);
    setForm(emptyForm);
  }

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const item = await request(editing === null ? '' : '/' + editing, {
        method: editing === null ? 'POST' : 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      setEquipment(items => editing === null
        ? [item, ...items]
        : items.map(previous => previous.id === item.id ? item : previous));
      resetForm();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(item) {
    if (!window.confirm('Remover “' + item.name + '” do inventário?')) return;
    setBusy(true);
    setError('');
    try {
      await request('/' + item.id, { method: 'DELETE' });
      setEquipment(items => items.filter(previous => previous.id !== item.id));
      if (editing === item.id) resetForm();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  const query = search.trim().toLocaleLowerCase('pt-BR');
  const results = equipment?.filter(item => [item.name, item.asset_tag, item.location]
    .some(value => value.toLocaleLowerCase('pt-BR').includes(query)));

  return (
    <main>
      <header>
        <p className="brand">EDP / Inventário</p>
        <h1>Equipamentos</h1>
      </header>

      {error && <p className="error" role="alert">{error}</p>}

      <div className="layout">
        <section className="panel">
          <h2>{editing === null ? 'Novo equipamento' : 'Editar equipamento'}</h2>
          <form onSubmit={save}>
            <fieldset disabled={busy || equipment === null}>
              <label>Código patrimonial
                <input required maxLength={60} value={form.asset_tag}
                  onChange={event => setForm({ ...form, asset_tag: event.target.value })} />
              </label>
              <label>Nome
                <input required maxLength={120} value={form.name}
                  onChange={event => setForm({ ...form, name: event.target.value })} />
              </label>
              <label>Local
                <input maxLength={120} value={form.location}
                  onChange={event => setForm({ ...form, location: event.target.value })} />
              </label>
              <label>Situação
                <select value={form.status} onChange={event => setForm({ ...form, status: event.target.value })}>
                  {Object.entries(statuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <div className="actions">
                <button className="primary" type="submit">{editing === null ? 'Cadastrar' : 'Salvar'}</button>
                {editing !== null && <button type="button" onClick={resetForm}>Cancelar</button>}
              </div>
            </fieldset>
          </form>
        </section>

        <section className="panel">
          <h2>Inventário</h2>
          <input type="search" aria-label="Buscar equipamento" placeholder="Buscar por nome, código ou local"
            value={search} onChange={event => setSearch(event.target.value)} />
          {equipment === null && (error
            ? <p><button onClick={load}>Tentar novamente</button></p>
            : <p role="status">Carregando equipamentos…</p>)}
          {results?.length === 0 && <p role="status">{query ? 'Nenhum resultado para a busca.' : 'Nenhum equipamento cadastrado.'}</p>}
          {results?.length > 0 && (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>Equipamento</th><th>Local</th><th>Situação</th><th>Ações</th></tr>
                </thead>
                <tbody>
                  {results.map(item => (
                    <tr key={item.id}>
                      <td><strong>{item.name}</strong><small>{item.asset_tag}</small></td>
                      <td>{item.location || '—'}</td>
                      <td><span className="status">{statuses[item.status]}</span></td>
                      <td><div className="actions">
                        <button disabled={busy} onClick={() => {
                          setEditing(item.id);
                          setForm({ asset_tag: item.asset_tag, name: item.name, location: item.location, status: item.status });
                        }}>Editar</button>
                        <button className="remove" disabled={busy} onClick={() => remove(item)}>Remover</button>
                      </div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

createRoot(document.getElementById('root')).render(<App />);
