(function () {
  'use strict';

  var Storage = window.PuenteStorage;
  if (!Storage) {
    return;
  }

  function $(id) {
    return document.getElementById(id);
  }

  // DOM references
  var statusBadge = $('status-badge');
  var btnRoomPill = $('btn-room-pill');
  var currentRoomLabel = $('current-room-label');
  var roomLockIcon = $('room-lock-icon');
  var btnOpenQr = $('btn-open-qr');
  var btnOpenSettings = $('btn-open-settings');

  var roomGate = $('room-gate');
  var gateTitle = $('gate-title');
  var gateSubtitle = $('gate-subtitle');
  var roomForm = $('room-form');
  var inputRoomCode = $('input-room-code');
  var btnGenerateRoom = $('btn-generate-room');
  var inputRoomPin = $('input-room-pin');
  var gateError = $('gate-error');
  var btnEnterRoom = $('btn-enter-room');

  var workspace = $('workspace');
  var composerCard = $('composer-card');
  var composerExtras = $('composer-extras');
  var btnToggleExtras = $('btn-toggle-extras');
  var itemForm = $('item-form');
  var inputEditId = $('input-edit-id');
  var inputItemTitle = $('input-item-title');
  var inputItemTags = $('input-item-tags');
  var inputItemText = $('input-item-text');
  var btnPasteClipboard = $('btn-paste-clipboard');
  var btnCancelEdit = $('btn-cancel-edit');
  var btnSaveItem = $('btn-save-item');
  var inputSearch = $('input-search');
  var itemsCount = $('items-count');
  var tagFilters = $('tag-filters');
  var itemsList = $('items-list');
  var emptyState = $('empty-state');
  var emptyStateText = $('empty-state-text');

  var modalQr = $('modal-qr');
  var btnCloseQr = $('btn-close-qr');
  var qrContainer = $('qr-container');
  var qrPinOptionWrap = $('qr-pin-option-wrap');
  var checkQrIncludePin = $('check-qr-include-pin');
  var inputShareUrl = $('input-share-url');
  var btnCopyShareUrl = $('btn-copy-share-url');
  var btnSwitchRoom = $('btn-switch-room');

  var modalSettings = $('modal-settings');
  var btnCloseSettings = $('btn-close-settings');
  var settingsForm = $('settings-form');
  var selectStorageMode = $('select-storage-mode');
  var firebaseFields = $('firebase-fields');
  var inputFirebaseUrl = $('input-firebase-url');
  var inputFirebaseToken = $('input-firebase-token');
  var btnTestFirebase = $('btn-test-firebase');
  var firebaseTestStatus = $('firebase-test-status');
  var btnSaveSettings = $('btn-save-settings');
  var btnClearLocal = $('btn-clear-local');

  var toastContainer = $('toast-container');

  // Application state
  var config = Storage.getConfig();
  var adapter = Storage.createAdapter(config);
  var unsubscribe = null;
  var currentRoom = '';
  var currentPin = '';
  var currentRoomHasPin = false;
  var allItems = [];
  var searchQuery = '';
  var activeTag = '';

  function showToast(message, type) {
    if (!toastContainer) {
      return;
    }
    var toast = document.createElement('div');
    toast.className = 'toast' + (type ? ' toast-' + type : '');
    toast.textContent = message;
    toastContainer.appendChild(toast);
    setTimeout(function () {
      if (toast.parentNode) {
        toast.parentNode.removeChild(toast);
      }
    }, 2600);
  }

  function updateStatusBadge(status) {
    if (!statusBadge) {
      return;
    }
    var map = {
      local: { cls: 'status-local', label: 'Local' },
      online: { cls: 'status-online', label: 'En línea' },
      syncing: { cls: 'status-syncing', label: 'Sincronizando…' },
      error: { cls: 'status-error', label: 'Error nube' }
    };
    var info = map[status] || map.local;
    statusBadge.className = 'status-badge ' + info.cls;
    statusBadge.textContent = info.label;
  }

  function normalizeForSearch(str) {
    return String(str || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
  }

  function parseTags(raw) {
    var parts = String(raw || '').split(',');
    var seen = {};
    var result = [];
    for (var i = 0; i < parts.length; i++) {
      var tag = parts[i].trim().toLowerCase();
      if (tag && !seen[tag]) {
        seen[tag] = true;
        result.push(tag);
      }
    }
    return result;
  }

  function formatTime(ts) {
    if (!ts) {
      return '';
    }
    var diff = Math.floor((Date.now() - ts) / 1000);
    if (diff < 60) {
      return 'Ahora';
    }
    if (diff < 3600) {
      return 'Hace ' + Math.floor(diff / 60) + ' min';
    }
    if (diff < 86400) {
      return 'Hace ' + Math.floor(diff / 3600) + ' h';
    }
    try {
      return new Date(ts).toLocaleDateString('es-AR', {
        day: '2-digit',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch (_err) {
      return '';
    }
  }

  async function copyToClipboard(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (_err) {
        // Fall through to execCommand fallback
      }
    }
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      ta.style.top = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return Boolean(ok);
    } catch (_err) {
      return false;
    }
  }

  function getBaseUrl() {
    if (window.location.protocol === 'file:') {
      return window.location.href.split('?')[0].split('#')[0];
    }
    return window.location.origin + window.location.pathname;
  }

  function buildShareUrl(roomCode, includePin) {
    var url = getBaseUrl() + '?room=' + encodeURIComponent(roomCode);
    if (includePin && currentPin) {
      url += '&pin=' + encodeURIComponent(currentPin);
    }
    return url;
  }

  function syncBrowserUrl(roomCode) {
    try {
      var nextUrl = roomCode ? buildShareUrl(roomCode, false) : getBaseUrl();
      window.history.replaceState(null, '', nextUrl);
    } catch (_err) {
      // Ignore on restricted file:// origins
    }
  }

  function cleanupSubscription() {
    if (typeof unsubscribe === 'function') {
      unsubscribe();
      unsubscribe = null;
    }
  }

  function showGate(prefillRoom, errorMsg, subtitleMsg) {
    if (roomGate) {
      roomGate.hidden = false;
    }
    if (workspace) {
      workspace.hidden = true;
    }
    if (inputRoomCode && typeof prefillRoom === 'string') {
      inputRoomCode.value = prefillRoom;
    }
    if (gateError) {
      gateError.textContent = errorMsg || '';
      gateError.hidden = !errorMsg;
    }
    if (gateSubtitle && subtitleMsg) {
      gateSubtitle.textContent = subtitleMsg;
    } else if (gateSubtitle) {
      gateSubtitle.textContent =
        'Ingresá un código de sala compartido para ver y enviar textos.';
    }
    if (prefillRoom && inputRoomPin) {
      inputRoomPin.focus();
    } else if (inputRoomCode) {
      inputRoomCode.focus();
    }
  }

  async function enterRoom(rawRoom, rawPin, options) {
    var opts = options || {};
    var roomCode = Storage.sanitizeRoomCode(rawRoom);
    var pin = String(rawPin || '');

    if (!roomCode) {
      showGate('', 'Ingresá un código de sala válido.');
      return false;
    }

    if (btnEnterRoom) {
      btnEnterRoom.disabled = true;
    }
    if (gateError) {
      gateError.textContent = '';
      gateError.hidden = true;
    }

    try {
      var meta = await adapter.getRoomMeta(roomCode);

      if (!meta) {
        var newPinHash = await Storage.hashPin(roomCode, pin);
        var newMeta = newPinHash
          ? { pinHash: newPinHash, createdAt: Date.now() }
          : { createdAt: Date.now() };
        await adapter.setRoomMeta(roomCode, newMeta);
        currentRoomHasPin = Boolean(newPinHash);
      } else if (meta.pinHash) {
        var enteredHash = await Storage.hashPin(roomCode, pin);
        if (!pin || enteredHash !== meta.pinHash) {
          var msg = opts.silentNoPin && !pin
            ? 'Esta sala está protegida con PIN. Ingresalo para continuar.'
            : 'PIN incorrecto para esta sala.';
          showGate(roomCode, msg);
          return false;
        }
        currentRoomHasPin = true;
      } else {
        currentRoomHasPin = false;
      }

      currentRoom = roomCode;
      currentPin = pin;
      Storage.saveLastRoom(roomCode);

      if (currentRoomLabel) {
        currentRoomLabel.textContent = roomCode;
      }
      if (roomLockIcon) {
        roomLockIcon.hidden = !currentRoomHasPin;
      }
      if (roomGate) {
        roomGate.hidden = true;
      }
      if (workspace) {
        workspace.hidden = false;
      }
      if (gateError) {
        gateError.textContent = '';
        gateError.hidden = true;
      }
      if (inputRoomPin) {
        inputRoomPin.value = '';
      }

      syncBrowserUrl(roomCode);
      resetItemForm();

      cleanupSubscription();
      unsubscribe = adapter.subscribe(
        roomCode,
        function onItems(items) {
          allItems = Array.isArray(items) ? items : [];
          renderAll();
        },
        updateStatusBadge
      );

      return true;
    } catch (_err) {
      showGate(
        roomCode,
        'No se pudo acceder a la sala. Revisá tu conexión o configuración.'
      );
      updateStatusBadge(adapter.mode === 'firebase' ? 'error' : 'local');
      return false;
    } finally {
      if (btnEnterRoom) {
        btnEnterRoom.disabled = false;
      }
    }
  }

  function autoResizeTextarea() {
    if (!inputItemText) {
      return;
    }
    inputItemText.style.height = 'auto';
    inputItemText.style.height = Math.min(inputItemText.scrollHeight, 260) + 'px';
  }

  function expandComposer() {
    if (composerCard) {
      composerCard.classList.remove('is-collapsed');
    }
    autoResizeTextarea();
  }

  function collapseComposer(force) {
    if (!force) {
      var hasContent = Boolean(
        (inputItemText && inputItemText.value.trim()) ||
        (inputItemTitle && inputItemTitle.value.trim()) ||
        (inputItemTags && inputItemTags.value.trim()) ||
        (inputEditId && inputEditId.value.trim())
      );
      if (hasContent) {
        return;
      }
    }
    if (composerCard) {
      composerCard.classList.add('is-collapsed');
    }
    if (composerExtras) {
      composerExtras.hidden = true;
    }
    if (btnToggleExtras) {
      btnToggleExtras.setAttribute('aria-expanded', 'false');
      btnToggleExtras.textContent = '+ Título / etiquetas';
    }
    if (inputItemText) {
      inputItemText.style.height = 'auto';
    }
  }

  function resetItemForm() {
    if (inputEditId) {
      inputEditId.value = '';
    }
    if (inputItemTitle) {
      inputItemTitle.value = '';
    }
    if (inputItemTags) {
      inputItemTags.value = '';
    }
    if (inputItemText) {
      inputItemText.value = '';
    }
    if (btnCancelEdit) {
      btnCancelEdit.hidden = true;
    }
    if (btnSaveItem) {
      btnSaveItem.textContent = 'Guardar';
    }
    collapseComposer(true);
  }

  function startEdit(item) {
    if (!item) {
      return;
    }
    if (inputEditId) {
      inputEditId.value = item.id;
    }
    if (inputItemTitle) {
      inputItemTitle.value = item.title || '';
    }
    if (inputItemTags) {
      inputItemTags.value = Array.isArray(item.tags) ? item.tags.join(', ') : '';
    }
    if (inputItemText) {
      inputItemText.value = item.text || '';
    }
    if (btnCancelEdit) {
      btnCancelEdit.hidden = false;
    }
    if (btnSaveItem) {
      btnSaveItem.textContent = 'Actualizar';
    }

    expandComposer();

    var hasExtras = Boolean(
      item.title || (Array.isArray(item.tags) && item.tags.length > 0)
    );
    if (composerExtras) {
      composerExtras.hidden = !hasExtras;
    }
    if (btnToggleExtras) {
      btnToggleExtras.setAttribute('aria-expanded', hasExtras ? 'true' : 'false');
      btnToggleExtras.textContent = hasExtras
        ? 'Ocultar título / etiquetas'
        : '+ Título / etiquetas';
    }

    if (composerCard && typeof composerCard.scrollIntoView === 'function') {
      composerCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    if (inputItemText) {
      inputItemText.focus();
    }
  }

  async function refreshCurrentItems() {
    if (!currentRoom) {
      return;
    }
    try {
      var list = await adapter.listItems(currentRoom);
      allItems = Array.isArray(list) ? list : [];
      renderAll();
    } catch (_err) {
      showToast('Error al actualizar la lista.', 'error');
    }
  }

  async function handleItemSubmit() {
    if (!currentRoom) {
      return;
    }
    var text = inputItemText ? inputItemText.value : '';
    if (!text.trim()) {
      showToast('Escribí o pegá un texto antes de guardar.', 'error');
      if (inputItemText) {
        inputItemText.focus();
      }
      return;
    }

    var title = inputItemTitle ? inputItemTitle.value.trim() : '';
    var tags = parseTags(inputItemTags ? inputItemTags.value : '');
    var editId = inputEditId ? inputEditId.value.trim() : '';

    var payload = {
      title: title,
      text: text,
      tags: tags
    };

    if (editId) {
      payload.id = editId;
      for (var i = 0; i < allItems.length; i++) {
        if (allItems[i].id === editId) {
          payload.createdAt = allItems[i].createdAt;
          break;
        }
      }
    }

    try {
      await adapter.saveItem(currentRoom, payload);
      resetItemForm();
      await refreshCurrentItems();
      showToast(editId ? 'Nota actualizada.' : 'Nota guardada.', 'success');
    } catch (_err) {
      showToast('No se pudo guardar la nota.', 'error');
    }
  }

  function getFilteredItems() {
    var normQuery = normalizeForSearch(searchQuery.trim());
    return allItems.filter(function (item) {
      if (activeTag) {
        var tags = Array.isArray(item.tags) ? item.tags : [];
        if (tags.indexOf(activeTag) === -1) {
          return false;
        }
      }
      if (!normQuery) {
        return true;
      }
      var titleMatch = normalizeForSearch(item.title).indexOf(normQuery) !== -1;
      var textMatch = normalizeForSearch(item.text).indexOf(normQuery) !== -1;
      var tagMatch = Array.isArray(item.tags) && item.tags.some(function (t) {
        return normalizeForSearch(t).indexOf(normQuery) !== -1;
      });
      return titleMatch || textMatch || tagMatch;
    });
  }

  function renderTagFilters() {
    if (!tagFilters) {
      return;
    }
    tagFilters.textContent = '';

    var counts = {};
    for (var i = 0; i < allItems.length; i++) {
      var tags = Array.isArray(allItems[i].tags) ? allItems[i].tags : [];
      for (var j = 0; j < tags.length; j++) {
        var t = tags[j];
        counts[t] = (counts[t] || 0) + 1;
      }
    }

    var sortedTags = Object.keys(counts).sort(function (a, b) {
      return a.localeCompare(b);
    });

    if (activeTag && !counts[activeTag]) {
      activeTag = '';
    }

    if (sortedTags.length === 0) {
      tagFilters.hidden = true;
      tagFilters.textContent = '';
      return;
    }

    tagFilters.hidden = false;

    var allBtn = document.createElement('button');
    allBtn.type = 'button';
    allBtn.className = 'tag-chip' + (activeTag === '' ? ' is-active' : '');
    allBtn.textContent = 'Todas (' + allItems.length + ')';
    allBtn.addEventListener('click', function () {
      activeTag = '';
      renderAll();
    });
    tagFilters.appendChild(allBtn);

    for (var k = 0; k < sortedTags.length; k++) {
      (function (tagName) {
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'tag-chip' + (activeTag === tagName ? ' is-active' : '');
        btn.textContent = '#' + tagName + ' (' + counts[tagName] + ')';
        btn.addEventListener('click', function () {
          activeTag = activeTag === tagName ? '' : tagName;
          renderAll();
        });
        tagFilters.appendChild(btn);
      })(sortedTags[k]);
    }
  }

  function createItemCard(item) {
    var card = document.createElement('article');
    card.className = 'item-card';
    card.setAttribute('data-id', item.id);

    var body = document.createElement('div');
    body.className = 'item-body';
    body.setAttribute('role', 'button');
    body.setAttribute('tabindex', '0');
    body.setAttribute('aria-label', 'Copiar nota');

    if (item.title) {
      var titleEl = document.createElement('h3');
      titleEl.className = 'item-title';
      titleEl.textContent = item.title;
      body.appendChild(titleEl);
    }

    var pre = document.createElement('pre');
    pre.className = 'item-text';
    pre.textContent = item.text || '';
    body.appendChild(pre);

    if (Array.isArray(item.tags) && item.tags.length > 0) {
      var tagsWrap = document.createElement('div');
      tagsWrap.className = 'item-tags';
      for (var i = 0; i < item.tags.length; i++) {
        var badge = document.createElement('span');
        badge.className = 'tag-badge';
        badge.textContent = '#' + item.tags[i];
        tagsWrap.appendChild(badge);
      }
      body.appendChild(tagsWrap);
    }

    card.appendChild(body);

    var footer = document.createElement('div');
    footer.className = 'item-footer';

    var metaFoot = document.createElement('div');
    metaFoot.className = 'item-meta-foot';

    var timeEl = document.createElement('span');
    timeEl.className = 'item-time';
    timeEl.textContent = formatTime(item.updatedAt || item.createdAt);
    metaFoot.appendChild(timeEl);

    var copyHint = document.createElement('span');
    copyHint.className = 'copy-hint';
    copyHint.textContent = 'Tocá para copiar';
    metaFoot.appendChild(copyHint);

    footer.appendChild(metaFoot);

    var actions = document.createElement('div');
    actions.className = 'item-actions';

    var btnCopy = document.createElement('button');
    btnCopy.type = 'button';
    btnCopy.className = 'btn btn-primary btn-xs btn-copy';
    btnCopy.textContent = 'Copiar';

    var copyTimer = null;
    async function triggerCopy() {
      var ok = await copyToClipboard(item.text || '');
      if (ok) {
        if (copyTimer) {
          clearTimeout(copyTimer);
        }
        card.classList.add('is-copied');
        btnCopy.classList.add('is-copied');
        copyHint.textContent = '¡Copiado!';
        btnCopy.textContent = '¡Copiado!';
        showToast('Nota copiada.', 'success');
        copyTimer = setTimeout(function () {
          card.classList.remove('is-copied');
          btnCopy.classList.remove('is-copied');
          copyHint.textContent = 'Tocá para copiar';
          btnCopy.textContent = 'Copiar';
          copyTimer = null;
        }, 1300);
      } else {
        showToast('No se pudo copiar automáticamente.', 'error');
      }
    }

    body.addEventListener('click', function () {
      if (window.getSelection && window.getSelection().toString().length > 0) {
        return;
      }
      triggerCopy();
    });
    body.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        triggerCopy();
      }
    });
    btnCopy.addEventListener('click', triggerCopy);
    actions.appendChild(btnCopy);

    var waLink = document.createElement('a');
    waLink.className = 'btn btn-whatsapp btn-xs';
    waLink.href = 'https://wa.me/?text=' + encodeURIComponent(item.text || '');
    waLink.target = '_blank';
    waLink.rel = 'noopener noreferrer';
    waLink.title = 'Enviar por WhatsApp';
    waLink.setAttribute('aria-label', 'Enviar por WhatsApp');
    waLink.textContent = 'WA';
    actions.appendChild(waLink);

    var btnEdit = document.createElement('button');
    btnEdit.type = 'button';
    btnEdit.className = 'btn btn-ghost btn-xs';
    btnEdit.textContent = 'Editar';
    btnEdit.addEventListener('click', function () {
      startEdit(item);
    });
    actions.appendChild(btnEdit);

    var btnDelete = document.createElement('button');
    btnDelete.type = 'button';
    btnDelete.className = 'btn btn-ghost btn-danger btn-xs';
    btnDelete.textContent = 'Eliminar';
    btnDelete.addEventListener('click', async function () {
      if (!window.confirm('¿Eliminar esta nota?')) {
        return;
      }
      try {
        await adapter.deleteItem(currentRoom, item.id);
        if (inputEditId && inputEditId.value === item.id) {
          resetItemForm();
        }
        await refreshCurrentItems();
        showToast('Nota eliminada.', 'success');
      } catch (_err) {
        showToast('No se pudo eliminar la nota.', 'error');
      }
    });
    actions.appendChild(btnDelete);

    footer.appendChild(actions);
    card.appendChild(footer);
    return card;
  }

  function renderItems(filtered) {
    if (!itemsList) {
      return;
    }
    itemsList.textContent = '';

    var total = allItems.length;
    var isFiltered = Boolean(searchQuery.trim() || activeTag);
    if (itemsCount) {
      var unit = total === 1 ? 'nota' : 'notas';
      itemsCount.textContent = isFiltered
        ? filtered.length + ' de ' + total + ' ' + unit
        : total + ' ' + unit;
    }

    if (filtered.length === 0) {
      if (emptyState) {
        emptyState.hidden = false;
      }
      if (emptyStateText) {
        emptyStateText.textContent = total === 0
          ? 'Todavía no hay notas en esta sala. Escribí o pegá una arriba.'
          : 'No hay notas que coincidan con tu búsqueda o etiqueta.';
      }
      return;
    }

    if (emptyState) {
      emptyState.hidden = true;
    }

    var fragment = document.createDocumentFragment();
    for (var i = 0; i < filtered.length; i++) {
      fragment.appendChild(createItemCard(filtered[i]));
    }
    itemsList.appendChild(fragment);
  }

  function renderAll() {
    renderTagFilters();
    renderItems(getFilteredItems());
  }

  // Modal QR
  function renderQrModalContent() {
    if (!currentRoom) {
      return;
    }
    var canIncludePin = Boolean(currentRoomHasPin && currentPin);
    if (qrPinOptionWrap) {
      qrPinOptionWrap.hidden = !canIncludePin;
    }
    var includePin = canIncludePin && checkQrIncludePin && checkQrIncludePin.checked;
    var shareUrl = buildShareUrl(currentRoom, includePin);

    if (inputShareUrl) {
      inputShareUrl.value = shareUrl;
    }
    if (qrContainer) {
      qrContainer.textContent = '';
      if (typeof window.qrcode === 'function') {
        try {
          var qr = window.qrcode(0, 'M');
          qr.addData(shareUrl);
          qr.make();
          var img = document.createElement('img');
          img.src = qr.createDataURL(6, 2);
          img.alt = 'Código QR para acceder a la sala ' + currentRoom;
          qrContainer.appendChild(img);
        } catch (_err) {
          var errP = document.createElement('p');
          errP.className = 'qr-fallback';
          errP.textContent = 'No se pudo generar el QR. Copiá el enlace de abajo.';
          qrContainer.appendChild(errP);
        }
      } else {
        var fallbackP = document.createElement('p');
        fallbackP.className = 'qr-fallback';
        fallbackP.textContent =
          'Sin conexión para generar el QR. Copiá el enlace de abajo.';
        qrContainer.appendChild(fallbackP);
      }
    }
  }

  function openQrModal() {
    if (!currentRoom) {
      showToast('Entrá a una sala primero.', 'error');
      return;
    }
    if (checkQrIncludePin) {
      checkQrIncludePin.checked = false;
    }
    renderQrModalContent();
    if (modalQr) {
      modalQr.hidden = false;
    }
  }

  function closeModal(modalEl) {
    if (modalEl) {
      modalEl.hidden = true;
    }
  }

  // Modal Settings
  function toggleFirebaseFields() {
    if (!firebaseFields || !selectStorageMode) {
      return;
    }
    firebaseFields.hidden = selectStorageMode.value !== 'firebase';
  }

  function openSettingsModal() {
    var cfg = Storage.getConfig();
    if (selectStorageMode) {
      selectStorageMode.value = cfg.mode;
    }
    if (inputFirebaseUrl) {
      inputFirebaseUrl.value = cfg.firebaseUrl || '';
    }
    if (inputFirebaseToken) {
      inputFirebaseToken.value = cfg.firebaseToken || '';
    }
    if (firebaseTestStatus) {
      firebaseTestStatus.textContent = '';
      firebaseTestStatus.className = 'form-hint';
      firebaseTestStatus.hidden = true;
    }
    toggleFirebaseFields();
    if (modalSettings) {
      modalSettings.hidden = false;
    }
  }

  // Event bindings
  if (btnGenerateRoom) {
    btnGenerateRoom.addEventListener('click', function () {
      if (inputRoomCode) {
        inputRoomCode.value = Storage.generateRoomCode();
        inputRoomCode.focus();
      }
    });
  }

  if (roomForm) {
    roomForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var rawCode = inputRoomCode ? inputRoomCode.value : '';
      var pin = inputRoomPin ? inputRoomPin.value : '';
      enterRoom(rawCode, pin, { silentNoPin: false });
    });
  }

  if (composerCard) {
    composerCard.addEventListener('click', expandComposer);
  }

  if (btnToggleExtras && composerExtras) {
    btnToggleExtras.addEventListener('click', function (e) {
      e.stopPropagation();
      expandComposer();
      var isOpening = composerExtras.hidden;
      composerExtras.hidden = !isOpening;
      btnToggleExtras.setAttribute('aria-expanded', isOpening ? 'true' : 'false');
      btnToggleExtras.textContent = isOpening
        ? 'Ocultar título / etiquetas'
        : '+ Título / etiquetas';
      if (isOpening && inputItemTitle) {
        inputItemTitle.focus();
      }
    });
  }

  document.addEventListener('click', function (e) {
    if (composerCard && !composerCard.contains(e.target)) {
      collapseComposer(false);
    }
  });

  if (itemForm) {
    itemForm.addEventListener('submit', function (e) {
      e.preventDefault();
      handleItemSubmit();
    });
  }

  [inputItemText, inputItemTitle, inputItemTags].forEach(function (field) {
    if (!field) {
      return;
    }
    field.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        handleItemSubmit();
      }
    });
  });

  if (inputItemText) {
    inputItemText.addEventListener('focus', expandComposer);
    inputItemText.addEventListener('input', autoResizeTextarea);
  }

  if (btnCancelEdit) {
    btnCancelEdit.addEventListener('click', function (e) {
      e.stopPropagation();
      resetItemForm();
    });
  }

  if (btnPasteClipboard) {
    btnPasteClipboard.addEventListener('click', async function () {
      if (!navigator.clipboard || !navigator.clipboard.readText) {
        showToast('Tu navegador no permite leer el portapapeles. Pegá manualmente.', 'error');
        return;
      }
      try {
        var clip = await navigator.clipboard.readText();
        if (!clip) {
          showToast('El portapapeles está vacío.', 'error');
          return;
        }
        if (inputItemText) {
          var start = inputItemText.selectionStart;
          var end = inputItemText.selectionEnd;
          if (typeof start === 'number' && typeof end === 'number') {
            var val = inputItemText.value;
            inputItemText.value = val.slice(0, start) + clip + val.slice(end);
          } else {
            inputItemText.value = clip;
          }
          inputItemText.focus();
          expandComposer();
        }
      } catch (_err) {
        showToast('Permiso denegado para leer el portapapeles. Pegá manualmente.', 'error');
      }
    });
  }

  if (inputSearch) {
    inputSearch.addEventListener('input', function () {
      searchQuery = inputSearch.value || '';
      renderItems(getFilteredItems());
    });
  }

  if (btnOpenQr) {
    btnOpenQr.addEventListener('click', openQrModal);
  }
  if (btnRoomPill) {
    btnRoomPill.addEventListener('click', openQrModal);
  }
  if (btnCloseQr) {
    btnCloseQr.addEventListener('click', function () {
      closeModal(modalQr);
    });
  }
  if (checkQrIncludePin) {
    checkQrIncludePin.addEventListener('change', renderQrModalContent);
  }
  if (btnCopyShareUrl) {
    btnCopyShareUrl.addEventListener('click', async function () {
      var val = inputShareUrl ? inputShareUrl.value : '';
      var ok = await copyToClipboard(val);
      showToast(
        ok ? 'Enlace copiado al portapapeles.' : 'No se pudo copiar el enlace.',
        ok ? 'success' : 'error'
      );
    });
  }
  if (btnSwitchRoom) {
    btnSwitchRoom.addEventListener('click', function () {
      closeModal(modalQr);
      cleanupSubscription();
      currentRoom = '';
      currentPin = '';
      currentRoomHasPin = false;
      allItems = [];
      searchQuery = '';
      activeTag = '';
      if (inputSearch) {
        inputSearch.value = '';
      }
      if (inputRoomPin) {
        inputRoomPin.value = '';
      }
      if (currentRoomLabel) {
        currentRoomLabel.textContent = 'Sin sala';
      }
      if (roomLockIcon) {
        roomLockIcon.hidden = true;
      }
      syncBrowserUrl('');
      showGate('', '');
    });
  }

  if (btnOpenSettings) {
    btnOpenSettings.addEventListener('click', openSettingsModal);
  }
  if (btnCloseSettings) {
    btnCloseSettings.addEventListener('click', function () {
      closeModal(modalSettings);
    });
  }
  if (selectStorageMode) {
    selectStorageMode.addEventListener('change', toggleFirebaseFields);
  }

  if (btnTestFirebase) {
    btnTestFirebase.addEventListener('click', async function () {
      if (!firebaseTestStatus) {
        return;
      }
      firebaseTestStatus.hidden = false;
      firebaseTestStatus.className = 'form-hint';
      firebaseTestStatus.textContent = 'Probando conexión…';
      btnTestFirebase.disabled = true;
      var result = await Storage.testFirebaseConnection(
        inputFirebaseUrl ? inputFirebaseUrl.value : '',
        inputFirebaseToken ? inputFirebaseToken.value : ''
      );
      btnTestFirebase.disabled = false;
      firebaseTestStatus.className =
        'form-hint ' + (result.ok ? 'is-ok' : 'is-err');
      firebaseTestStatus.textContent = result.message;
    });
  }

  if (settingsForm) {
    settingsForm.addEventListener('submit', async function (e) {
      e.preventDefault();
      var mode = selectStorageMode ? selectStorageMode.value : 'local';
      var rawUrl = inputFirebaseUrl ? inputFirebaseUrl.value : '';
      var token = inputFirebaseToken ? inputFirebaseToken.value : '';

      if (mode === 'firebase') {
        var validUrl = Storage.normalizeFirebaseUrl(rawUrl);
        if (!validUrl) {
          if (firebaseTestStatus) {
            firebaseTestStatus.hidden = false;
            firebaseTestStatus.className = 'form-hint is-err';
            firebaseTestStatus.textContent =
              'Ingresá una URL de Firebase válida (https://...).';
          }
          return;
        }
        rawUrl = validUrl;
      }

      config = Storage.saveConfig({
        mode: mode,
        firebaseUrl: rawUrl,
        firebaseToken: token
      });
      adapter = Storage.createAdapter(config);
      closeModal(modalSettings);
      showToast('Configuración guardada.', 'success');

      if (currentRoom) {
        await enterRoom(currentRoom, currentPin, { silentNoPin: true });
      } else {
        updateStatusBadge(adapter.mode === 'firebase' ? 'syncing' : 'local');
      }
    });
  }

  if (btnClearLocal) {
    btnClearLocal.addEventListener('click', async function () {
      if (!currentRoom) {
        showToast('Entrá a una sala primero.', 'error');
        return;
      }
      if (!window.confirm('¿Vaciar todos los textos de esta sala?')) {
        return;
      }
      try {
        await adapter.clearRoom(currentRoom);
        resetItemForm();
        await refreshCurrentItems();
        closeModal(modalSettings);
        showToast('Sala vaciada.', 'success');
      } catch (_err) {
        showToast('No se pudo vaciar la sala.', 'error');
      }
    });
  }

  // Close modals on backdrop click or Escape
  [modalQr, modalSettings].forEach(function (modal) {
    if (!modal) {
      return;
    }
    modal.addEventListener('click', function (e) {
      if (e.target === modal) {
        closeModal(modal);
      }
    });
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (modalQr && !modalQr.hidden) {
        closeModal(modalQr);
        return;
      }
      if (modalSettings && !modalSettings.hidden) {
        closeModal(modalSettings);
        return;
      }
      if (composerCard && !composerCard.classList.contains('is-collapsed')) {
        if (inputEditId && inputEditId.value.trim()) {
          resetItemForm();
        } else {
          collapseComposer(false);
        }
      }
    }
  });

  // Initial boot
  async function init() {
    updateStatusBadge(adapter.mode === 'firebase' ? 'syncing' : 'local');
    var params = new URLSearchParams(window.location.search);
    var urlRoom = Storage.sanitizeRoomCode(params.get('room') || '');
    var urlPin = params.get('pin') || '';

    if (urlRoom) {
      await enterRoom(urlRoom, urlPin, { silentNoPin: !urlPin });
      return;
    }

    var lastRoom = Storage.getLastRoom();
    if (lastRoom) {
      await enterRoom(lastRoom, '', { silentNoPin: true });
      return;
    }

    showGate('', '');
  }

  init();
})();
