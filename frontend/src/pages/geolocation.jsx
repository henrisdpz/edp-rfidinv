import { useCallback, useEffect, useMemo, useState } from 'react';
import { Building2, Link2, LocateFixed, RotateCcw } from 'lucide-react';
import SearchSelect, { searchKey } from '../components/search-select.jsx';
import PageHeader from '../components/page-header.jsx';
import { statuses } from '../equipment.js';
import PositionMap, { hasPosition, radiusFrom } from './position-map.jsx';
import './geolocation.css';

const sources = { gps: 'GPS do dispositivo', site: 'Coordenadas da sede', location: 'Coordenadas da localização superior' };
const staleAfterMs = 7 * 24 * 60 * 60 * 1000;
const dateFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const initialResults = { assets: [], sites: [] };
const filters = ['site', 'category', 'status', 'vehicle', 'age'];
const formatDate = value => dateFormat.format(new Date(value));

function writeMapParams(changes) {
  const url = new URL(location.href);
  for (const [key, value] of Object.entries(changes)) {
    if (value == null || value === '') url.searchParams.delete(key);
    else url.searchParams.set(key, value);
  }
  if (url.href !== location.href) window.history.replaceState(window.history.state, '', url);
}

function choices(assets, key, label) {
  return [...new Map(assets.filter(asset => asset[key]).map(asset => [asset[key], asset[label]]))]
    .sort(([, left], [, right]) => left.localeCompare(right, 'pt-BR'));
}

function positionAge(asset, now) {
  if (!asset.read_at) return 'never';
  return now - Date.parse(asset.read_at) >= staleAfterMs ? 'stale' : 'recent';
}

function FilterChip({ field, label, options, value, onChange }) {
  return <select className="geo-filter" aria-label={label} data-active={Boolean(value)} value={value}
    onChange={event => onChange(field, event.target.value)}>
    <option value="">{label}</option>
    {value && !options.some(([id]) => id === value) && <option value={value}>Opção indisponível</option>}
    {options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
  </select>;
}

function AssetList({ items, busy, onHistory, now }) {
  return <ul className="position-results">
    {items.map(asset => <li key={asset.equipment_id}>
      <div className="position-result">
        <strong>{asset.name}</strong>
        <small>{asset.asset_tag} · {asset.site ?? 'Sem sede'}</small>
        {asset.read_at && <small>{formatDate(asset.read_at)}</small>}
        {positionAge(asset, now) === 'stale' &&
          <small className="position-stale">Posição antiga</small>}
      </div>
      <button type="button" disabled={busy} onClick={() => onHistory(asset)}>Histórico</button>
    </li>)}
  </ul>;
}

function currentCoordinates() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Este navegador não oferece acesso ao GPS.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ latitude: coords.latitude, longitude: coords.longitude }),
      () => reject(new Error('Não foi possível obter a posição. Confira a permissão do navegador ou use a localização cadastrada.')),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 0 },
    );
  });
}

export default function GeolocationPage({ api, canEdit, canEditGeofence }) {
  const [data, setData] = useState(initialResults);
  const [query, setQuery] = useState(() => new URLSearchParams(location.search).get('q')?.slice(0, 120) ?? '');
  const [active, setActive] = useState(() => {
    const params = new URLSearchParams(location.search);
    return Object.fromEntries(filters.map(key => [key, params.get(key) ?? '']));
  });
  const [selectedSite, setSelectedSite] = useState(() => new URLSearchParams(location.search).get('base'));
  const [focus, setFocus] = useState(null);
  const [positionHistory, setPositionHistory] = useState(null);
  const [selectedAsset, setSelectedAsset] = useState(null);
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const refresh = useCallback(async () => {
    const response = await api('/geolocation/search');
    setData(response);
    return response;
  }, [api]);

  useEffect(() => {
    refresh().catch(failure => setError(failure.message)).finally(() => setBusy(false));
  }, [refresh]);

  const saveView = useCallback(({ lat, lng, z }) => {
    writeMapParams({ lat: lat.toFixed(6), lng: lng.toFixed(6), z });
  }, []);

  const selectSite = useCallback(id => {
    setSelectedSite(id);
    setPositionHistory(null);
    setDraft(null);
    setFocus(null);
    writeMapParams({ base: id });
  }, []);

  function changeFilter(field, value) {
    setActive(current => ({ ...current, [field]: value }));
    writeMapParams({ [field]: value });
    if (field === 'site') selectSite(null);
  }

  function changeQuery(value) {
    setQuery(value);
    writeMapParams({ q: value });
  }

  const { matchingAssets, visibleSites, now } = useMemo(() => {
    const now = Date.now();
    const term = searchKey(query);
    const matchingAssets = data.assets.filter(asset =>
      [asset.name, asset.asset_tag, asset.site, asset.location_name, asset.place, asset.plate, asset.category]
        .some(value => searchKey(value).includes(term)) &&
      (!active.site || (asset.site_id ?? 'none') === active.site) &&
      (!active.category || (asset.category_id ?? 'none') === active.category) &&
      (!active.status || asset.status === active.status) &&
      (!active.vehicle || (asset.vehicle_id ?? 'none') === active.vehicle) &&
      (!active.age || active.age === positionAge(asset, now))
    );
    const counts = new Map();
    for (const asset of matchingAssets) {
      counts.set(asset.site_id, (counts.get(asset.site_id) ?? 0) + 1);
    }
    const filterEquipment = active.category || active.status || active.vehicle || active.age;
    const visibleSites = data.sites
      .filter(site => (!active.site || site.id === active.site) &&
        (counts.has(site.id) || (!filterEquipment &&
          [site.name, site.location_name].some(value => searchKey(value).includes(term)))))
      .map(site => ({ ...site, count: counts.get(site.id) ?? 0 }));
    return { matchingAssets, visibleSites, now };
  }, [active, data, query]);
  const site = data.sites.find(item => item.id === selectedSite);
  const listedAssets = site ? matchingAssets.filter(asset => asset.site_id === site.id) : matchingAssets;
  const withReadings = listedAssets.filter(asset => asset.read_at)
    .sort((a, b) => Date.parse(a.read_at) - Date.parse(b.read_at));
  const neverRead = listedAssets.filter(asset => !asset.read_at);
  const assetOptions = useMemo(() => data.assets.map(asset => ({
    value: asset.equipment_id, label: asset.asset_tag + ' · ' + asset.name,
  })), [data.assets]);

  async function openHistory(asset) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const readings = await api('/geolocation/assets/' + asset.equipment_id + '/history');
      setPositionHistory({ asset, readings });
      setFocus(null);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  async function record(useGps) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const body = useGps ? await currentCoordinates() : {};
      await api('/geolocation/assets/' + selectedAsset + '/readings', { method: 'POST', body: JSON.stringify(body) });
      setNotice('Leitura registrada.');
      try {
        const updated = await refresh();
        const asset = updated.assets.find(item => item.equipment_id === selectedAsset);
        selectSite(asset?.site_id ?? null);
      } catch (failure) {
        setError('A leitura foi salva. ' + failure.message);
      }
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  function showSite(item) {
    selectSite(item.id);
    if (hasPosition(item)) setFocus(item);
  }

  function startEditing() {
    const own = site.source === 'site';
    setDraft({
      id: site.id,
      latitude: own ? site.latitude : null,
      longitude: own ? site.longitude : null,
      radius: site.geofence_radius_m > 0 ? String(site.geofence_radius_m) : '',
      mode: own ? 'radius' : 'center',
    });
    if (hasPosition(site)) setFocus({ ...site });
  }

  function draw(latLng) {
    setDraft(current => current.mode === 'center' ? {
      ...current, latitude: latLng.lat, longitude: latLng.lng, mode: 'radius',
    } : { ...current, radius: String(radiusFrom(current, latLng)) });
  }

  async function saveArea(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api('/records/location/' + draft.id, {
        method: 'PATCH',
        body: JSON.stringify({
          latitude: Number(draft.latitude.toFixed(6)),
          longitude: Number(draft.longitude.toFixed(6)),
          geofence_radius_m: draft.radius === '' ? null : Number(draft.radius),
        }),
      });
      setDraft(null);
      setNotice('Área da sede atualizada.');
      try { await refresh(); }
      catch (failure) { setError('A área foi salva. ' + failure.message); }
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(location.href);
      setNotice('Link do mapa copiado.');
    } catch {
      setNotice('Copie a URL na barra de endereço para compartilhar o mapa.');
    }
  }

  const chipOptions = {
    site: [...data.sites.map(item => [item.id, item.name]), ['none', 'Sem sede']],
    category: [...choices(data.assets, 'category_id', 'category'), ['none', 'Sem categoria']],
    status: Object.entries(statuses),
    vehicle: [...choices(data.assets, 'vehicle_id', 'plate'), ['none', 'Sem veículo']],
    age: [['recent', 'Menos de 7 dias'], ['stale', '7 dias ou mais'], ['never', 'Nunca lidos']],
  };
  const chipLabels = { site: 'Sede', category: 'Categoria', status: 'Status', vehicle: 'Veículo', age: 'Idade da posição' };

  return <>
    <PageHeader context="Inventário / Posições registradas" title="Geolocalização">
      <button type="button" className="with-icon" onClick={() => setFocus({ state: true })}><RotateCcw aria-hidden="true" /> São Paulo</button>
      <button type="button" className="with-icon" onClick={copyLink}><Link2 aria-hidden="true" /> Copiar link do mapa</button>
    </PageHeader>
    <div className="geo-filters" role="group" aria-label="Filtros do mapa">
      <input type="search" aria-label="Buscar equipamento ou sede" placeholder="Nome, patrimônio ou sede"
        maxLength={120} value={query} onChange={event => changeQuery(event.target.value)} />
      {filters.map(field => <FilterChip key={field} field={field} label={chipLabels[field]}
        options={chipOptions[field]} value={active[field]} onChange={changeFilter} />)}
    </div>
    {error && <p role="alert" className="error">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    <div className="geolocation-layout">
      <PositionMap sites={visibleSites} selected={selectedSite} focus={focus} onSelect={selectSite}
        onView={saveView} draft={draft} onDraw={draft && !busy ? draw : null} />
      <aside className="panel geolocation-side">
        {positionHistory ? <>
          <button type="button" onClick={() => { setPositionHistory(null); setFocus(null); }}>Voltar à lista</button>
          <h2>Histórico de {positionHistory.asset.name}</h2>
          {positionHistory.readings.length ? <ul className="position-results">
            {positionHistory.readings.map(item => <li key={item.id}>
              <button type="button" className="position-result" onClick={() => setFocus({ ...item, reading: true })}>
                <strong>{formatDate(item.read_at)}</strong>
                <small>{item.place} · {sources[item.source]}</small>
                <small>{item.latitude.toFixed(5)}, {item.longitude.toFixed(5)}</small>
              </button>
            </li>)}
          </ul> : <p>Nenhuma leitura registrada.</p>}
        </> : <>
          {site ? <>
            <button type="button" onClick={() => selectSite(null)}>Todas as sedes</button>
            <h2>{site.name}</h2>
            <small>{listedAssets.length} {listedAssets.length === 1 ? 'equipamento' : 'equipamentos'}
              {!hasPosition(site) && ' · Sem coordenadas'}
              {site.source === 'site' && site.geofence_radius_m > 0 && ' · Raio de ' + site.geofence_radius_m + ' m'}
            </small>
            {canEditGeofence && (draft ? <form className="geo-area-form" onSubmit={saveArea}>
              <p>{draft.mode === 'center' ? 'Clique no mapa para marcar o centro da sede.' : 'Clique no limite da área no mapa ou informe o raio em metros.'}</p>
              <button type="button" disabled={busy} onClick={() => setDraft({ ...draft, mode: 'center' })}>Marcar centro no mapa</button>
              <label>Raio da sede (m)<input type="number" min="1" max="20000000" step="1"
                value={draft.radius} disabled={busy} onChange={event => setDraft({ ...draft, radius: event.target.value })} /></label>
              <div className="actions">
                <button type="submit" className="primary" disabled={busy || !hasPosition(draft)}>Salvar área</button>
                <button type="button" disabled={busy} onClick={() => setDraft(null)}>Cancelar</button>
              </div>
            </form> : <button type="button" className="geo-edit-area" disabled={busy} onClick={startEditing}>Editar área da sede</button>)}
          </> : <>
            <h2>Sedes</h2>
            {visibleSites.length ? <ul className="position-results geo-sites">
              {visibleSites.map(item => <li key={item.id}>
                <button type="button" className="position-result" onClick={() => showSite(item)}>
                  <strong className="with-icon"><Building2 aria-hidden="true" />{item.name}</strong>
                  <small>{item.count} {item.count === 1 ? 'equipamento' : 'equipamentos'}
                    {!hasPosition(item) && ' · Sem coordenadas'}</small>
                </button>
              </li>)}
            </ul> : <p>{busy ? 'Carregando sedes…' : 'Nenhuma sede encontrada.'}</p>}
          </>}
          {!!withReadings.length && <section aria-label="Equipamentos com posição">
            <h2>Posição mais antiga primeiro</h2>
            <AssetList items={withReadings} busy={busy} onHistory={openHistory} now={now} />
          </section>}
          {!!neverRead.length && <section aria-label="Equipamentos nunca lidos">
            <h2>Nunca lidos ({neverRead.length})</h2>
            <AssetList items={neverRead} busy={busy} onHistory={openHistory} now={now} />
          </section>}
          {!busy && !listedAssets.length && <p>Nenhum equipamento encontrado.</p>}
          {canEdit && <section className="record-position">
            <h2>Registrar leitura</h2>
            <div className="reference-field"><span>Ativo</span>
              <SearchSelect label="Ativo" value={selectedAsset} disabled={busy} onChange={setSelectedAsset}
                options={assetOptions} />
            </div>
            <div className="actions">
              <button type="button" className="primary" disabled={busy || !selectedAsset} onClick={() => record(false)}>Usar localização cadastrada</button>
              <button type="button" className="with-icon" disabled={busy || !selectedAsset} onClick={() => record(true)}>
                <LocateFixed aria-hidden="true" />Usar GPS agora
              </button>
            </div>
          </section>}
        </>}
      </aside>
    </div>
  </>;
}
