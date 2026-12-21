import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const saoPauloBounds = [[-25.4, -53.2], [-19.7, -44.0]];
const circleStyle = { color: '#4759d0', fillOpacity: 0.15, weight: 2, interactive: false };

export function hasPosition(item) {
  return item?.latitude != null && item?.longitude != null;
}

export function radiusFrom(center, point) {
  return Math.max(1, Math.round(L.latLng(center.latitude, center.longitude).distanceTo(point)));
}

export function readMapView(params) {
  const values = ['lat', 'lng', 'z'].map(key => params.get(key));
  if (values.some(value => !value?.trim())) return null;
  const [lat, lng, zoom] = values.map(Number);
  if (Math.abs(lat) <= 85.05113 && Math.abs(lng) <= 180 &&
      Number.isInteger(zoom) && zoom >= 2 && zoom <= 19) return { lat, lng, zoom };
  return null;
}

export default function PositionMap({ sites, selected, focus, onSelect, onView, onDraw, draft }) {
  const container = useRef(null);
  const map = useRef(null);
  const sitesLayer = useRef(null);
  const editingLayer = useRef(null);
  const readingLayer = useRef(null);
  const [tileError, setTileError] = useState(false);

  useEffect(() => {
    const instance = L.map(container.current, { minZoom: 2, maxZoom: 19 });
    const view = readMapView(new URLSearchParams(location.search));
    if (view) instance.setView([view.lat, view.lng], view.zoom);
    else instance.fitBounds(saoPauloBounds, { padding: [20, 20] });
    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    });
    tiles.on('tileerror', () => setTileError(true));
    tiles.on('tileload', () => setTileError(false));
    tiles.addTo(instance);
    sitesLayer.current = L.layerGroup().addTo(instance);
    editingLayer.current = L.layerGroup().addTo(instance);
    readingLayer.current = L.layerGroup().addTo(instance);
    map.current = instance;
    function publishView() {
      const center = instance.getCenter().wrap();
      onView({ lat: center.lat, lng: center.lng, z: instance.getZoom() });
    }
    instance.on('moveend', publishView);
    const resize = new ResizeObserver(() => instance.invalidateSize({ pan: false }));
    resize.observe(container.current);
    return () => {
      instance.off('moveend', publishView);
      resize.disconnect();
      instance.remove();
    };
  }, [onView]);

  useEffect(() => {
    sitesLayer.current.clearLayers();
    for (const site of sites.filter(hasPosition)) {
      const position = [site.latitude, site.longitude];
      if (site.id !== draft?.id && site.source === 'site' && site.geofence_radius_m > 0) {
        L.circle(position, { ...circleStyle, radius: site.geofence_radius_m }).addTo(sitesLayer.current);
      }
      const label = site.name + ' · ' + site.count + (site.count === 1 ? ' equipamento' : ' equipamentos');
      const tooltip = document.createElement('span');
      tooltip.textContent = label;
      const count = document.createElement('span');
      count.textContent = site.count;
      const width = Math.max(32, count.textContent.length * 10 + 12);
      const marker = L.marker(position, {
        title: label,
        icon: L.divIcon({
          className: 'position-marker position-marker-site' + (site.id === selected ? ' is-selected' : ''),
          html: count,
          iconSize: [width, 30],
          iconAnchor: [width / 2, 34],
          tooltipAnchor: [0, -27],
        }),
      }).bindTooltip(tooltip).on('click', () => onSelect(site.id)).addTo(sitesLayer.current);
      marker.getElement().setAttribute('aria-label', label);
    }
  }, [sites, selected, onSelect, draft?.id]);

  useEffect(() => {
    editingLayer.current.clearLayers();
    if (!hasPosition(draft)) return;
    const position = [draft.latitude, draft.longitude];
    L.circleMarker(position, { ...circleStyle, radius: 5, fillOpacity: 1 }).addTo(editingLayer.current);
    if (Number(draft.radius) > 0) {
      L.circle(position, { ...circleStyle, dashArray: '6 4', radius: Number(draft.radius) }).addTo(editingLayer.current);
    }
  }, [draft]);

  useEffect(() => {
    if (!onDraw) return;
    const instance = map.current;
    const draw = ({ latlng }) => onDraw(latlng.wrap());
    instance.on('click', draw);
    return () => instance.off('click', draw);
  }, [onDraw]);

  useEffect(() => {
    const instance = map.current;
    readingLayer.current.clearLayers();
    if (!focus) return;
    if (focus.state) {
      instance.fitBounds(saoPauloBounds, { padding: [20, 20], animate: false });
    } else if (hasPosition(focus)) {
      const position = [focus.latitude, focus.longitude];
      instance.setView(position, Math.max(instance.getZoom(), 15));
      if (focus.reading) {
        L.circleMarker(position, { ...circleStyle, color: '#6d32ff', radius: 7, fillOpacity: 0.7 }).addTo(readingLayer.current);
      }
    }
  }, [focus]);

  return <div className={'position-map-frame' + (onDraw ? ' is-drawing' : '')}>
    <div className="position-map" ref={container} aria-label="Mapa de sedes" />
    {tileError && <p className="map-tile-status" role="status">Mapa-base temporariamente indisponível. Os pontos registrados continuam disponíveis.</p>}
  </div>;
}
