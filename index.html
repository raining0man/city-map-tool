<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
<meta name="theme-color" content="#0f1117">
<title>Карта города — метки</title>
<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
<link rel="stylesheet" href="style.css">
</head>
<body>

<header class="topbar">
  <div class="topbar-left">
    <button id="btn-menu" class="icon-btn" title="Меню">☰</button>
    <h1 class="title">Карта</h1>
  </div>
  <div class="topbar-right">
    <span id="sync-status" class="sync-status offline" title="Локально">●</span>
    <span id="version-badge" class="version-badge">v0</span>
  </div>
</header>

<main class="main-layout">
  <section class="map-section">
    <div class="map-toolbar">
      <select id="map-select" class="map-select" title="Выбор карты">
        <option value="">— нет карт —</option>
      </select>
      <button id="btn-upload" class="btn btn-primary">+ Карта</button>
      <button id="btn-fit-all" class="btn" title="Показать все метки">🔍</button>
      <button id="btn-delete-map" class="btn btn-danger" title="Удалить карту" disabled>🗑</button>
    </div>
    <div id="map-container" class="map-container">
      <div id="empty-state" class="empty-state">
        <p class="empty-title">Карта не загружена</p>
        <p class="hint">Нажмите «+ Карта», чтобы загрузить изображение или создать интерактивную карту</p>
      </div>
      <div id="map-viewport" class="map-viewport" hidden>
        <img id="map-image" alt="Карта" draggable="false">
        <div id="markers-layer" class="markers-layer"></div>
      </div>
      <div id="leaflet-map" class="leaflet-map" hidden></div>
    </div>
  </section>

  <aside class="sidebar">
    <div class="sidebar-header">
      <h2>Метки <span id="marker-count" class="count">0</span></h2>
      <button id="btn-clear-markers" class="btn btn-ghost" title="Удалить все метки">Очистить</button>
    </div>
    <div id="marker-filters" class="marker-filters"></div>
    <div id="markers-list" class="markers-list">
      <div class="empty-hint">Нажмите на карту, чтобы добавить метку</div>
    </div>
  </aside>
</main>

<dialog id="dialog-upload" class="modal">
  <form method="dialog" class="modal-content" id="upload-form">
    <h3>Новая карта</h3>
    <label class="field">
      <span>Название</span>
      <input type="text" id="upload-name" placeholder="Например: Центр города" required>
    </label>
    <div class="field">
      <span>Тип карты</span>
      <div class="radio-group">
        <label><input type="radio" name="map-type" value="image" checked> Изображение (JPG/PNG)</label>
        <label><input type="radio" name="map-type" value="osm"> Интерактивная карта (OSM)</label>
      </div>
    </div>
    <label class="field" id="file-field">
      <span>Изображение</span>
      <input type="file" id="upload-file" accept="image/*">
      <small class="hint">JPG/PNG. Будет сжато автоматически.</small>
    </label>
    <div class="modal-actions">
      <button type="button" id="upload-cancel" class="btn">Отмена</button>
      <button type="submit" class="btn btn-primary">Создать</button>
    </div>
  </form>
</dialog>

<dialog id="dialog-marker" class="modal">
  <form method="dialog" class="modal-content" id="marker-form">
    <h3 id="marker-title">Метка</h3>
    <label class="field">
      <span>Тип метки</span>
      <select id="marker-type" class="map-select">
        <option value="">— Без типа —</option>
      </select>
    </label>
    <label class="field">
      <span>Комментарий / название</span>
      <textarea id="marker-comment" rows="3" placeholder="Например: Ремонт АКПП..."></textarea>
    </label>

    <div class="field">
      <span>Адрес</span>
      <div style="display:flex;gap:6px;">
        <input type="text" id="marker-address" placeholder="Санкт-Петербург, улица, дом" style="flex:1;">
        <button type="button" id="btn-marker-find" class="btn" title="Найти координаты по адресу">🔍 Найти</button>
      </div>
      <small class="hint" id="marker-address-resolved"></small>
    </div>

    <div class="field">
      <span>Координаты</span>
      <div style="display:flex;gap:6px;align-items:center;">
        <input type="text" id="marker-coords" placeholder="59.9343, 30.3351" style="flex:1;">
        <button type="button" id="btn-marker-reverse" class="btn" title="Определить адрес по координатам">📍 Адрес</button>
      </div>
      <small class="hint" id="marker-precision"></small>
    </div>

    <div class="field">
      <span>Цвет (если нет типа)</span>
      <div id="marker-colors" class="color-picker"></div>
    </div>

    <div class="modal-actions">
      <button type="button" id="marker-cancel" class="btn">Отмена</button>
      <button type="button" id="marker-delete" class="btn btn-danger" hidden>Удалить</button>
      <button type="submit" class="btn btn-primary">Сохранить</button>
    </div>
  </form>
</dialog>

<dialog id="dialog-menu" class="modal">
  <div class="modal-content">
    <h3>Меню</h3>
    <button class="menu-item" id="btn-manage-types">🏷 Управление типами</button>
    <button class="menu-item" id="btn-import-markers">📦 Импорт меток из пакета</button>
    <button class="menu-item" id="btn-export-markers">💾 Экспорт меток по типу</button>
    <button class="menu-item" id="btn-geocode-pending">🎯 Геокодировать помеченные</button>
    <button class="menu-item" id="btn-settings">⚙️ Настройки API</button>
    <button class="menu-item" id="btn-export">📥 Экспорт всей базы (JSON)</button>
    <button class="menu-item" id="btn-import">📤 Импорт всей базы (JSON)</button>
    <div class="modal-actions">
      <button class="btn" id="btn-close-menu">Закрыть</button>
    </div>
  </div>
</dialog>

<dialog id="dialog-types" class="modal">
  <div class="modal-content">
    <h3>Типы меток</h3>
    <div class="field" style="flex-direction: row; gap: 8px;">
      <input type="text" id="new-type-name" placeholder="Название типа..." style="flex:1;">
      <button type="button" id="btn-add-type" class="btn btn-primary">+</button>
    </div>
    <div id="types-list" style="max-height: 200px; overflow-y: auto; display: flex; flex-direction: column; gap: 6px;"></div>
    <div class="modal-actions">
      <button type="button" id="btn-close-types" class="btn">Закрыть</button>
    </div>
  </div>
</dialog>

<dialog id="dialog-settings" class="modal">
  <div class="modal-content">
    <h3>Настройки API</h3>
    <p class="hint">Ключи хранятся только в вашем браузере (localStorage).</p>

    <label class="field">
      <span>Яндекс.Геокодер — API-ключ</span>
      <input type="text" id="key-yandex" placeholder="Вставьте ключ из developer.tech.yandex.ru">
      <small class="hint">Приоритет: 1-й. Точность до дома, есть поле <code>precision</code> (exact/number/near/street).</small>
    </label>

    <label class="field">
      <span>DaData — API-ключ</span>
      <input type="text" id="key-dadata" placeholder="Вставьте API-ключ из dadata.ru">
      <small class="hint">Приоритет: 2-й. Используется Suggestions API (не требует секретного ключа). Поле <code>qc_geo</code> (0 — дом, 1 — ближайший).</small>
    </label>

    <label class="field" style="flex-direction: row; align-items: center; gap: 8px;">
      <input type="checkbox" id="opt-auto-reverse">
      <span>Авто-определять адрес при перетаскивании метки</span>
    </label>

    <div class="modal-actions">
      <button type="button" id="btn-test-keys" class="btn">Проверить ключи</button>
      <button type="button" id="btn-settings-cancel" class="btn">Отмена</button>
      <button type="button" id="btn-settings-save" class="btn btn-primary">Сохранить</button>
    </div>
  </div>
</dialog>

<dialog id="dialog-export-markers" class="modal">
  <div class="modal-content">
    <h3>Экспорт меток по типу</h3>
    <p class="hint" id="export-info"></p>

    <div class="field">
      <span>Формат файла</span>
      <div class="radio-group">
        <label><input type="radio" name="export-format" value="package" checked> Пакет для этого инструмента (импорт обратно)</label>
        <label><input type="radio" name="export-format" value="avito"> Шаблон Авито (Id, Address, Latitude, Longitude, Title, Description)</label>
      </div>
    </div>

    <div class="field">
      <div style="display:flex;gap:8px;">
        <button type="button" id="btn-export-select-all" class="btn" style="font-size:12px;padding:4px 10px;">Выбрать все</button>
        <button type="button" id="btn-export-select-none" class="btn" style="font-size:12px;padding:4px 10px;">Снять все</button>
      </div>
      <div id="export-types-list" style="display:flex;flex-direction:column;gap:6px;max-height:220px;overflow-y:auto;margin-top:6px;"></div>
    </div>
    <div class="modal-actions">
      <button type="button" id="btn-export-cancel" class="btn">Отмена</button>
      <button type="button" id="btn-export-confirm" class="btn btn-primary">Экспортировать</button>
    </div>
  </div>
</dialog>

<input type="file" id="import-file" accept="application/json" hidden>
<input type="file" id="import-markers-file" accept=".json,application/json" hidden>
<div id="toast-container" class="toast-container"></div>

<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script type="module" src="app.js"></script>
</body>
</html>
