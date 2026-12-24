import { initializeApp } from "https://www.gstatic.com/firebasejs/13.2.0/firebase-app.js";
import { getAuth, signInAnonymously, onAuthStateChanged }
  from "https://www.gstatic.com/firebasejs/13.2.0/firebase-auth.js";
import { getFirestore, doc, onSnapshot, setDoc, deleteDoc, getDoc }
  from "https://www.gstatic.com/firebasejs/13.2.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyCI0se4wikT8jZIB_-j1w_Z2_N8iIrWs_s",
  authDomain: "city-map-tool.firebaseapp.com",
  projectId: "city-map-tool",
  storageBucket: "city-map-tool.firebasestorage.app",
  messagingSenderId: "359301791775",
  appId: "1:359301791775:web:662240ce3ada96791c552a"
};
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

let isSaving = false;
let isReady = false;
let mainData = null;
let activeMap = null;
let subscribedMapId = null;
let mainUnsub = null;
let mapUnsub = null;
let editingMarkerId = null;
let pendingCoords = null;
let markerColor = '#e74c3c';

let leafletMap = null;
let leafletMapId = null;
let leafletMarkers = [];

let visibleTypes = new Set();
let knownTypes = new Set();
let currentActiveMapId = null;

const LS_MAIN = 'mapTool:main';
const LS_MAP  = id => `mapTool:map:${id}`;
const LS_GEO  = 'mapTool:geocache';
const COLORS = ['#e74c3c','#3498db','#2ecc71','#f1c40f','#9b59b6','#e67e22','#1abc9c','#34495e'];
const SPB_LAT = 59.9343;
const SPB_LNG = 30.3351;
const SPB_ZOOM = 12;

function uid(prefix) { return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`; }
function esc(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function toast(msg, type='info') {
  const c = document.getElementById('toast-container');
  if (!c) return;
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = msg;
  c.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  const ms = type === 'error' || type === 'warning' ? 6000 : 3000;
  setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 300); }, ms);
}
function setSyncStatus(s) {
  const el = document.getElementById('sync-status');
  if (!el) return;
  el.className = 'sync-status ' + s;
  el.title = { online: 'Синхронизировано', offline: 'Локально (нет сети)', saving: 'Сохранение...', error: 'Ошибка синхронизации' }[s] || '';
}

function cacheMain(d) { try { localStorage.setItem(LS_MAIN, JSON.stringify(d)); } catch(e){} }
function cacheMap(id, d) { try { localStorage.setItem(LS_MAP(id), JSON.stringify(d)); } catch(e){} }
function readCacheMain() { try { const s = localStorage.getItem(LS_MAIN); return s ? JSON.parse(s) : null; } catch(e){ return null; } }
function readCacheMap(id) { try { const s = localStorage.getItem(LS_MAP(id)); return s ? JSON.parse(s) : null; } catch(e){ return null; } }
function readGeoCache() { try { const s = localStorage.getItem(LS_GEO); return s ? JSON.parse(s) : {}; } catch(e){ return {}; } }
function saveGeoCache(c) { try { localStorage.setItem(LS_GEO, JSON.stringify(c)); } catch(e){} }

let progressEl = null;
function showProgress(text) {
  if (!progressEl) {
    progressEl = document.createElement('div');
    progressEl.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:10000;background:var(--bg-3);color:var(--text);border:1px solid var(--border);border-radius:10px;padding:12px 18px;font-size:14px;box-shadow:var(--shadow);max-width:90vw;';
    document.body.appendChild(progressEl);
  }
  progressEl.textContent = text;
}
function hideProgress() { if (progressEl) { progressEl.remove(); progressEl = null; } }
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ===================== GEOCODER =====================
async function fetchJSON(url, ms = 9000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { signal: ctrl.signal, headers: { 'Accept': 'application/json' } });
    if (!r.ok) { console.warn('[geo] HTTP', r.status, url); return null; }
    const txt = await r.text();
    try { return JSON.parse(txt); } catch(e) { console.warn('[geo] bad JSON', txt.slice(0, 120)); return null; }
  } catch(e) {
    console.warn('[geo] fetch error', e.message, url);
    return null;
  } finally { clearTimeout(timer); }
}

async function geocodeAddress(address) {
  const raw = String(address || '').trim();
  if (!raw) return null;
  console.log('[geo] trying:', raw);

  const withCountry = /росси|russia/i.test(raw) ? raw : raw + ', Россия';

  const q1 = encodeURIComponent(withCountry);
  let data = await fetchJSON(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&addressdetails=1&accept-language=ru&countrycodes=ru&q=${q1}`);
  if (Array.isArray(data) && data.length) {
    const d = data[0];
    console.log('[geo] nominatim ok:', d.display_name);
    return { lat: parseFloat(d.lat), lng: parseFloat(d.lon), display: d.display_name, source: 'nominatim' };
  }

  await sleep(1000);

  const q2 = encodeURIComponent(raw);
  data = await fetchJSON(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&addressdetails=1&accept-language=ru&countrycodes=ru&q=${q2}`);
  if (Array.isArray(data) && data.length) {
    const d = data[0];
    console.log('[geo] nominatim-2 ok:', d.display_name);
    return { lat: parseFloat(d.lat), lng: parseFloat(d.lon), display: d.display_name, source: 'nominatim-2' };
  }

  try {
    const url3 = `https://photon.komoot.io/api/?q=${encodeURIComponent(withCountry)}&limit=1&lang=ru`;
    const r3 = await fetch(url3);
    if (r3.ok) {
      const d3 = await r3.json();
      if (d3 && d3.features && d3.features.length) {
        const f = d3.features[0];
        const c = f.geometry.coordinates;
        console.log('[geo] photon ok');
        return { lat: parseFloat(c[1]), lng: parseFloat(c[0]), display: f.properties && f.properties.name, source: 'photon' };
      }
    }
  } catch(e) { console.warn('[geo] photon error', e); }

  console.warn('[geo] not found:', raw);
  return null;
}

// ===================== BOOT =====================
async function boot() {
  const cached = readCacheMain();
  if (cached) {
    mainData = cached; renderMain();
    if (cached.activeMapId) {
      const cm = readCacheMap(cached.activeMapId);
      if (cm) { activeMap = cm; subscribedMapId = cached.activeMapId; renderMap(); }
    }
  }
  setSyncStatus('offline');

  onAuthStateChanged(auth, user => {
    if (user) {
      subscribeMain();
      if (subscribedMapId) subscribeMap(subscribedMapId);
    } else {
      signInAnonymously(auth).catch(e => {
        console.error('Auth failed:', e);
        toast('Ошибка авторизации Firebase. Проверьте интернет или отключите AdBlock.', 'error');
      });
    }
  });
  setTimeout(() => { if (!isReady) { isReady = true; setSyncStatus('offline'); } }, 15000);
}

function subscribeMain() {
  if (mainUnsub) mainUnsub();
  mainUnsub = onSnapshot(doc(db, 'data', 'main'), snap => {
    const data = snap.data();
    if (!data) { if (!isReady) { isReady = true; setSyncStatus('online'); } return; }
    mainData = data; cacheMain(data); isReady = true; setSyncStatus('online'); renderMain();
    if (data.activeMapId !== subscribedMapId) {
      if (data.activeMapId) subscribeMap(data.activeMapId);
      else { activeMap = null; subscribedMapId = null; renderMap(); }
    }
  }, err => { console.error('Main sync error:', err); setSyncStatus('error'); if (!isReady) isReady = true; });
}

function subscribeMap(mapId) {
  if (mapUnsub) { mapUnsub(); mapUnsub = null; }
  subscribedMapId = mapId;
  mapUnsub = onSnapshot(doc(db, 'maps', mapId), snap => {
    const data = snap.data();
    if (!data) return;
    activeMap = data; cacheMap(mapId, data); renderMap();
  }, err => { console.error('Map sync error:', err); setSyncStatus('error'); });
}

async function saveMain(patch) {
  if (!isReady) { toast('Синхронизация ещё не готова', 'error'); return false; }
  const base = mainData || { version: 0, maps: [], activeMapId: null };
  const next = { ...base, ...patch, version: (base.version || 0) + 1, updatedAt: Date.now() };
  setSyncStatus('saving');
  try {
    await setDoc(doc(db, 'data', 'main'), next);
    mainData = next; cacheMain(next); setSyncStatus('online'); return true;
  } catch (e) { console.error(e); setSyncStatus('error'); toast('Ошибка сохранения', 'error'); return false; }
}

async function saveMap(mapId, patch) {
  if (!isReady) { toast('Синхронизация ещё не готова', 'error'); return false; }
  let base = activeMap;
  try {
    const snap = await getDoc(doc(db, 'maps', mapId));
    if (snap.exists()) base = snap.data();
  } catch(e) { console.warn('read fresh error', e); }
  if (!base) base = { id: mapId, version: 0, markers: [], markerTypes: [] };
  const next = { ...base, ...patch, id: mapId, version: (base.version || 0) + 1, updatedAt: Date.now() };
  setSyncStatus('saving');
  try {
    await setDoc(doc(db, 'maps', mapId), next);
    activeMap = next; cacheMap(mapId, next); setSyncStatus('online'); return true;
  } catch (e) { console.error(e); setSyncStatus('error'); toast('Ошибка сохранения карты', 'error'); return false; }
}

function renderMain() {
  const vb = document.getElementById('version-badge');
  if (vb) vb.textContent = 'v' + (mainData?.version || 0);
  const sel = document.getElementById('map-select');
  if (sel) {
    const maps = mainData?.maps || [];
    sel.innerHTML = maps.length
      ? maps.map(m => `<option value="${esc(m.id)}"${m.id === mainData.activeMapId ? ' selected' : ''}>${esc(m.name)}${m.type === 'osm' ? ' 🌐' : ''}</option>`).join('')
      : '<option value="">— нет карт —</option>';
  }
  const btnDel = document.getElementById('btn-delete-map');
  if (btnDel) btnDel.disabled = !mainData?.activeMapId;
}

function renderMap() {
  const emptyEl = document.getElementById('empty-state');
  const vpEl = document.getElementById('map-viewport');
  const leafletEl = document.getElementById('leaflet-map');
  if (!emptyEl || !vpEl || !leafletEl) return;

  if (!activeMap) {
    emptyEl.hidden = false; vpEl.hidden = true; leafletEl.hidden = true;
    renderMarkers(); return;
  }

  if (activeMap.id !== currentActiveMapId) {
    currentActiveMapId = activeMap.id;
    visibleTypes.clear(); visibleTypes.add(''); knownTypes.clear();
    if (!activeMap.markerTypes) activeMap.markerTypes = [];
    activeMap.markerTypes.forEach(t => { visibleTypes.add(t.id); knownTypes.add(t.id); });
  } else {
    if (!activeMap.markerTypes) activeMap.markerTypes = [];
    activeMap.markerTypes.forEach(t => {
      if (!knownTypes.has(t.id)) { knownTypes.add(t.id); visibleTypes.add(t.id); }
    });
  }

  emptyEl.hidden = true;

  if (activeMap.type === 'osm') {
    vpEl.hidden = true; leafletEl.hidden = false;
    initLeafletMap(); renderFilters(); renderLeafletMarkers(); renderMarkerList();
  } else {
    leafletEl.hidden = true; vpEl.hidden = false;
    const img = document.getElementById('map-image');
    if (img && img.src !== activeMap.image) img.src = activeMap.image;
    renderFilters(); renderMarkers();
  }
}

function renderFilters() {
  const container = document.getElementById('marker-filters');
  if (!container || !activeMap) return;
  if (!activeMap.markerTypes) activeMap.markerTypes = [];
  let html = `<label class="filter-label"><input type="checkbox" data-id="" ${visibleTypes.has('') ? 'checked' : ''}> Без типа</label>`;
  activeMap.markerTypes.forEach(t => {
    html += `<label class="filter-label"><input type="checkbox" data-id="${esc(t.id)}" ${visibleTypes.has(t.id) ? 'checked' : ''}> ${esc(t.name)}</label>`;
  });
  container.innerHTML = html;
  container.querySelectorAll('input[type="checkbox"]').forEach(cb => {
    cb.addEventListener('change', e => {
      if (e.target.checked) visibleTypes.add(e.target.dataset.id);
      else visibleTypes.delete(e.target.dataset.id);
      if (activeMap.type === 'osm') renderLeafletMarkers(); else renderMarkers();
      renderMarkerList();
    });
  });
}

function renderTypesList() {
  const list = document.getElementById('types-list');
  if (!list || !activeMap) return;
  if (!activeMap.markerTypes) activeMap.markerTypes = [];
  if (!activeMap.markerTypes.length) { list.innerHTML = '<div class="hint">Нет добавленных типов</div>'; return; }
  list.innerHTML = activeMap.markerTypes.map(t => `
    <div style="display:flex; justify-content:space-between; align-items:center; background:var(--bg-3); padding:8px 12px; border-radius:8px;">
      <span>${esc(t.name)}</span>
      <button class="icon-btn danger" data-id="${esc(t.id)}" title="Удалить">✕</button>
    </div>
  `).join('');
  list.querySelectorAll('button[data-id]').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.id;
      if (!confirm('Удалить тип? У меток этого типа сбросится тип.')) return;
      const newTypes = activeMap.markerTypes.filter(t => t.id !== id);
      const newMarkers = (activeMap.markers || []).map(m => m.typeId === id ? { ...m, typeId: '' } : m);
      if (await saveMap(activeMap.id, { markerTypes: newTypes, markers: newMarkers })) {
        visibleTypes.delete(id); renderTypesList(); renderMap(); toast('Тип удален', 'success');
      }
    });
  });
}

function initLeafletMap() {
  if (typeof L === 'undefined') return;
  const div = document.getElementById('leaflet-map');
  if (!div) return;
  if (leafletMap && leafletMapId === activeMap.id) return;
  if (leafletMap) { leafletMap.remove(); leafletMap = null; }
  div.innerHTML = '';
  leafletMap = L.map(div).setView([SPB_LAT, SPB_LNG], SPB_ZOOM);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(leafletMap);
  leafletMap.on('click', e => { if (activeMap) openMarkerDialog(null, { lat: e.latlng.lat, lng: e.latlng.lng }); });
  leafletMapId = activeMap.id;
}

function renderLeafletMarkers() {
  if (!leafletMap || !activeMap) return;
  leafletMarkers.forEach(m => m.remove());
  leafletMarkers = [];
  const markers = (activeMap.markers || []).filter(m => visibleTypes.has(m.typeId || ''));
  markers.forEach((m, i) => {
    const needs = !!m.needsGeocode;
    const bg = needs ? '#8a93a6' : (m.color || '#e74c3c');
    const num = needs ? '?' : (i + 1);
    const borderStyle = needs ? '2px dashed #fff' : '2px solid #fff';
    const icon = L.divIcon({
      className: 'leaflet-marker-custom',
      html: `<div style="background:${bg};width:26px;height:26px;border-radius:50%;display:flex;align-items:center;justify-content:center;color:#fff;font-weight:700;font-size:12px;border:${borderStyle};box-shadow:0 2px 6px rgba(0,0,0,.5)">${num}</div>`,
      iconSize: [26, 26], iconAnchor: [13, 13]
    });
    const lm = L.marker([m.lat, m.lng], { icon, draggable: true }).addTo(leafletMap);
    const tip = (m.comment ? m.comment : '') || (m.address ? '📍 ' + m.address : '');
    if (tip) lm.bindTooltip(tip, { direction: 'top', offset: [0, -14] });
    lm.on('click', () => openMarkerDialog(m.id));
    lm.on('dragend', async () => {
      const ll = lm.getLatLng();
      const all = [...(activeMap.markers || [])];
      const idx = all.findIndex(x => x.id === m.id);
      if (idx >= 0) {
        all[idx] = { ...all[idx], lat: ll.lat, lng: ll.lng, needsGeocode: false, source: 'manual' };
        const ok = await saveMap(activeMap.id, { markers: all });
        if (ok) toast('Координаты обновлены', 'success');
      }
    });
    leafletMarkers.push(lm);
  });
}

function renderMarkers() {
  const layer = document.getElementById('markers-layer');
  if (layer) {
    layer.innerHTML = '';
    if (activeMap && activeMap.type !== 'osm') {
      const markers = (activeMap.markers || []).filter(m => visibleTypes.has(m.typeId || ''));
      markers.forEach((m, i) => {
        const el = document.createElement('div');
        el.className = 'marker';
        el.dataset.id = m.id;
        el.style.left = (m.x * 100) + '%';
        el.style.top = (m.y * 100) + '%';
        el.style.background = m.color || '#e74c3c';
        el.innerHTML = `<span class="marker-num">${i + 1}</span>`;
        el.title = m.comment || m.address || '';
        el.addEventListener('click', e => { e.stopPropagation(); openMarkerDialog(m.id); });
        layer.appendChild(el);
      });
    }
  }
  renderMarkerList();
}

function renderMarkerList() {
  const list = document.getElementById('markers-list');
  const countEl = document.getElementById('marker-count');
  const allMarkers = activeMap?.markers || [];
  const markers = allMarkers.filter(m => visibleTypes.has(m.typeId || ''));
  if (countEl) countEl.textContent = markers.length;
  if (!list) return;
  if (!markers.length) { list.innerHTML = '<div class="empty-hint">Нет меток для отображения</div>'; return; }

  list.innerHTML = markers.map((m, i) => {
    const typeObj = activeMap.markerTypes?.find(t => t.id === m.typeId);
    const typeHtml = typeObj ? `<div class="marker-type-badge">${esc(typeObj.name)}</div>` : '';
    const needs = !!m.needsGeocode;
    const badgeStyle = needs ? 'background:#8a93a6' : `background:${esc(m.color || '#e74c3c')}`;
    const num = needs ? '?' : (i + 1);
    let bodyHtml;
    if (m.comment) {
      bodyHtml = `<div class="marker-comment">${esc(m.comment)}</div>`;
    } else if (m.address) {
      bodyHtml = `<div class="marker-comment"><span class="muted">📍 ${esc(m.address)}</span></div>`;
    } else {
      bodyHtml = `<div class="marker-comment"><span class="muted">Без комментария</span></div>`;
    }
    const warn = needs ? `<div class="marker-type-badge" style="background:rgba(241,196,15,.2);color:#f1c40f">⚠ нужно уточнить</div>` : '';
    return `
    <div class="marker-item" data-id="${esc(m.id)}">
      <div class="marker-badge" style="${badgeStyle}">${num}</div>
      <div class="marker-body">
        ${typeHtml}${warn}
        ${bodyHtml}
      </div>
      <div class="marker-actions">
        <button class="icon-btn" data-act="edit" title="Изменить">✎</button>
        <button class="icon-btn danger" data-act="del" title="Удалить">✕</button>
      </div>
    </div>`;
  }).join('');

  list.querySelectorAll('.marker-item').forEach(item => {
    const id = item.dataset.id;
    item.querySelector('[data-act="edit"]').addEventListener('click', e => { e.stopPropagation(); openMarkerDialog(id); });
    item.querySelector('[data-act="del"]').addEventListener('click', e => { e.stopPropagation(); deleteMarker(id); });
    item.addEventListener('click', () => {
      const marker = activeMap?.markers.find(m => m.id === id);
      if (marker && activeMap.type === 'osm' && leafletMap) leafletMap.setView([marker.lat, marker.lng], 15);
    });
  });
}

function openMarkerDialog(markerId, coords = null) {
  editingMarkerId = markerId;
  pendingCoords = coords;
  const dlg = document.getElementById('dialog-marker');
  const ta = document.getElementById('marker-comment');
  const typeSelect = document.getElementById('marker-type');
  const titleEl = document.getElementById('marker-title');
  const colorsEl = document.getElementById('marker-colors');
  const delBtn = document.getElementById('marker-delete');
  if (!dlg || !ta || !typeSelect || !titleEl || !colorsEl || !delBtn) return;

  typeSelect.innerHTML = '<option value="">— Без типа —</option>' +
    (activeMap.markerTypes || []).map(t => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('');
  colorsEl.innerHTML = COLORS.map(c => `<button type="button" class="color-dot" data-color="${c}" style="background:${c}"></button>`).join('');

  let addressHint = null;
  if (markerId) {
    const m = (activeMap?.markers || []).find(x => x.id === markerId);
    if (!m) return;
    ta.value = m.comment || ''; typeSelect.value = m.typeId || '';
    markerColor = m.color || '#e74c3c';
    titleEl.textContent = 'Редактировать метку'; delBtn.hidden = false;
    addressHint = m.address || null;
  } else {
    ta.value = ''; typeSelect.value = ''; markerColor = COLORS[0];
    titleEl.textContent = 'Новая метка'; delBtn.hidden = true;
  }

  let addrEl = document.getElementById('marker-address-hint');
  if (addrEl) addrEl.remove();
  if (addressHint) {
    addrEl = document.createElement('div');
    addrEl.id = 'marker-address-hint';
    addrEl.style.cssText = 'font-size:12px;color:var(--muted);margin-top:-8px;';
    addrEl.textContent = '📍 ' + addressHint;
    titleEl.parentNode.insertBefore(addrEl, titleEl.nextSibling);
  }

  colorsEl.querySelectorAll('.color-dot').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.color === markerColor);
    btn.addEventListener('click', () => {
      markerColor = btn.dataset.color;
      colorsEl.querySelectorAll('.color-dot').forEach(b => b.classList.toggle('active', b.dataset.color === markerColor));
    });
  });

  dlg.showModal();
  setTimeout(() => ta.focus(), 50);
}

async function saveMarker() {
  const comment = document.getElementById('marker-comment').value.trim();
  const typeId = document.getElementById('marker-type').value;
  const markers = [...(activeMap?.markers || [])];

  if (editingMarkerId) {
    const idx = markers.findIndex(m => m.id === editingMarkerId);
    if (idx >= 0) {
      const next = { ...markers[idx], comment, color: markerColor, typeId };
      if (next.needsGeocode && pendingCoords) {
        next.lat = pendingCoords.lat; next.lng = pendingCoords.lng;
        next.needsGeocode = false; next.source = 'manual';
      }
      markers[idx] = next;
    }
  } else if (pendingCoords) {
    const newMarker = { id: uid('m'), comment, color: markerColor, typeId, createdAt: Date.now() };
    if (activeMap.type === 'osm') { newMarker.lat = pendingCoords.lat; newMarker.lng = pendingCoords.lng; }
    else { newMarker.x = pendingCoords.x; newMarker.y = pendingCoords.y; }
    markers.push(newMarker);
  }

  document.getElementById('dialog-marker').close();
  editingMarkerId = null; pendingCoords = null;
  if (await saveMap(activeMap.id, { markers })) toast('Сохранено', 'success');
}

async function deleteMarker(id) {
  if (!confirm('Удалить метку?')) return;
  const markers = (activeMap?.markers || []).filter(m => m.id !== id);
  if (await saveMap(activeMap.id, { markers })) toast('Метка удалена', 'success');
}

async function handleUpload(e) {
  e.preventDefault();
  const name = document.getElementById('upload-name').value.trim();
  const mapType = document.querySelector('input[name="map-type"]:checked').value;
  if (!name) { toast('Введите название', 'error'); return; }

  const mapId = uid('map');
  const now = Date.now();
  let mapDoc = { id: mapId, name, type: mapType, markers: [], markerTypes: [], version: 1, updatedAt: now };

  if (mapType === 'image') {
    const file = document.getElementById('upload-file').files[0];
    if (!file) { toast('Выберите изображение', 'error'); return; }
    toast('Сжимаем изображение...');
    try {
      const { dataUrl, width, height } = await compressImage(file);
      mapDoc.image = dataUrl; mapDoc.imageWidth = width; mapDoc.imageHeight = height;
    } catch (err) { console.error(err); toast('Ошибка: ' + err.message, 'error'); return; }
  } else {
    mapDoc.center = { lat: SPB_LAT, lng: SPB_LNG }; mapDoc.zoom = SPB_ZOOM;
  }

  isSaving = true; setSyncStatus('saving');
  try {
    await setDoc(doc(db, 'maps', mapId), mapDoc);
    const maps = [...(mainData?.maps || []), { id: mapId, name, type: mapType, createdAt: now, updatedAt: now }];
    await saveMain({ maps, activeMapId: mapId });
    activeMap = mapDoc; cacheMap(mapId, mapDoc); subscribeMap(mapId); renderMain(); renderMap();
    document.getElementById('upload-form').reset(); document.getElementById('dialog-upload').close();
    toast('Карта создана', 'success');
  } catch (err) { console.error(err); toast('Ошибка: ' + err.message, 'error'); }
  finally { isSaving = false; }
}

function compressImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const MAX = 2000; let w = img.width, h = img.height;
        if (w > MAX || h > MAX) { if (w > h) { h = Math.round(h * MAX / w); w = MAX; } else { w = Math.round(w * MAX / h); h = MAX; } }
        const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
        cv.getContext('2d').drawImage(img, 0, 0, w, h);
        let q = 0.82; let dataUrl = cv.toDataURL('image/jpeg', q);
        while (dataUrl.length > 700_000 && q > 0.35) { q -= 0.08; dataUrl = cv.toDataURL('image/jpeg', q); }
        resolve({ dataUrl, width: w, height: h });
      };
      img.onerror = () => reject(new Error('Ошибка чтения'));
      img.src = reader.result;
    };
    reader.onerror = () => reject(new Error('Ошибка файла')); reader.readAsDataURL(file);
  });
}

async function deleteActiveMap() {
  const id = mainData?.activeMapId;
  if (!id || !confirm('Удалить карту со всеми метками?')) return;
  try {
    isSaving = true; await deleteDoc(doc(db, 'maps', id)); isSaving = false;
    if (mapUnsub) { mapUnsub(); mapUnsub = null; }
    subscribedMapId = null; activeMap = null;
    if (leafletMap) { leafletMap.remove(); leafletMap = null; leafletMapId = null; }
    localStorage.removeItem(LS_MAP(id));
    const maps = (mainData.maps || []).filter(m => m.id !== id);
    const newActive = maps[0]?.id || null;
    await saveMain({ maps, activeMapId: newActive });
    if (newActive) subscribeMap(newActive);
    renderMap(); renderMain(); toast('Карта удалена', 'success');
  } catch (e) { isSaving = false; console.error(e); toast('Ошибка удаления', 'error'); }
}

function switchMap(id) {
  if (!id || id === mainData?.activeMapId) return;
  saveMain({ activeMapId: id });
  const cached = readCacheMap(id);
  if (cached) { activeMap = cached; renderMap(); }
  subscribeMap(id);
}

// ===================== IMPORT MARKERS PACKAGE =====================
async function importMarkersPackage(file) {
  if (!activeMap) { alert('Сначала откройте карту'); return; }
  if (activeMap.type !== 'osm') {
    alert('Импорт меток работает только на интерактивной карте (OSM). Создайте OSM-карту и повторите.');
    return;
  }

  let data;
  try { data = JSON.parse(await file.text()); }
  catch(e) { alert('Неверный JSON: ' + e.message); return; }

  let list = null;
  if (Array.isArray(data)) list = data;
  else if (data && Array.isArray(data.markers)) list = data.markers;
  if (!list || !list.length) { alert('В пакете нет меток'); return; }

  const needGeocode = list.filter(item => !(item && isFinite(Number(item.lat)) && isFinite(Number(item.lng)))).length;
  const msg = needGeocode
    ? `В пакете ${list.length} меток. ${needGeocode} без координат — будут геокодированы через OSM (~${Math.ceil(needGeocode * 2.2)} сек). Продолжить?`
    : `Добавить ${list.length} меток с координатами в текущую карту?`;
  if (!confirm(msg)) return;

  const existing = [...(activeMap.markers || [])];
  const existingById = new Map(existing.map(m => [m.id, m]));

  let added = 0, updated = 0, geocoded = 0, needsFix = 0, skipped = 0;
  const geoCache = readGeoCache();
  let jitterIdx = 0;

  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (!item || typeof item !== 'object') { skipped++; continue; }

    let lat = Number(item.lat), lng = Number(item.lng);
    let hasCoords = isFinite(lat) && isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
    const address = String(item.address || item.title || '').trim();
    let needsGeocode = false;

    if (!hasCoords) {
      if (!address) { skipped++; continue; }
      let c = geoCache[address];
      if (!c) {
        showProgress(`Геокодирование ${i + 1}/${list.length}: ${address.slice(0, 55)}`);
        try { c = await geocodeAddress(address); } catch(e) { console.error('[geo] exception', e); c = null; }
        if (c) { geoCache[address] = { lat: c.lat, lng: c.lng }; saveGeoCache(geoCache); geocoded++; }
        await sleep(1100);
      }
      if (c) { lat = c.lat; lng = c.lng; hasCoords = true; }
      else {
        const angle = jitterIdx * 137.5 * Math.PI / 180;
        const r = 0.002 + jitterIdx * 0.00015;
        lat = SPB_LAT + Math.cos(angle) * r;
        lng = SPB_LNG + Math.sin(angle) * r;
        jitterIdx++;
        needsGeocode = true;
        needsFix++;
      }
    }

    const color = item.color || COLORS[0];
    const comment = item.comment != null ? String(item.comment) : '';
    const typeId = item.typeId != null ? String(item.typeId) : '';
    const id = item.id && existingById.has(item.id) ? item.id : (item.id || uid('m'));

    const marker = {
      id, comment, color, typeId,
      lat, lng, address,
      needsGeocode,
      source: needsGeocode ? 'pending' : 'import',
      createdAt: Date.now()
    };

    if (existingById.has(id)) {
      const idx = existing.findIndex(m => m.id === id);
      existing[idx] = { ...existing[idx], ...marker, createdAt: existing[idx].createdAt || marker.createdAt };
      updated++;
    } else {
      existing.push(marker);
      existingById.set(id, marker);
      added++;
    }
  }

  hideProgress();

  console.log('[import] added:', added, 'updated:', updated, 'geocoded:', geocoded, 'needsFix:', needsFix, 'skipped:', skipped);

  if (!added && !updated) {
    alert(`Ничего не добавлено.\n\nПропущено: ${skipped}\nТребуют уточнения: ${needsFix}\n\nОткройте консоль (F12 → Console).`);
    return;
  }

  const ok = await saveMap(activeMap.id, { markers: existing });
  if (!ok) {
    alert('Не удалось сохранить. Проверьте интернет и статус Firebase (точка справа вверху должна быть зелёной).');
    return;
  }

  toast(`Добавлено ${added}, геокодировано ${geocoded}, требуют уточнения ${needsFix}`, needsFix ? 'warning' : 'success');
}

function importMarkersFile(e) {
  const f = e.target.files[0];
  if (!f) return;
  importMarkersPackage(f).catch(err => { console.error(err); alert('Ошибка импорта: ' + err.message); });
  e.target.value = '';
}

async function geocodePending() {
  if (!activeMap || activeMap.type !== 'osm') { toast('Нужна OSM-карта', 'error'); return; }
  const pending = (activeMap.markers || []).filter(m => m.needsGeocode && m.address);
  if (!pending.length) { toast('Нет меток для геокодирования', 'info'); return; }
  if (!confirm(`Геокодировать ${pending.length} помеченных меток?`)) return;

  const geoCache = readGeoCache();
  const all = [...(activeMap.markers || [])];
  let ok = 0, fail = 0;

  for (let i = 0; i < pending.length; i++) {
    const m = pending[i];
    showProgress(`Геокодирование ${i + 1}/${pending.length}: ${m.address.slice(0, 55)}`);
    let c = geoCache[m.address];
    if (!c) {
      try { c = await geocodeAddress(m.address); } catch(e) { c = null; }
      if (c) { geoCache[m.address] = { lat: c.lat, lng: c.lng }; saveGeoCache(geoCache); }
      await sleep(1100);
    }
    if (c) {
      const idx = all.findIndex(x => x.id === m.id);
      if (idx >= 0) { all[idx] = { ...all[idx], lat: c.lat, lng: c.lng, needsGeocode: false, source: 'geo' }; ok++; }
    } else fail++;
  }
  hideProgress();

  if (ok) {
    const saved = await saveMap(activeMap.id, { markers: all });
    if (saved) toast(`Геокодировано: ${ok}, не найдено: ${fail}`, fail ? 'warning' : 'success');
  } else {
    toast(`Не удалось геокодировать (${fail})`, 'error');
  }
}

// ===================== EXPORT MARKERS BY TYPE =====================
function exportMarkersByTypeDialog() {
  if (!activeMap) { toast('Сначала откройте карту', 'error'); return; }
  const markers = activeMap.markers || [];
  if (!markers.length) { toast('На этой карте нет меток', 'info'); return; }

  const types = activeMap.markerTypes || [];
  const counts = new Map();
  markers.forEach(m => {
    const tid = m.typeId || '';
    counts.set(tid, (counts.get(tid) || 0) + 1);
  });

  const listEl = document.getElementById('export-types-list');
  const infoEl = document.getElementById('export-info');

  let html = '';
  if (counts.has('')) {
    const cnt = counts.get('');
    const checked = visibleTypes.has('') ? 'checked' : '';
    html += `<label style="display:flex;align-items:center;gap:8px;padding:8px 10px;background:var(--bg-3);border-radius:8px;cursor:pointer;">
      <input type="checkbox" data-type="" ${checked}>
      <span style="flex:1;">Без типа</span>
      <span class="count">${cnt}</span>
    </label>`;
  }
  types.forEach(t => {
    const cnt = counts.get(t.id) || 0;
    if (cnt === 0) return;
    const checked = visibleTypes.has(t.id) ? 'checked' : '';
    html += `<label style="display:flex;align-items:center;gap:8px;padding:8px 10px;background:var(--bg-3);border-radius:8px;cursor:pointer;">
      <input type="checkbox" data-type="${esc(t.id)}" ${checked}>
      <span style="flex:1;">${esc(t.name)}</span>
      <span class="count">${cnt}</span>
    </label>`;
  });

  if (!html) { toast('Нет типов с метками', 'info'); return; }

  listEl.innerHTML = html;
  infoEl.textContent = `Всего меток на карте: ${markers.length}. Отметьте типы, которые нужно выгрузить.`;
  document.getElementById('dialog-export-markers').showModal();
}

function doExportMarkersByType() {
  const dialog = document.getElementById('dialog-export-markers');
  const checkboxes = dialog.querySelectorAll('#export-types-list input[type="checkbox"][data-type]');
  const selectedTypes = [];
  checkboxes.forEach(cb => { if (cb.checked) selectedTypes.push(cb.dataset.type); });
  if (!selectedTypes.length) { toast('Ничего не выбрано', 'warning'); return; }

  const typeSet = new Set(selectedTypes);
  const markers = (activeMap.markers || []).filter(m => typeSet.has(m.typeId || ''));
  if (!markers.length) { toast('Нет меток выбранных типов', 'warning'); return; }

  const typeNames = selectedTypes.map(id => {
    if (id === '') return 'Без типа';
    const t = activeMap.markerTypes?.find(x => x.id === id);
    return t ? t.name : id;
  });

  const exported = markers.map(m => {
    const t = activeMap.markerTypes?.find(x => x.id === m.typeId);
    const obj = {
      id: m.id,
      lat: m.lat,
      lng: m.lng,
      address: m.address || '',
      comment: m.comment || '',
      typeId: m.typeId || '',
      typeName: t ? t.name : '',
      color: m.color || '#e74c3c'
    };
    if (m.needsGeocode) obj.needsGeocode = true;
    if (m.x != null && m.y != null) { obj.x = m.x; obj.y = m.y; }
    return obj;
  });

  const pkg = {
    type: 'avito-markers-package',
    version: 1,
    exportedAt: new Date().toISOString(),
    mapId: activeMap.id,
    mapName: activeMap.name,
    filterTypeIds: selectedTypes,
    filterTypeNames: typeNames,
    count: exported.length,
    markers: exported
  };

  const blob = new Blob([JSON.stringify(pkg, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = typeNames.map(n => n.replace(/[^\wа-яё\-]+/gi, '_')).join('_').slice(0, 60) || 'markers';
  a.href = url;
  a.download = `markers_${safeName}_${new Date().toISOString().slice(0,10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  toast(`Экспортировано ${exported.length} меток`, 'success');
  dialog.close();
}

function fitAll() {
  if (!leafletMap || !activeMap) return;
  const markers = (activeMap.markers || []).filter(m => visibleTypes.has(m.typeId || ''));
  if (!markers.length) { toast('Нет меток', 'info'); return; }
  const pts = markers.map(m => [m.lat, m.lng]).filter(p => isFinite(p[0]) && isFinite(p[1]));
  if (!pts.length) { toast('Нет координат', 'info'); return; }
  leafletMap.fitBounds(L.latLngBounds(pts), { padding: [40, 40], maxZoom: 16 });
}

// ===================== EVENTS =====================
function bindEvents() {
  const on = (id, ev, fn) => { const el = document.getElementById(id); if (el) el.addEventListener(ev, fn); };

  on('map-image', 'click', (e) => {
    if (!activeMap || activeMap.type === 'osm') return;
    const img = document.getElementById('map-image'); const r = img.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width; const y = (e.clientY - r.top) / r.height;
    if (x >= 0 && x <= 1 && y >= 0 && y <= 1) openMarkerDialog(null, { x, y });
  });

  on('btn-upload', 'click', () => {
    const form = document.getElementById('upload-form');
    const fileInp = document.getElementById('upload-file');
    const fileFld = document.getElementById('file-field');
    if (form) form.reset(); if (fileInp) fileInp.required = true;
    if (fileFld) fileFld.style.display = 'flex';
    const dlg = document.getElementById('dialog-upload'); if (dlg) dlg.showModal();
  });

  document.querySelectorAll('input[name="map-type"]').forEach(radio => {
    radio.addEventListener('change', e => {
      const isImage = e.target.value === 'image';
      const fileFld = document.getElementById('file-field');
      const fileInp = document.getElementById('upload-file');
      if (fileFld) fileFld.style.display = isImage ? 'flex' : 'none';
      if (fileInp) fileInp.required = isImage;
    });
  });

  on('upload-cancel', 'click', () => document.getElementById('dialog-upload')?.close());
  on('upload-form', 'submit', handleUpload);
  on('map-select', 'change', e => switchMap(e.target.value));
  on('btn-delete-map', 'click', deleteActiveMap);
  on('btn-fit-all', 'click', fitAll);

  on('marker-form', 'submit', e => { e.preventDefault(); saveMarker(); });
  on('marker-cancel', 'click', () => {
    document.getElementById('dialog-marker')?.close(); editingMarkerId = null; pendingCoords = null;
  });
  on('marker-delete', 'click', () => {
    const id = editingMarkerId; document.getElementById('dialog-marker')?.close(); editingMarkerId = null;
    if (id) deleteMarker(id);
  });

  on('btn-clear-markers', 'click', async () => {
    if (!activeMap?.markers?.length) return;
    if (!confirm('Удалить все метки на этой карте?')) return;
    if (await saveMap(activeMap.id, { markers: [] })) toast('Метки очищены', 'success');
  });

  on('btn-menu', 'click', () => document.getElementById('dialog-menu')?.showModal());
  on('btn-close-menu', 'click', () => document.getElementById('dialog-menu')?.close());
  on('btn-manage-types', 'click', () => {
    document.getElementById('dialog-menu')?.close(); renderTypesList(); document.getElementById('dialog-types')?.showModal();
  });
  on('btn-close-types', 'click', () => document.getElementById('dialog-types')?.close());

  on('btn-import-markers', 'click', () => {
    document.getElementById('dialog-menu')?.close();
    document.getElementById('import-markers-file')?.click();
  });
  on('import-markers-file', 'change', importMarkersFile);

  on('btn-export-markers', 'click', () => {
    document.getElementById('dialog-menu')?.close();
    exportMarkersByTypeDialog();
  });
  on('btn-export-cancel', 'click', () => document.getElementById('dialog-export-markers')?.close());
  on('btn-export-confirm', 'click', doExportMarkersByType);
  on('btn-export-select-all', 'click', () => {
    document.querySelectorAll('#export-types-list input[type="checkbox"]').forEach(cb => cb.checked = true);
  });
  on('btn-export-select-none', 'click', () => {
    document.querySelectorAll('#export-types-list input[type="checkbox"]').forEach(cb => cb.checked = false);
  });

  on('btn-geocode-pending', 'click', () => {
    document.getElementById('dialog-menu')?.close();
    geocodePending();
  });

  on('btn-add-type', 'click', async () => {
    const input = document.getElementById('new-type-name');
    if (!input) return;
    const name = input.value.trim(); if (!name) return;
    const newType = { id: uid('t'), name };
    const newTypes = [...(activeMap.markerTypes || []), newType];
    if (await saveMap(activeMap.id, { markerTypes: newTypes })) {
      input.value = ''; visibleTypes.add(newType.id); knownTypes.add(newType.id);
      renderTypesList(); renderMap(); toast('Тип добавлен', 'success');
    }
  });

  on('btn-export', 'click', () => {
    const payload = { main: mainData, maps: {} };
    for (const m of (mainData?.maps || [])) { const c = readCacheMap(m.id); if (c) payload.maps[m.id] = c; }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob); const a = document.createElement('a');
    a.href = url; a.download = `city-map-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click(); URL.revokeObjectURL(url); toast('Экспорт готов', 'success');
    document.getElementById('dialog-menu')?.close();
  });

  on('btn-import', 'click', () => document.getElementById('import-file')?.click());
  on('import-file', 'change', async e => {
    const f = e.target.files[0];
    if (f) {
      try {
        const data = JSON.parse(await f.text());
        if (!data.main || !data.maps) throw new Error('Неверный формат файла');
        if (!confirm('Импорт заменит текущие данные. Продолжить?')) return;
        isSaving = true;
        for (const [id, mapDoc] of Object.entries(data.maps)) { await setDoc(doc(db, 'maps', id), mapDoc); cacheMap(id, mapDoc); }
        await setDoc(doc(db, 'data', 'main'), data.main); isSaving = false;
        mainData = data.main; cacheMain(mainData); renderMain();
        if (mainData.activeMapId) subscribeMap(mainData.activeMapId);
        toast('Импорт завершён', 'success');
      } catch (e) { isSaving = false; console.error(e); toast('Ошибка: ' + e.message, 'error'); }
    }
    e.target.value = ''; document.getElementById('dialog-menu')?.close();
  });

  window.addEventListener('online', () => { if (isReady) setSyncStatus('online'); });
  window.addEventListener('offline', () => setSyncStatus('offline'));
}

bindEvents();
boot();
