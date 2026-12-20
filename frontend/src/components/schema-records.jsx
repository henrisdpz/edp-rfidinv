import { useEffect, useState } from 'react';
import CsvTransfer from './csv-transfer.jsx';
import SearchSelect from './search-select.jsx';

const labels = {
  public_id: 'Identificador público (UUID)', specs: 'Especificações (JSON)',
  operating_hours: 'Horário de funcionamento (JSON)', config: 'Configuração (JSON)',
  location_zone_id: 'Identificador da zona', vehicle_id: 'Veículo', equipment_id: 'Equipamento',
  legal_name: 'Razão social', trade_name: 'Nome fantasia', country: 'País', timezone: 'Fuso horário',
  name: 'Nome', organization_id: 'Organização', code: 'Código', address_line: 'Endereço',
  city: 'Cidade', state_province: 'Estado', latitude: 'Latitude', longitude: 'Longitude',
  email: 'E-mail', phone: 'Telefone', contact_name: 'Contato', location_id: 'Localização',
  fleet_code: 'Código de frota', plate: 'Placa', brand: 'Marca', model: 'Modelo',
  base_location_id: 'Localização base', home_location_id: 'Localização de origem', equipment_category_id: 'Categoria',
  current_location_id: 'Localização atual', current_zone_id: 'Zona atual', current_vehicle_id: 'Veículo atual',
  current_tag_id: 'Tag RFID', epc: 'EPC da tag RFID', supplier_id: 'Fornecedor',
  equipment_model_id: 'Modelo de equipamento', manufacturer: 'Fabricante', model_name: 'Nome do modelo',
  asset_tag: 'Patrimônio', serial_number: 'Número de série', is_critical: 'Crítico',
  requires_calibration: 'Requer calibração', description: 'Descrição', is_active: 'Ativo',
  capacity_vehicles: 'Capacidade de veículos', part_number: 'Código da peça', status: 'Situação',
  condition: 'Condição', changed_at: 'Alterado em', changed_by: 'Usuário', action: 'Ação',
  reader_id: 'Leitor', port_number: 'Porta', is_enabled: 'Habilitada',
  order_number: 'Número da ordem', maintenance_type: 'Tipo de manutenção',
  tax_id: 'Identificação fiscal (tax_id)', website: 'Site', notes: 'Observações', type: 'Tipo', zone_type: 'Tipo de zona',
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
const maintenanceStatuses = {
  SCHEDULED: 'Agendada', IN_PROGRESS: 'Em execução', COMPLETED: 'Concluída',
  CANCELLED: 'Cancelada', OVERDUE: 'Atrasada',
};
const timeZoneOptions = [...new Set([
  'America/Sao_Paulo', 'UTC', ...(Intl.supportedValuesOf?.('timeZone') ?? []),
])].map(value => ({ value, label: value, searchText: value.replaceAll('_', ' ') }));

function display(value) {
  if (value == null || value === '') return '—';
  if (typeof value === 'boolean') return value ? 'Sim' : 'Não';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

function ReferenceSelect({ field, label, value, api, required, disabled, onChange }) {
  const [query, setQuery] = useState(null);
  const [options, setOptions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const selected = value === '' ? null : Number(value);

  useEffect(() => {
    if (query === null && selected === null) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      setError('');
      const params = new URLSearchParams({ q: (query ?? String(selected)).slice(0, 120) });
      if (selected !== null) params.set('selected', selected);
      const path = '/schema/' + field.reference;
      try {
        let rows;
        try {
          rows = await api(path + '/options?' + params, { signal: controller.signal });
        } catch (failure) {
          if (failure.status !== 404) throw failure;
          const data = await api(path + '?limit=100&' + params, { signal: controller.signal });
          rows = data.rows.map(row => ({
            value: row[data.columns[0]],
            label: [row.trade_name ?? row.legal_name ?? row.name ?? row.model_name ?? row.epc,
              row.plate ?? row.asset_tag ?? row.code, row[data.columns[0]]].filter(Boolean).join(' · '),
          }));
        }
        if (!controller.signal.aborted) {
          setOptions(previous => {
            const current = previous.find(option => option.value === selected);
            return current && !rows.some(option => option.value === selected) ? [...rows, current] : rows;
          });
        }
      } catch (failure) {
        if (!controller.signal.aborted) setError(failure.message);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, query === null ? 0 : 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [field.reference, query, selected]);

  return <SearchSelect label={label} value={selected} options={options} required={required}
    disabled={disabled} loading={loading} error={error} emptyLabel={required ? 'Pesquisar e selecionar' : 'Sem vínculo'}
    onChange={id => onChange(id ?? '')} onSearch={setQuery} />;
}

function RecordEditor({ fields, row, api, choiceLabel, onClose, onSave }) {
  const [values, setValues] = useState(() => Object.fromEntries(fields.map(field => {
    const value = row?.[field.name];
    return [field.name, field.type === 'json' && value != null ? JSON.stringify(value, null, 2) : value ?? ''];
  })));
  const [changed, setChanged] = useState(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const payload = Object.fromEntries(fields.flatMap(field => {
        const value = values[field.name];
        if (field.readOnly || (row && !changed.has(field.name))) return [];
        if (value === '' && !row && !field.required) return [];
        if (value === '') return [[field.name, null]];
        if (field.type === 'json') {
          try { return [[field.name, JSON.parse(value)]]; }
          catch { throw new Error('Confira o JSON em ' + labelFor(field.name) + '.'); }
        }
        return [[field.name, field.type === 'number' ? Number(value) : value]];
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
          const locked = field.readOnly || Boolean(row && name === 'organization_id');
          const update = value => {
            setValues(previous => ({ ...previous, [name]: value }));
            setChanged(previous => new Set([...previous, name]));
          };
          const required = row ? field.nullable === false && changed.has(name) : field.required;
          if (name === 'timezone') {
            const value = values[name] || null;
            const options = value && !timeZoneOptions.some(option => option.value === value)
              ? [...timeZoneOptions, { value, label: value }] : timeZoneOptions;
            return <div className="reference-field" key={name}>
              <span>{labelFor(name)}</span>
              <SearchSelect label={labelFor(name)} value={value} options={options} required={Boolean(row) || required}
                disabled={locked || busy} emptyLabel="Padrão: America/Sao_Paulo" onChange={zone => update(zone ?? '')} />
            </div>;
          }
          if (field.reference) return <div className="reference-field" key={name}>
            <span>{labelFor(name)}</span>
            <ReferenceSelect field={field} label={labelFor(name)} value={values[name]} api={api}
              required={required} disabled={locked || busy} onChange={update} />
          </div>;
          return <label key={name}>{field.readOnly ? labelFor(name) + ' (automático)' : labelFor(name)}
            {field.choices ? <select required={required} value={values[name]} onChange={event => update(event.target.value)}>
              {(!row || field.nullable) && <option value="">{required ? 'Selecione' : row ? 'Sem valor' : 'Padrão'}</option>}
              {field.choices.map(choice => <option key={choice} value={choice}>{choiceLabel(name, choice)}</option>)}
            </select> : field.type === 'boolean' ? <select value={String(values[name])} onChange={event => update(event.target.value === '' ? '' : event.target.value === 'true')}>
              {!row && <option value="">Padrão</option>}<option value="true">Sim</option><option value="false">Não</option>
            </select> : field.type === 'json' ? <textarea rows={4} spellCheck={false} value={values[name]}
              placeholder={field.defaulted ? '{}' : undefined} required={required}
              onChange={event => update(event.target.value)} /> :
              <input type={field.type === 'uuid' || field.readOnly ? 'text' : field.type}
                step={field.decimal ? 'any' : undefined}
                required={required} readOnly={locked} value={values[name]}
                placeholder={name === 'country' ? 'Ex.: BR' :
                  !row && (field.readOnly || field.type === 'uuid' && field.defaulted) ? 'Gerado ao salvar' : undefined}
                onChange={event => update(event.target.value)} />}
          </label>;
        })}
        <div className="actions"><button className="primary" disabled={Boolean(row && !changed.size)}>Salvar</button><button type="button" onClick={onClose}>Cancelar</button></div>
      </fieldset>
    </form>
  </section>;
}

export default function SchemaRecords({ identifier, api, sideEditor, onChange }) {
  const [data, setData] = useState(null);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  const [editing, setEditing] = useState(sideEditor ? null : undefined);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState('');
  const path = '/schema/' + identifier;
  const { columns, fields } = data ?? {};
  const legacyOrganization = identifier === 'core.organization' && fields && !fields.some(field => field.name === 'tax_id');
  const hasActions = fields?.some(field => !field.readOnly);
  const choiceLabel = (name, value) => identifier === 'ops.maintenance_order' && name === 'status'
    ? maintenanceStatuses[value] ?? value : value;
  const clearEditing = () => setEditing(sideEditor ? null : undefined);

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
    clearEditing();
    setRevision(current => current + 1);
    onChange?.();
  }

  async function remove(row) {
    const id = row[columns[0]];
    const name = row.name ?? row.trade_name ?? row.legal_name ?? row.model_name ?? row.plate ?? row.asset_tag ?? '#' + id;
    if (!window.confirm('Remover “' + name + '” deste cadastro?')) return;
    setRemoving(true);
    setRemoveError('');
    setNotice('');
    try {
      await api(path + '/' + id, { method: 'DELETE' });
      setEditing(current => current?.[columns[0]] === id ? (sideEditor ? null : undefined) : current);
      setNotice('Registro removido.');
      if (data.rows.length === 1 && offset > 0) setOffset(offset - pageSize);
      setRevision(current => current + 1);
      onChange?.();
    } catch (failure) {
      setRemoveError(failure.message);
    } finally {
      setRemoving(false);
    }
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
    const page = await api(path + '?q=' + encodeURIComponent(query) + '&offset=' + offset).catch(failure => {
      setError('Importação concluída. Falha ao atualizar a lista. ' + failure.message);
      return null;
    });
    if (page) setData(page);
    onChange?.();
    return result;
  }

  return <div className={sideEditor && hasActions ? 'layout schema-editor-layout' : undefined}>
    <section className="panel listing">
      <div className="list-header">
        <form className="actions schema-record-search" onSubmit={event => {
          event.preventDefault();
          clearEditing();
          setQuery(search.trim());
          setOffset(0);
        }}>
          <input type="search" maxLength={120} placeholder="Buscar registros" aria-label="Buscar registros"
            value={search} onChange={event => setSearch(event.target.value)} />
          <button type="submit">Buscar</button>
        </form>
        {hasActions && <button className="primary" onClick={() => {
          setNotice('');
          setEditing(null);
          setRevision(current => current + 1);
        }}>Novo registro</button>}
        {data && <CsvTransfer filename={identifier}
          fields={hasActions && fields.some(field => field.name === columns[0]) ? fields
            : hasActions ? [{ name: columns[0], readOnly: true }, ...fields] : columns.map(name => ({ name }))}
          getRows={exportRows} importRows={hasActions ? importRows : undefined} />}
      </div>
      {notice && <p className="schema-message" role="status">{notice}</p>}
      {removeError && <div className="schema-message error actions">
        <span role="alert">{removeError}</span>
        <button type="button" onClick={() => setRemoveError('')}>Fechar aviso</button>
      </div>}
      {error ? <p className="schema-message error" role="alert">{error}</p> : !data
        ? <p className="list-state" role="status">Carregando registros…</p>
        : data.rows.length === 0 ? <p className="list-state">Nenhum registro encontrado.</p>
          : <div className="table-wrap wide-table-scroll schema-record-scroll" role="region" aria-label="Tabela de registros" tabIndex={0}><table>
            <thead><tr>{columns.map(column => <th key={column}>{labelFor(column)}</th>)}
              {hasActions && <th>Ações</th>}</tr></thead>
            <tbody>{data.rows.map(row => <tr key={row[columns[0]]}>
              {columns.map(column => <td key={column}>{display(choiceLabel(column, row[column]))}</td>)}
              {hasActions && <td><div className="actions">
                <button onClick={() => { setNotice(''); setEditing(row); }}>Editar</button>
                {data.can_remove && identifier !== 'core.equipment' && <button type="button" className="remove" disabled={removing}
                  onClick={() => remove(row)}>Remover</button>}
              </div></td>}
            </tr>)}</tbody>
          </table></div>}
      {data && (offset > 0 || data.has_more) && <footer className="actions schema-message">
        <button disabled={!offset} onClick={() => { clearEditing(); setOffset(offset - pageSize); }}>Anterior</button>
        <button disabled={!data.has_more} onClick={() => { clearEditing(); setOffset(offset + pageSize); }}>Próxima</button>
      </footer>}
    </section>
    {editing !== undefined && data && hasActions && <div>
      {legacyOrganization && <p className="error" role="status">A API em execução ainda usa o formulário antigo. Reinicie-a para editar a identificação fiscal (tax_id).</p>}
      <RecordEditor key={editing?.[data.columns[0]] ?? 'new-' + revision} fields={fields} row={editing} api={api} choiceLabel={choiceLabel}
        onClose={() => { clearEditing(); setRevision(current => current + 1); }} onSave={save} />
    </div>}
  </div>;
}
