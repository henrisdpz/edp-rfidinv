import { useState } from 'react';
import { Building2, MapPin, Truck } from 'lucide-react';
import CsvTransfer from '../components/csv-transfer.jsx';

export const catalogTypes = {
  location: { title: 'Localizações principais', singular: 'Localização principal', icon: MapPin },
  site: { title: 'Localizações vinculadas', singular: 'Localização', icon: Building2, parent: 'location' },
  vehicle: { title: 'Veículos', singular: 'Veículo', icon: Truck, parent: 'site' },
};

const emptyForm = { name: '', parent_id: '', plate: '', latitude: '', longitude: '' };

export function CatalogPage({ kind, entries, onChange, api, canEdit }) {
  const type = catalogTypes[kind];
  const [form, setForm] = useState(emptyForm);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const parents = entries.filter(entry => entry.kind === type.parent);
  const items = entries.filter(entry => entry.kind === kind);
  const byId = new Map(parents.map(entry => [entry.id, entry]));
  const path = '/catalog/' + kind;
  const csvFields = [
    { name: 'id', readOnly: true },
    { name: 'name', required: true },
    ...(type.parent ? [{ name: 'parent_id', type: 'number', required: true }] : []),
    ...(kind === 'vehicle' ? [{ name: 'plate', required: true }] :
      ['latitude', 'longitude'].map(name => ({ name, type: 'number', decimal: true }))),
  ];

  async function importCsv(rows) {
    const result = await api(path + '/import', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(rows),
    });
    const refreshed = await api('/catalog').catch(failure => {
      setError('Importação concluída. Falha ao atualizar a lista. ' + failure.message);
      return null;
    });
    if (refreshed) onChange(refreshed);
    return result;
  }

  function reset() {
    setForm(emptyForm);
    setEditing(null);
  }

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const coordinates = kind === 'vehicle' ? {} : {
        latitude: form.latitude === '' ? null : Number(form.latitude),
        longitude: form.longitude === '' ? null : Number(form.longitude),
      };
      if ((coordinates.latitude === null) !== (coordinates.longitude === null)) {
        throw new Error('Informe latitude e longitude juntas.');
      }
      const item = await api(editing === null ? path : path + '/' + editing, {
        method: editing === null ? 'POST' : 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: form.name, plate: form.plate,
          parent_id: form.parent_id ? Number(form.parent_id) : null, ...coordinates }),
      });
      onChange(previous => [...previous.filter(entry => entry.kind !== kind || entry.id !== item.id), item]
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')));
      reset();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(item) {
    if (!window.confirm('Remover “' + item.name + '”?')) return;
    setBusy(true);
    setError('');
    try {
      await api(path + '/' + item.id, { method: 'DELETE' });
      onChange(previous => previous.filter(entry => entry.kind !== kind || entry.id !== item.id));
      if (editing === item.id) reset();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return <>
    {error && <p className="error" role="alert">{error}</p>}
    <div className={canEdit ? 'layout' : undefined}>
      <section className="panel listing">
        <div className="list-header">
          <CsvTransfer filename={kind} fields={csvFields} getRows={() => items} importRows={canEdit ? importCsv : undefined} />
        </div>
        {items.length ? <div className="table-wrap"><table>
          <thead><tr><th>Nome</th>{type.parent && <th>{catalogTypes[type.parent].singular}</th>}
            {kind === 'vehicle' ? <th>Placa</th> : <th>Coordenadas</th>}{canEdit && <th>Ações</th>}</tr></thead>
          <tbody>{items.map(item => <tr key={item.id}>
            <td>{item.name}</td>{type.parent && <td>{byId.get(item.parent_id)?.name}</td>}
            {kind === 'vehicle' ? <td><code>{item.plate}</code></td> : <td>
              {item.latitude == null ? '—' : <code>{item.latitude}, {item.longitude}</code>}
            </td>}
            {canEdit && <td><div className="actions">
              <button disabled={busy} onClick={() => {
                setEditing(item.id);
                setForm({ name: item.name, parent_id: item.parent_id ?? '', plate: item.plate,
                  latitude: item.latitude ?? '', longitude: item.longitude ?? '' });
                setError('');
              }}>Editar</button>
              <button className="remove" disabled={busy} onClick={() => remove(item)}>Remover</button>
            </div></td>}
          </tr>)}</tbody>
        </table></div> : <p className="list-state">Nenhum cadastro encontrado.</p>}
      </section>
      {canEdit && <section className="panel settings-panel">
        <h2>{editing === null ? 'Cadastrar' : 'Editar'} {type.singular.toLocaleLowerCase('pt-BR')}</h2>
        <form onSubmit={save}>
          <fieldset disabled={busy}>
            <label>Nome<input required maxLength={120} value={form.name}
              onChange={event => setForm({ ...form, name: event.target.value })} /></label>
            {type.parent && <label>{catalogTypes[type.parent].singular}
              <select required value={form.parent_id} onChange={event => setForm({ ...form, parent_id: event.target.value })}>
                <option value="">Selecione</option>
                {parents.map(parent => <option key={parent.id} value={parent.id}>{parent.name}</option>)}
              </select>
              {!parents.length && <small>Cadastre primeiro em {catalogTypes[type.parent].title}.</small>}
            </label>}
            {kind === 'vehicle' && <label>Placa<input required maxLength={16} value={form.plate}
              onChange={event => setForm({ ...form, plate: event.target.value })} /></label>}
            {kind !== 'vehicle' && <div className="coordinate-fields">
              <label>Latitude<input type="number" step="any" min="-90" max="90" value={form.latitude}
                onChange={event => setForm({ ...form, latitude: event.target.value })} /></label>
              <label>Longitude<input type="number" step="any" min="-180" max="180" value={form.longitude}
                onChange={event => setForm({ ...form, longitude: event.target.value })} /></label>
            </div>}
            <div className="actions">
              <button className="primary" disabled={Boolean(type.parent && !parents.length)}>{editing === null ? 'Cadastrar' : 'Salvar'}</button>
              {editing !== null && <button type="button" onClick={reset}>Cancelar</button>}
            </div>
          </fieldset>
        </form>
      </section>}
    </div>
  </>;
}
