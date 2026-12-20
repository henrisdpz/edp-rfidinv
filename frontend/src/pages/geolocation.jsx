import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Building2, Clock3, LocateFixed, MapPin, Search } from 'lucide-react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import SearchSelect from '../components/search-select.jsx';

const sources = { gps: 'GPS do dispositivo', site: 'Coordenadas da localização', location: 'Coordenadas da localização superior' };
const staleAfterMs = 7 * 24 * 60 * 60 * 1000;
const dateFormat = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const initialResults = { assets: [], sites: [] };
const hasPosition = item => item.latitude != null && item.longitude != null;
const isStale = item => item.read_at && Date.now() - Date.parse(item.read_at) >= staleAfterMs;
const formatDate = value => value ? dateFormat.format(new Date(value)) : 'Sem leitura registrada';
const searchKey = value => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR').trim();

function popupContent(point, onHistory) {
  const root = document.createElement('div');
  root.className = 'position-popup';
  const title = document.createElement('strong');
  title.textContent = point.name;
  root.append(title);
  for (const text of [point.place, point.read_at && formatDate(point.read_at), sources[point.source]]) {
    if (!text) continue;
    const line = document.createElement('p');
    line.textContent = text;
    root.append(line);
  }
  if (point.kind === 'asset' && isStale(point)) {
    const notice = document.createElement('p');
    notice.className = 'position-stale';
    notice.textContent = 'Posição antiga · 7 dias ou mais';
    root.append(notice);
  }
  if (point.kind === 'asset') {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Ver histórico';
    button.addEventListener('click', () => onHistory(point));
    root.append(button);
  }
  return root;
}

function PositionMap({ points, focus, onHistory }) {
  const container = useRef(null);
  const map = useRef(null);
  const layer = useRef(null);
  const markers = useRef(new Map());
  const [tileError, setTileError] = useState(false);

  useEffect(() => {
    const instance = L.map(container.current).setView([-15.7, -47.9], 4);
    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    });
    tiles.on('tileerror', () => setTileError(true));
    tiles.on('tileload', () => setTileError(false));
    tiles.addTo(instance);
    layer.current = L.layerGroup().addTo(instance);
    map.current = instance;
    const resize = new ResizeObserver(() => instance.invalidateSize({ pan: false }));
    resize.observe(container.current);
    return () => {
      resize.disconnect();
      instance.remove();
    };
  }, []);

  useEffect(() => {
    layer.current.clearLayers();
    markers.current.clear();
    const bounds = L.latLngBounds([]);
    for (const point of points) {
      const latLng = [point.latitude, point.longitude];
      const variant = point.kind === 'asset' && isStale(point) ? 'stale' : point.kind;
      const marker = L.marker(latLng, {
        title: point.name,
        alt: point.name,
        icon: L.divIcon({
          className: 'position-marker position-marker-' + variant,
          iconSize: [19, 19],
          iconAnchor: [9, 9],
          popupAnchor: [0, -11],
        }),
      }).bindPopup(popupContent(point, onHistory)).addTo(layer.current);
      bounds.extend(latLng);
      markers.current.set(point.key, marker);
    }
    if (bounds.isValid()) map.current.fitBounds(bounds, { padding: [32, 32], maxZoom: 15, animate: false });
  }, [points, onHistory]);

  useEffect(() => {
    const marker = markers.current.get(focus?.key);
    if (!marker) return;
    map.current.setView(marker.getLatLng(), Math.max(map.current.getZoom(), 15), { animate: false });
    marker.openPopup();
  }, [focus, points]);

  return <div className="position-map-frame">
    <div className="position-map" ref={container} aria-label="Mapa de posições registradas" />
    {tileError && <p className="map-tile-status" role="status">Mapa-base temporariamente indisponível. Os pontos registrados continuam disponíveis.</p>}
  </div>;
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

export default function GeolocationPage({ api, canEdit }) {
  const [data, setData] = useState(initialResults);
  const [query, setQuery] = useState('');
  const [appliedQuery, setAppliedQuery] = useState('');
  const [focus, setFocus] = useState(null);
  const [history, setHistory] = useState(null);
  const [assetOptions, setAssetOptions] = useState([]);
  const [selectedAsset, setSelectedAsset] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function refresh(term, centerResult = false) {
    const response = await api('/geolocation/search?q=' + encodeURIComponent(term));
    if (!term) setAssetOptions(response.assets.map(asset => ({
      value: asset.equipment_id, label: asset.asset_tag + ' · ' + asset.name,
    })));
    setData(response);
    setAppliedQuery(term);
    if (centerResult) {
      const eligible = [
        ...response.assets.filter(hasPosition).map(item => ({ ...item, key: 'asset-' + item.equipment_id })),
        ...response.sites.filter(hasPosition).map(item => ({ ...item, key: 'site-' + item.id })),
      ];
      const exact = eligible.filter(item => [item.name, item.asset_tag ?? '']
        .some(value => searchKey(value) === searchKey(term)));
      const target = exact.length === 1 ? exact[0] : eligible.length === 1 ? eligible[0] : null;
      setFocus(target ? { key: target.key } : null);
    }
  }

  useEffect(() => {
    setBusy(true);
    refresh('').catch(failure => setError(failure.message)).finally(() => setBusy(false));
  }, []);

  async function search(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try { await refresh(query.trim(), true); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  const openHistory = useCallback(async asset => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const readings = await api('/geolocation/assets/' + asset.equipment_id + '/history');
      setHistory({ asset, readings });
      setFocus(null);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }, [api]);

  async function record(useGps) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const body = useGps ? await currentCoordinates() : {};
      await api('/geolocation/assets/' + selectedAsset + '/readings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    } catch (failure) {
      setError(failure.message);
      setBusy(false);
      return;
    }
    setNotice('Leitura registrada.');
    try {
      await refresh('');
      setQuery('');
      setFocus({ key: 'asset-' + selectedAsset });
    } catch (failure) {
      setError('A leitura foi salva. ' + failure.message);
    } finally {
      setBusy(false);
    }
  }

  const points = useMemo(() => history
    ? history.readings.map(item => ({ ...item, name: history.asset.name, key: 'reading-' + item.id, kind: 'reading' }))
    : [
      ...data.sites.filter(hasPosition).map(item => ({ ...item, place: item.location_name, key: 'site-' + item.id, kind: 'site' })),
      ...data.assets.filter(hasPosition).map(item => ({ ...item, key: 'asset-' + item.equipment_id, kind: 'asset' })),
    ], [data, history]);

  return <>
    <header className="inventory-header">
      <div><p className="eyebrow">Inventário / Posições registradas</p><h1>Geolocalização</h1></div>
    </header>
    {error && <p role="alert" className="error">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    <div className="geolocation-layout">
      <PositionMap points={points} focus={focus} onHistory={openHistory} />
      <aside className="panel geolocation-side">
        {history ? <>
          <button type="button" onClick={() => { setHistory(null); setFocus({ key: 'asset-' + history.asset.equipment_id }); }}>
            Voltar ao mapa
          </button>
          <h2>Histórico de {history.asset.name}</h2>
          {history.readings.length ? <ul className="position-results">
            {history.readings.map(item => <li key={item.id}>
              <button type="button" className="position-result" onClick={() => setFocus({ key: 'reading-' + item.id })}>
                <strong>{formatDate(item.read_at)}</strong>
                <small>{item.place} · {sources[item.source]}</small>
                <small>{item.latitude.toFixed(5)}, {item.longitude.toFixed(5)}</small>
              </button>
            </li>)}
          </ul> : <p>Nenhuma leitura registrada.</p>}
        </> : <>
          <form className="map-search" onSubmit={search}>
            <label>Buscar ativo ou localização<input type="search" maxLength={120} value={query}
              placeholder="Nome, patrimônio ou localização" onChange={event => setQuery(event.target.value)} /></label>
            <button type="submit" className="with-icon" disabled={busy}><Search aria-hidden="true" />Buscar</button>
          </form>
          <p className="position-stale"><Clock3 aria-hidden="true" /> Posição antiga a partir de 7 dias</p>
          {appliedQuery && <p>Resultados para “{appliedQuery}”</p>}
          <ul className="position-results">
            {data.assets.map(asset => <li key={'asset-' + asset.equipment_id}>
              <button type="button" className="position-result" disabled={!hasPosition(asset)}
                onClick={() => setFocus({ key: 'asset-' + asset.equipment_id })}>
                <strong className="with-icon"><MapPin aria-hidden="true" />{asset.name}</strong>
                <small>{asset.asset_tag} · {formatDate(asset.read_at)}</small>
                {isStale(asset) && <small className="position-stale">Posição antiga</small>}
              </button>
              <button type="button" disabled={busy} onClick={() => openHistory(asset)}>Histórico</button>
            </li>)}
            {data.sites.map(site => <li key={'site-' + site.id}>
              <button type="button" className="position-result" disabled={!hasPosition(site)}
                onClick={() => setFocus({ key: 'site-' + site.id })}>
                <strong className="with-icon"><Building2 aria-hidden="true" />{site.name}</strong>
                <small>{site.location_name} · {sources[site.source] ?? 'Sem coordenadas'}</small>
              </button>
            </li>)}
          </ul>
          {!data.assets.length && !data.sites.length && <p role="status">{busy ? 'Carregando posições…' : 'Nenhum ativo ou localização encontrada.'}</p>}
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
