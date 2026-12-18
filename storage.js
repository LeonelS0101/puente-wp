(function () {
  'use strict';

  var CONFIG_KEY = 'puente_wp_config';
  var LAST_ROOM_KEY = 'puente_wp_last_room';
  var ITEMS_PREFIX = 'puente_wp_items_';
  var META_PREFIX = 'puente_wp_meta_';
  var BROADCAST_CHANNEL = 'puente_wp_sync';
  var ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  function sanitizeRoomCode(raw) {
    return String(raw || '')
      .trim()
      .toUpperCase()
      .replace(/\s+/g, '-')
      .replace(/[^A-Z0-9_-]/g, '')
      .slice(0, 32);
  }

  function randomIndex(max) {
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      var arr = new Uint32Array(1);
      crypto.getRandomValues(arr);
      return arr[0] % max;
    }
    return Math.floor(Math.random() * max);
  }

  function generateRoomCode() {
    var suffix = '';
    for (var i = 0; i < 5; i++) {
      suffix += ROOM_ALPHABET.charAt(randomIndex(ROOM_ALPHABET.length));
    }
    return 'SALA-' + suffix;
  }

  function fnv1aHexFallback(input) {
    var h1 = 0x811c9dc5;
    var h2 = 0x9e3779b9;
    for (var i = 0; i < input.length; i++) {
      var code = input.charCodeAt(i);
      h1 ^= code;
      h1 = Math.imul(h1, 0x01000193);
      h2 ^= (code + i) & 0xff;
      h2 = Math.imul(h2, 0x85ebca6b);
    }
    var hex1 = (h1 >>> 0).toString(16).padStart(8, '0');
    var hex2 = (h2 >>> 0).toString(16).padStart(8, '0');
    return 'fb_' + hex1 + hex2;
  }

  async function hashPin(roomCode, pin) {
    var rawPin = String(pin || '');
    if (!rawPin) {
      return '';
    }
    var payload = String(roomCode || '') + '::' + rawPin;
    if (
      typeof crypto !== 'undefined' &&
      crypto.subtle &&
      typeof TextEncoder !== 'undefined'
    ) {
      try {
        var encoded = new TextEncoder().encode(payload);
        var digest = await crypto.subtle.digest('SHA-256', encoded);
        var bytes = new Uint8Array(digest);
        var hex = '';
        for (var i = 0; i < bytes.length; i++) {
          hex += bytes[i].toString(16).padStart(2, '0');
        }
        return hex;
      } catch (_err) {
        return fnv1aHexFallback(payload);
      }
    }
    return fnv1aHexFallback(payload);
  }

  function normalizeFirebaseUrl(url) {
    var cleaned = String(url || '').trim().replace(/\/+$/, '');
    if (!cleaned) {
      return '';
    }
    if (!/^https?:\/\//i.test(cleaned)) {
      return '';
    }
    try {
      var parsed = new URL(cleaned);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return '';
      }
      return cleaned;
    } catch (_err) {
      return '';
    }
  }

  function getConfig() {
    var defaults = { mode: 'local', firebaseUrl: '', firebaseToken: '' };
    try {
      var raw = localStorage.getItem(CONFIG_KEY);
      if (!raw) {
        return defaults;
      }
      var parsed = JSON.parse(raw);
      return {
        mode: parsed && parsed.mode === 'firebase' ? 'firebase' : 'local',
        firebaseUrl: parsed && parsed.firebaseUrl
          ? String(parsed.firebaseUrl).trim().replace(/\/+$/, '')
          : '',
        firebaseToken: parsed && parsed.firebaseToken
          ? String(parsed.firebaseToken).trim()
          : ''
      };
    } catch (_err) {
      return defaults;
    }
  }

  function saveConfig(cfg) {
    var next = {
      mode: cfg && cfg.mode === 'firebase' ? 'firebase' : 'local',
      firebaseUrl: cfg && cfg.firebaseUrl
        ? String(cfg.firebaseUrl).trim().replace(/\/+$/, '')
        : '',
      firebaseToken: cfg && cfg.firebaseToken
        ? String(cfg.firebaseToken).trim()
        : ''
    };
    localStorage.setItem(CONFIG_KEY, JSON.stringify(next));
    return next;
  }

  function getLastRoom() {
    try {
      return sanitizeRoomCode(localStorage.getItem(LAST_ROOM_KEY) || '');
    } catch (_err) {
      return '';
    }
  }

  function saveLastRoom(roomCode) {
    var sanitized = sanitizeRoomCode(roomCode);
    try {
      if (!sanitized) {
        localStorage.removeItem(LAST_ROOM_KEY);
      } else {
        localStorage.setItem(LAST_ROOM_KEY, sanitized);
      }
    } catch (_err) {
      // Ignore storage quota errors
    }
  }

  async function testFirebaseConnection(firebaseUrl, firebaseToken) {
    var base = normalizeFirebaseUrl(firebaseUrl);
    if (!base) {
      return {
        ok: false,
        message: 'URL inválida. Debe comenzar con https:// o http://'
      };
    }
    var token = String(firebaseToken || '').trim();
    var endpoint = base + '/rooms/__ping__.json' +
      (token ? '?auth=' + encodeURIComponent(token) : '');

    var controller = typeof AbortController !== 'undefined'
      ? new AbortController()
      : null;
    var timeoutId = controller
      ? setTimeout(function () { controller.abort(); }, 6000)
      : null;

    try {
      var res = await fetch(endpoint, {
        method: 'GET',
        signal: controller ? controller.signal : undefined
      });
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
      if (res.ok) {
        return { ok: true, message: 'Conexión exitosa con Firebase.' };
      }
      if (res.status === 401 || res.status === 403) {
        return {
          ok: false,
          message: 'Acceso denegado (HTTP ' + res.status + '). Revisá las reglas o el token.'
        };
      }
      return { ok: false, message: 'Error HTTP ' + res.status + ' al conectar.' };
    } catch (err) {
      if (timeoutId) {
        clearTimeout(timeoutId);
      }
      if (err && err.name === 'AbortError') {
        return { ok: false, message: 'Tiempo de espera agotado (6s).' };
      }
      return {
        ok: false,
        message: 'No se pudo conectar con Firebase. Revisá la URL o tu red.'
      };
    }
  }

  function generateItemId() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      return crypto.randomUUID();
    }
    return Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  }

  function normalizeItem(raw, fallbackId) {
    var now = Date.now();
    var tags = Array.isArray(raw && raw.tags)
      ? raw.tags.map(function (t) { return String(t).trim(); }).filter(Boolean)
      : [];
    return {
      id: (raw && raw.id) ? String(raw.id) : (fallbackId || generateItemId()),
      title: raw && raw.title ? String(raw.title) : '',
      text: raw && raw.text ? String(raw.text) : '',
      tags: tags,
      createdAt: raw && typeof raw.createdAt === 'number' ? raw.createdAt : now,
      updatedAt: now
    };
  }

  function sortItems(items) {
    return items.slice().sort(function (a, b) {
      var timeB = b.updatedAt || b.createdAt || 0;
      var timeA = a.updatedAt || a.createdAt || 0;
      return timeB - timeA;
    });
  }

  function createLocalAdapter() {
    function readItemsSync(roomCode) {
      try {
        var raw = localStorage.getItem(ITEMS_PREFIX + roomCode);
        var parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? sortItems(parsed) : [];
      } catch (_err) {
        return [];
      }
    }

    function writeItemsSync(roomCode, items) {
      localStorage.setItem(ITEMS_PREFIX + roomCode, JSON.stringify(items));
      notifyTabs(roomCode);
    }

    function notifyTabs(roomCode) {
      if (typeof BroadcastChannel !== 'undefined') {
        try {
          var ch = new BroadcastChannel(BROADCAST_CHANNEL);
          ch.postMessage({ type: 'items_updated', roomCode: roomCode });
          ch.close();
        } catch (_err) {
          // Ignore BroadcastChannel errors
        }
      }
    }

    return {
      mode: 'local',

      async getRoomMeta(roomCode) {
        try {
          var raw = localStorage.getItem(META_PREFIX + roomCode);
          return raw ? JSON.parse(raw) : null;
        } catch (_err) {
          return null;
        }
      },

      async setRoomMeta(roomCode, meta) {
        localStorage.setItem(META_PREFIX + roomCode, JSON.stringify(meta || {}));
      },

      async listItems(roomCode) {
        return readItemsSync(roomCode);
      },

      async saveItem(roomCode, item) {
        var items = readItemsSync(roomCode);
        var saved = normalizeItem(item);
        var idx = -1;
        for (var i = 0; i < items.length; i++) {
          if (items[i].id === saved.id) {
            idx = i;
            break;
          }
        }
        if (idx >= 0) {
          saved.createdAt = items[idx].createdAt || saved.createdAt;
          items[idx] = saved;
        } else {
          items.unshift(saved);
        }
        writeItemsSync(roomCode, sortItems(items));
        return saved;
      },

      async deleteItem(roomCode, itemId) {
        var items = readItemsSync(roomCode).filter(function (it) {
          return it.id !== itemId;
        });
        writeItemsSync(roomCode, items);
      },

      async clearRoom(roomCode) {
        localStorage.removeItem(ITEMS_PREFIX + roomCode);
        notifyTabs(roomCode);
      },

      subscribe(roomCode, onItems, onStatus) {
        if (typeof onStatus === 'function') {
          onStatus('local');
        }
        if (typeof onItems === 'function') {
          onItems(readItemsSync(roomCode));
        }

        var expectedKey = ITEMS_PREFIX + roomCode;
        function handleStorage(e) {
          if (e.key === expectedKey && typeof onItems === 'function') {
            onItems(readItemsSync(roomCode));
          }
        }
        window.addEventListener('storage', handleStorage);

        var channel = null;
        if (typeof BroadcastChannel !== 'undefined') {
          try {
            channel = new BroadcastChannel(BROADCAST_CHANNEL);
            channel.onmessage = function (e) {
              if (
                e.data &&
                e.data.type === 'items_updated' &&
                e.data.roomCode === roomCode &&
                typeof onItems === 'function'
              ) {
                onItems(readItemsSync(roomCode));
              }
            };
          } catch (_err) {
            channel = null;
          }
        }

        return function unsubscribe() {
          window.removeEventListener('storage', handleStorage);
          if (channel) {
            try {
              channel.close();
            } catch (_err) {
              // Ignore
            }
          }
        };
      }
    };
  }

  function createFirebaseAdapter(config) {
    var base = normalizeFirebaseUrl(config.firebaseUrl);
    var token = String(config.firebaseToken || '').trim();
    var authQuery = token ? '?auth=' + encodeURIComponent(token) : '';

    function roomBase(roomCode) {
      return base + '/rooms/' + encodeURIComponent(roomCode);
    }

    async function requestJson(url, options) {
      var res = await fetch(url, options);
      if (!res.ok) {
        throw new Error('HTTP ' + res.status);
      }
      if (res.status === 204) {
        return null;
      }
      return res.json();
    }

    function mapToSortedList(data) {
      if (!data || typeof data !== 'object') {
        return [];
      }
      var list = [];
      var keys = Object.keys(data);
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        var val = data[k];
        if (val && typeof val === 'object') {
          list.push({
            id: val.id ? String(val.id) : k,
            title: val.title ? String(val.title) : '',
            text: val.text ? String(val.text) : '',
            tags: Array.isArray(val.tags) ? val.tags : [],
            createdAt: typeof val.createdAt === 'number' ? val.createdAt : 0,
            updatedAt: typeof val.updatedAt === 'number' ? val.updatedAt : 0
          });
        }
      }
      return sortItems(list);
    }

    return {
      mode: 'firebase',

      async getRoomMeta(roomCode) {
        return requestJson(roomBase(roomCode) + '/meta.json' + authQuery, {
          method: 'GET'
        });
      },

      async setRoomMeta(roomCode, meta) {
        await requestJson(roomBase(roomCode) + '/meta.json' + authQuery, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(meta || {})
        });
      },

      async listItems(roomCode) {
        var data = await requestJson(roomBase(roomCode) + '/items.json' + authQuery, {
          method: 'GET'
        });
        return mapToSortedList(data);
      },

      async saveItem(roomCode, item) {
        var saved = normalizeItem(item);
        await requestJson(
          roomBase(roomCode) + '/items/' + encodeURIComponent(saved.id) + '.json' + authQuery,
          {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(saved)
          }
        );
        return saved;
      },

      async deleteItem(roomCode, itemId) {
        await requestJson(
          roomBase(roomCode) + '/items/' + encodeURIComponent(itemId) + '.json' + authQuery,
          { method: 'DELETE' }
        );
      },

      async clearRoom(roomCode) {
        await requestJson(roomBase(roomCode) + '/items.json' + authQuery, {
          method: 'DELETE'
        });
      },

      subscribe(roomCode, onItems, onStatus) {
        var closed = false;
        var eventSource = null;
        var pollTimer = null;
        var itemsUrl = roomBase(roomCode) + '/items.json' + authQuery;

        function emitStatus(status) {
          if (!closed && typeof onStatus === 'function') {
            onStatus(status);
          }
        }

        async function fetchAndEmit() {
          try {
            var list = await requestJson(itemsUrl, { method: 'GET' });
            if (closed) {
              return;
            }
            if (typeof onItems === 'function') {
              onItems(mapToSortedList(list));
            }
            emitStatus('online');
          } catch (_err) {
            emitStatus('error');
          }
        }

        function startPolling() {
          if (closed || pollTimer) {
            return;
          }
          pollTimer = setInterval(fetchAndEmit, 5000);
        }

        emitStatus('syncing');
        fetchAndEmit();

        if (typeof EventSource !== 'undefined') {
          try {
            eventSource = new EventSource(itemsUrl);
            var handleSseEvent = function (e) {
              if (closed) {
                return;
              }
              try {
                var parsed = JSON.parse(e.data);
                if (e.type === 'put' && parsed && parsed.path === '/') {
                  if (typeof onItems === 'function') {
                    onItems(mapToSortedList(parsed.data));
                  }
                  emitStatus('online');
                  return;
                }
              } catch (_err) {
                // Fall back to full fetch
              }
              fetchAndEmit();
            };

            eventSource.addEventListener('put', handleSseEvent);
            eventSource.addEventListener('patch', handleSseEvent);
            eventSource.onerror = function () {
              if (closed) {
                return;
              }
              if (eventSource) {
                eventSource.close();
                eventSource = null;
              }
              startPolling();
            };
          } catch (_err) {
            startPolling();
          }
        } else {
          startPolling();
        }

        return function unsubscribe() {
          closed = true;
          if (eventSource) {
            try {
              eventSource.close();
            } catch (_err) {
              // Ignore
            }
            eventSource = null;
          }
          if (pollTimer) {
            clearInterval(pollTimer);
            pollTimer = null;
          }
        };
      }
    };
  }

  function createAdapter(config) {
    var cfg = config || getConfig();
    if (cfg.mode === 'firebase' && normalizeFirebaseUrl(cfg.firebaseUrl)) {
      return createFirebaseAdapter(cfg);
    }
    return createLocalAdapter();
  }

  window.PuenteStorage = {
    sanitizeRoomCode: sanitizeRoomCode,
    generateRoomCode: generateRoomCode,
    hashPin: hashPin,
    getConfig: getConfig,
    saveConfig: saveConfig,
    getLastRoom: getLastRoom,
    saveLastRoom: saveLastRoom,
    normalizeFirebaseUrl: normalizeFirebaseUrl,
    testFirebaseConnection: testFirebaseConnection,
    createAdapter: createAdapter
  };
})();
