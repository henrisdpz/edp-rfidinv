import { useEffect, useState } from 'react';
import CsvTransfer from './csv-transfer.jsx';

const labels = {
  legal_name: 'Razão social', trade_name: 'Nome fantasia', country: 'País', timezone: 'Fuso horário',
  name: 'Nome', organization_id: 'Organização', code: 'Código', address_line: 'Endereço',
  city: 'Cidade', state_province: 'Estado', latitude: 'Latitude', longitude: 'Longitude',
  email: 'E-mail', phone: 'Telefone', contact_name: 'Contato', location_id: 'Localização',
  fleet_code: 'Código de frota', plate: 'Placa', brand: 'Marca', model: 'Modelo',
  base_location_id: 'Sede base', home_location_id: 'Sede de origem', equipment_category_id: 'Categoria',
  equipment_model_id: 'Modelo de equipamento', manufacturer: 'Fabricante', model_name: 'Nome do modelo',
  asset_tag: 'Patrimônio', serial_number: 'Número de série', is_critical: 'Crítico',
  requires_calibration: 'Requer calibração', description: 'Descrição', is_active: 'Ativo',
  capacity_vehicles: 'Capacidade de veículos', part_number: 'Código da peça', status: 'Situação',
  condition: 'Condição', changed_at: 'Alterado em', changed_by: 'Usuário', action: 'Ação',
  reader_id: 'Leitor', port_number: 'Porta', is_enabled: 'Habilitada', equipment_id: 'Equipamento',
  order_number: 'Número da ordem', maintenance_type: 'Tipo de manutenção', vehicle_id: 'Veículo',
  tax_id: 'Identificação fiscal', website: 'Site', notes: 'Observações', type: 'Tipo', zone_type: 'Tipo de zona',
  has_rfid_coverage: 'Cobertura RFID', parent_location_id: 'Localização superior', postal_code: 'CEP',
  number: 'Número', complement: 'Complemento', district: 'Bairro', geofence_radius_m: 'Raio da área (m)',
  cost_center: 'Centro de custo', opened_on: 'Data de abertura', closed_on: 'Data de fechamento',
  category: 'Categoria', ownership_type: 'Tipo de propriedade', year_manufacture: 'Ano de fabricação',
  year_model: 'Ano do modelo', chassis_vin: 'Chassi', color: 'Cor',
  capacity_kg: 'Capacidade (kg)', capacity_m3: 'Capacidade (m³)', seats: 'Assentos',
  acquisition_cost: 'Custo de aquisição', currency: 'Moeda', acquired_on: 'Data de aquisição',
  insurance_policy_number: 'Apólice do seguro', insurance_expires_on: 'Vencimento do seguro',
  licensing_expires_on: 'Vencimento do licenciamento', sold_on: 'Data de venda',
  calibration_interval_days: 'Intervalo de calibração (dias)', maintenance_interval_days: 'Intervalo de manutenção (dias)',
  weight_kg: 'Peso (kg)', length_mm: 'Comprimento (mm)', width_mm: 'Largura (mm)', height_mm: 'Altura (mm)',
  unit_cost: 'Custo unitário', datasheet_url: 'Link da ficha técnica',
  memory_user_bits: 'Memória do usuário (bits)', printed_code: 'Código impresso', lot_number: 'Lote',
  is_locked: 'Bloqueada', retired_reason: 'Motivo da desativação', battery_pct: 'Bateria (%)',
  reader_type: 'Tipo de leitor', ip_address: 'Endereço IP', mac_address: 'Endereço MAC',
  port: 'Porta de rede', firmware_version: 'Versão do firmware', antenna_count: 'Número de antenas',
  max_tx_power_dbm: 'Potência máxima (dBm)', default_direction: 'Sentido padrão', installed_on: 'Data de instalação',
  warranty_expires_on: 'Fim da garantia', zone_id: 'Zona', gain_dbi: 'Ganho (dBi)', tx_power_dbm: 'Potência (dBm)',
  rx_sensitivity_dbm: 'Sensibilidade (dBm)', beam_angle_deg: 'Ângulo do feixe (°)', mounting_position: 'Posição de montagem',
  mounting_height_cm: 'Altura de montagem (cm)', azimuth_deg: 'Azimute (°)', tilt_deg: 'Inclinação (°)', cable_loss_db: 'Perda no cabo (dB)',
};
const labelFor = name => labels[name] ?? name.replaceAll('_', ' ');
const pageSize = 25;

function display(value) {
  if (value == null || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Sim' : 'Não';
  return String(value);
}

function RecordEditor({ fields, row, api, onClose, onSave }) {
  const [values, setValues] = useState(() => Object.fromEntries(fields.map(field => [field.name, row?.[field.name] ?? ''])));
  const [references, setReferences] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const targets = Array.from(new Set(fields.map(field => field.reference).filter(Boolean)));
    Promise.allSettled(targets.map(async target => [target, await api('/schema/' + target + '?limit=100', { signal: controller.signal })]))
      .then(results => {
        if (!controller.signal.aborted) {
          setReferences(Object.fromEntries(results.flatMap(result => result.status === 'fulfilled' ? [result.value] : [])));
        }
      });
    return () => controller.abort();
  }, []);

  async function submit(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const payload = Object.fromEntries(fields.flatMap(field => {
        const value = values[field.name];
        if (value === '' && !row && !field.required) return [];
        if (value === '' && field.type === 'boolean') return [];
        return [[field.name, value === '' ? null : field.type === 'number' ? Number(value) : value]];
      }));
      await onSave(payload);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return <section className="panel settings-panel schema-record-editor">
    <h2>{row ? 'Editar registro' : 'Novo registro'}</h2>
    {error && <p className="error" role="alert">{error}</p>}
    <form onSubmit={submit}>
      <fieldset disabled={busy}>
        {fields.map(field => {
          const name = field.name;
          const locked = Boolean(row && name === 'organization_id');
          const entries = references[field.reference];
          const update = value => setValues(previous => ({ ...previous, [name]: value }));
          return <label key={name}>{labelFor(name)}
            {field.choices ? <select required={field.required} value={values[name]} onChange={event => update(event.target.value)}>
              {!row && <option value="">{field.required ? 'Selecione' : 'Padrão'}</option>}
              {field.choices.map(choice => <option key={choice} value={choice}>{choice}</option>)}
            </select> : field.type === 'boolean' ? <select value={String(values[name])} onChange={event => update(event.target.value === '' ? '' : event.target.value === 'true')}>
              {!row && <option value="">Padrão</option>}<option value="true">Sim</option><option value="false">Não</option>
            </select> : <>
              <input type={field.reference ? 'text' : field.type}
                inputMode={field.reference ? 'numeric' : undefined}
                pattern={field.reference ? '[0-9]+' : undefined}
                step={field.decimal ? 'any' : undefined}
                required={field.required} readOnly={locked} maxLength={1000} value={values[name]}
                list={field.reference ? 'schema-ref-' + name : undefined} onChange={event => update(event.target.value)} />
              {field.reference && <datalist id={'schema-ref-' + name}>
                {entries?.rows.map(item => <option key={item[entries.columns[0]]} value={item[entries.columns[0]]}
                  label={[item.name ?? item.legal_name ?? item.model_name, item.code].filter(Boolean).join(' · ')} />)}
              </datalist>}
            </>}
          </label>;
        })}
        <div className="actions"><button className="primary">Salvar</button><button type="button" onClick={onClose}>Cancelar</button></div>
      </fieldset>
    </form>
  </section>;
}

export default function SchemaRecords({ identifier, api }) {
  const [data, setData] = useState(null);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const [editing, setEditing] = useState(undefined);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const path = '/schema/' + identifier;
  const { columns, fields } = data ?? {};
  const hasActions = Boolean(fields?.length);

  useEffect(() => {
    const controller = new AbortController();
    setData(null);
    setError('');
    const params = new URLSearchParams({ q: query, offset });
    api(path + '?' + params, { signal: controller.signal })
      .then(response => { if (!controller.signal.aborted) setData(response); })
      .catch(failure => { if (!controller.signal.aborted) setError(failure.message); });
    return () => controller.abort();
  }, [identifier, query, offset, revision]);

  async function save(values) {
    const id = editing?.[data.columns[0]];
    await api(id == null ? path : path + '/' + id, {
      method: id == null ? 'POST' : 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(values),
    });
    setNotice('Registro salvo.');
    setEditing(undefined);
    setRevision(current => current + 1);
  }

  async function exportRows() {
    const rows = [];
    let page;
    do {
      page = await api(path + '?limit=100&offset=' + rows.length);
      rows.push(...page.rows);
    } while (page.has_more);
    return rows;
  }

  async function importRows(rows) {
    const result = await api(path + '/import', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(rows),
    });
    const page = await api(path + '?q=' + encodeURIComponent(query) + '&offset=' + offset).catch(() => null);
    if (page) setData(page);
    return result;
  }

  return <>
    <section className="panel listing">
      <div className="list-header">
        <form className="actions schema-record-search" onSubmit={event => {
          event.preventDefault();
          setEditing(undefined);
          setQuery(search.trim());
          setOffset(0);
        }}>
          <input type="search" maxLength={120} placeholder="Buscar registros" aria-label="Buscar registros"
            value={search} onChange={event => setSearch(event.target.value)} />
          <button type="submit">Buscar</button>
        </form>
        {data && <CsvTransfer filename={identifier}
          fields={hasActions ? [{ name: columns[0], readOnly: true }, ...fields] : columns.map(name => ({ name }))}
          getRows={exportRows} importRows={hasActions ? importRows : undefined} />}
        {hasActions && <button className="primary" onClick={() => { setNotice(''); setEditing(null); }}>Novo registro</button>}
      </div>
      {notice && <p className="schema-message" role="status">{notice}</p>}
      {error ? <p className="schema-message error" role="alert">{error}</p> : !data
        ? <p className="list-state" role="status">Carregando registros…</p>
        : data.rows.length === 0 ? <p className="list-state">Nenhum registro encontrado.</p>
          : <div className="table-wrap"><table>
            <thead><tr>{columns.map(column => <th key={column}>{labelFor(column)}</th>)}
              {hasActions && <th>Ações</th>}</tr></thead>
            <tbody>{data.rows.map(row => <tr key={row[columns[0]]}>
              {columns.map(column => <td key={column}>{display(row[column])}</td>)}
              {hasActions && <td><button onClick={() => { setNotice(''); setEditing(row); }}>Editar</button></td>}
            </tr>)}</tbody>
          </table></div>}
      {data && (offset > 0 || data.has_more) && <footer className="actions schema-message">
        <button disabled={!offset} onClick={() => { setEditing(undefined); setOffset(offset - pageSize); }}>Anterior</button>
        <button disabled={!data.has_more} onClick={() => { setEditing(undefined); setOffset(offset + pageSize); }}>Próxima</button>
      </footer>}
    </section>
    {editing !== undefined && data && <RecordEditor key={editing?.[data.columns[0]] ?? 'new'}
      fields={fields} row={editing} api={api} onClose={() => setEditing(undefined)} onSave={save} />}
  </>;
}
