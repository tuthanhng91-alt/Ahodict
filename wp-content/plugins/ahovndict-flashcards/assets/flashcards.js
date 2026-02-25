/**
 * AhoVNdict Flashcards – vanilla JS front-end (no build step).
 *
 * Globals injected by wp_localize_script as `AhoVNDictFC`:
 *   { apiRoot, nonce, isLoggedIn, hardHours }
 */
(function () {
  'use strict';

  /* ═══════════════════════════════════════════════════════════════════════
   * Constants & helpers
   * ═══════════════════════════════════════════════════════════════════════ */

  var cfg = window.AhoVNDictFC || {};
  var API_ROOT    = cfg.apiRoot    || '/wp-json/ahovndict/v1';
  var NONCE       = cfg.nonce      || '';
  var IS_LOGGED   = !!cfg.isLoggedIn;
  var HARD_HOURS  = cfg.hardHours  || 6;
  var LS_KEY      = 'ahovndict_fc_cards';

  // SRS interval in days per box (box 1-5)
  var INTERVALS = [1, 3, 7, 14, 30];

  function now() { return new Date(); }
  function isoNow() { return now().toISOString(); }

  function addDays(days) {
    var d = now();
    d.setDate(d.getDate() + days);
    return d.toISOString();
  }

  function addHours(hours) {
    var d = now();
    d.setTime(d.getTime() + hours * 3600000);
    return d.toISOString();
  }

  function isDue(card) {
    return new Date(card.due_at) <= now();
  }

  function genId() {
    return 'ls_' + Math.random().toString(36).slice(2) + Date.now();
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * localStorage store (guests)
   * ═══════════════════════════════════════════════════════════════════════ */

  var store = {
    _cards: null,

    load: function () {
      if (this._cards) return;
      try {
        this._cards = JSON.parse(localStorage.getItem(LS_KEY)) || [];
      } catch (e) {
        this._cards = [];
      }
    },

    save: function () {
      localStorage.setItem(LS_KEY, JSON.stringify(this._cards));
    },

    getAll: function () {
      this.load();
      return this._cards.slice();
    },

    add: function (card) {
      this.load();
      card.id         = genId();
      card.box        = 1;
      card.due_at     = isoNow();
      card.last_review= null;
      card.created_at = isoNow();
      this._cards.push(card);
      this.save();
      return card;
    },

    update: function (id, data) {
      this.load();
      for (var i = 0; i < this._cards.length; i++) {
        if (String(this._cards[i].id) === String(id)) {
          Object.assign(this._cards[i], data);
          this.save();
          return this._cards[i];
        }
      }
      return null;
    },

    remove: function (id) {
      this.load();
      this._cards = this._cards.filter(function (c) {
        return String(c.id) !== String(id);
      });
      this.save();
    },

    review: function (id, result) {
      this.load();
      var card = null;
      for (var i = 0; i < this._cards.length; i++) {
        if (String(this._cards[i].id) === String(id)) {
          card = this._cards[i];
          break;
        }
      }
      if (!card) return null;

      if (result === 'easy') {
        card.box = Math.min(5, (card.box || 1) + 1);
        card.due_at = addDays(INTERVALS[card.box - 1]);
      } else {
        card.box = 1;
        card.due_at = addHours(HARD_HOURS);
      }
      card.last_review = isoNow();
      this.save();
      return card;
    },

    exportJSON: function () {
      return JSON.stringify(this._cards || [], null, 2);
    },

    importJSON: function (json) {
      var arr;
      try { arr = JSON.parse(json); } catch (e) { return false; }
      if (!Array.isArray(arr)) return false;
      this._cards = arr;
      this.save();
      return true;
    }
  };

  /* ═══════════════════════════════════════════════════════════════════════
   * REST API store (logged-in users)
   * ═══════════════════════════════════════════════════════════════════════ */

  var api = {
    request: function (method, path, body) {
      return fetch(API_ROOT + path, {
        method: method,
        headers: {
          'Content-Type': 'application/json',
          'X-WP-Nonce': NONCE
        },
        credentials: 'same-origin',
        body: body ? JSON.stringify(body) : undefined
      }).then(function (r) {
        if (!r.ok) throw new Error('API error ' + r.status);
        return r.json();
      });
    },

    getAll: function () { return this.request('GET', '/cards'); },
    add:    function (data) { return this.request('POST', '/cards', data); },
    update: function (id, data) { return this.request('PUT', '/cards/' + id, data); },
    remove: function (id) { return this.request('DELETE', '/cards/' + id); },
    review: function (id, result) {
      return this.request('POST', '/cards/' + id + '/review', { result: result });
    }
  };

  /* ═══════════════════════════════════════════════════════════════════════
   * Public API hook – window.AhoVNDict.addCard(payload)
   * ═══════════════════════════════════════════════════════════════════════ */

  window.AhoVNDict = window.AhoVNDict || {};

  /**
   * Call this from the existing dictionary popup:
   *   window.AhoVNDict.addCard({ front, reading, meaning, example })
   */
  window.AhoVNDict.addCard = function (payload) {
    if (!payload || !payload.front) return;
    if (IS_LOGGED) {
      api.add(payload).then(function (card) {
        ui.refresh().then(function () { ui.showToast('Card saved!'); });
      }).catch(function () {
        ui.showToast('Failed to save card.', true);
      });
    } else {
      store.add(payload);
      ui.refresh().then(function () { ui.showToast('Card saved locally!'); });
    }
  };

  /* ═══════════════════════════════════════════════════════════════════════
   * UI
   * ═══════════════════════════════════════════════════════════════════════ */

  var ui = {
    _cards: [],
    _tab: 'due',       // 'due' | 'all' | 'hard' | 'easy'
    _search: '',
    _flipped: {},      // id -> bool
    _reviewMode: false,

    /* ── Build DOM ────────────────────────────────────────────────────── */
    init: function () {
      this._buildDOM();
      this.refresh();
    },

    _buildDOM: function () {
      var self = this;

      // Floating button
      var btn = document.createElement('button');
      btn.id = 'ahfc-toggle';
      btn.title = 'Flashcards';
      btn.innerHTML = '&#x1F4DA;';
      btn.addEventListener('click', function () { self.toggleDrawer(); });
      document.body.appendChild(btn);

      // Drawer
      var drawer = document.createElement('div');
      drawer.id = 'ahfc-drawer';
      drawer.setAttribute('aria-hidden', 'true');

      drawer.innerHTML = [
        '<div id="ahfc-header">',
        '  <span id="ahfc-title">Flashcards</span>',
        '  <button id="ahfc-close" title="Close">&times;</button>',
        '</div>',
        '<div id="ahfc-tabs">',
        '  <button class="ahfc-tab ahfc-tab-active" data-tab="due">Due</button>',
        '  <button class="ahfc-tab" data-tab="all">All</button>',
        '  <button class="ahfc-tab" data-tab="hard">Hard</button>',
        '  <button class="ahfc-tab" data-tab="easy">Easy</button>',
        '</div>',
        '<div id="ahfc-search-wrap">',
        '  <input id="ahfc-search" type="search" placeholder="Search\u2026" />',
        '</div>',
        '<div id="ahfc-list"></div>',
        '<div id="ahfc-actions">',
        '  <button id="ahfc-export" title="Export cards as JSON">Export JSON</button>',
        IS_LOGGED
          ? '<button id="ahfc-import-device" title="Import from this device">Import from device</button>'
          : '<button id="ahfc-import" title="Import cards from JSON">Import JSON</button>',
        IS_LOGGED ? '<span id="ahfc-sync-status"></span>' : '',
        '</div>',
        '<input id="ahfc-import-file" type="file" accept=".json" style="display:none" />'
      ].join('');

      document.body.appendChild(drawer);

      // Close button
      drawer.querySelector('#ahfc-close').addEventListener('click', function () {
        self.closeDrawer();
      });

      // Tabs
      drawer.querySelectorAll('.ahfc-tab').forEach(function (tab) {
        tab.addEventListener('click', function () {
          self._tab = tab.dataset.tab;
          drawer.querySelectorAll('.ahfc-tab').forEach(function (t) {
            t.classList.toggle('ahfc-tab-active', t === tab);
          });
          self._renderList();
        });
      });

      // Search
      drawer.querySelector('#ahfc-search').addEventListener('input', function () {
        self._search = this.value.toLowerCase();
        self._renderList();
      });

      // Export
      drawer.querySelector('#ahfc-export').addEventListener('click', function () {
        self._exportCards();
      });

      // Import
      var importFile = drawer.querySelector('#ahfc-import-file');

      if (IS_LOGGED) {
        drawer.querySelector('#ahfc-import-device').addEventListener('click', function () {
          self._importFromDevice();
        });
      } else {
        drawer.querySelector('#ahfc-import').addEventListener('click', function () {
          importFile.click();
        });
        importFile.addEventListener('change', function (e) {
          var file = e.target.files[0];
          if (!file) return;
          var reader = new FileReader();
          reader.onload = function (ev) {
            if (store.importJSON(ev.target.result)) {
              self.refresh().then(function () { self.showToast('Cards imported!'); });
            } else {
              self.showToast('Invalid JSON file.', true);
            }
            importFile.value = '';
          };
          reader.readAsText(file);
        });
      }

      // Close drawer on backdrop click
      drawer.addEventListener('click', function (e) {
        if (e.target === drawer) self.closeDrawer();
      });

      this._drawer = drawer;
    },

    /* ── Drawer toggle ─────────────────────────────────────────────────── */
    toggleDrawer: function () {
      if (this._drawer.classList.contains('ahfc-open')) {
        this.closeDrawer();
      } else {
        this.openDrawer();
      }
    },

    openDrawer: function () {
      this._drawer.classList.add('ahfc-open');
      this._drawer.setAttribute('aria-hidden', 'false');
      this.refresh();
    },

    closeDrawer: function () {
      this._drawer.classList.remove('ahfc-open');
      this._drawer.setAttribute('aria-hidden', 'true');
    },

    /* ── Data refresh ───────────────────────────────────────────────────── */
    refresh: function () {
      var self = this;
      if (IS_LOGGED) {
        var status = document.getElementById('ahfc-sync-status');
        if (status) status.textContent = 'Syncing\u2026';
        return api.getAll().then(function (cards) {
          self._cards = cards;
          if (status) status.textContent = 'Synced';
          self._renderList();
        }).catch(function () {
          if (status) status.textContent = 'Sync failed';
        });
      } else {
        self._cards = store.getAll();
        self._renderList();
        return Promise.resolve();
      }
    },

    /* ── List rendering ─────────────────────────────────────────────────── */
    _renderList: function () {
      var self = this;
      var cards = this._filterCards();
      var list  = document.getElementById('ahfc-list');
      if (!list) return;

      if (!cards.length) {
        list.innerHTML = '<p class="ahfc-empty">No cards here yet.</p>';
        return;
      }

      list.innerHTML = '';
      cards.forEach(function (card) {
        list.appendChild(self._buildCard(card));
      });
    },

    _filterCards: function () {
      var cards = this._cards.slice();
      var q     = this._search;

      if (q) {
        cards = cards.filter(function (c) {
          return (c.front  || '').toLowerCase().includes(q) ||
                 (c.reading|| '').toLowerCase().includes(q) ||
                 (c.meaning|| '').toLowerCase().includes(q);
        });
      }

      switch (this._tab) {
        case 'due':
          cards = cards.filter(isDue);
          break;
        case 'hard':
          cards = cards.filter(function (c) { return (c.box || 1) === 1; });
          break;
        case 'easy':
          cards = cards.filter(function (c) { return (c.box || 1) >= 4; });
          break;
        // 'all' – no extra filter
      }

      return cards;
    },

    _buildCard: function (card) {
      var self    = this;
      var id      = String(card.id);
      var flipped = !!this._flipped[id];

      var wrap = document.createElement('div');
      wrap.className = 'ahfc-card' + (flipped ? ' ahfc-flipped' : '');
      wrap.dataset.id = id;

      var inner = document.createElement('div');
      inner.className = 'ahfc-card-inner';

      // Front face
      var front = document.createElement('div');
      front.className = 'ahfc-face ahfc-front';
      front.innerHTML = '<span class="ahfc-kanji">' + esc(card.front) + '</span>';

      // Back face
      var back = document.createElement('div');
      back.className = 'ahfc-face ahfc-back';
      back.innerHTML = [
        card.reading ? '<div class="ahfc-reading">' + esc(card.reading) + '</div>' : '',
        card.meaning ? '<div class="ahfc-meaning">' + esc(card.meaning) + '</div>' : '',
        card.example ? '<div class="ahfc-example">' + esc(card.example) + '</div>' : ''
      ].join('');

      inner.appendChild(front);
      inner.appendChild(back);
      wrap.appendChild(inner);

      // Flip on click
      inner.addEventListener('click', function () {
        self._flipped[id] = !self._flipped[id];
        wrap.classList.toggle('ahfc-flipped', !!self._flipped[id]);
      });

      // Action bar
      var actions = document.createElement('div');
      actions.className = 'ahfc-card-actions';

      if (isDue(card)) {
        var btnEasy = document.createElement('button');
        btnEasy.className = 'ahfc-btn-easy';
        btnEasy.textContent = 'Easy';
        btnEasy.addEventListener('click', function (e) {
          e.stopPropagation();
          self._review(card, 'easy');
        });

        var btnHard = document.createElement('button');
        btnHard.className = 'ahfc-btn-hard';
        btnHard.textContent = 'Hard';
        btnHard.addEventListener('click', function (e) {
          e.stopPropagation();
          self._review(card, 'hard');
        });

        actions.appendChild(btnHard);
        actions.appendChild(btnEasy);
      }

      var btnDel = document.createElement('button');
      btnDel.className = 'ahfc-btn-del';
      btnDel.title = 'Delete card';
      btnDel.innerHTML = '&times;';
      btnDel.addEventListener('click', function (e) {
        e.stopPropagation();
        self._delete(card);
      });

      actions.appendChild(btnDel);

      // Box badge
      var badge = document.createElement('span');
      badge.className = 'ahfc-badge';
      badge.textContent = 'Box ' + (card.box || 1);
      actions.appendChild(badge);

      wrap.appendChild(actions);
      return wrap;
    },

    /* ── Review & delete ────────────────────────────────────────────────── */
    _review: function (card, result) {
      var self = this;
      if (IS_LOGGED) {
        api.review(card.id, result).then(function (updated) {
          self._updateLocal(updated);
          self._renderList();
        }).catch(function () {
          self.showToast('Review failed.', true);
        });
      } else {
        var updated = store.review(card.id, result);
        self._updateLocal(updated);
        self._renderList();
      }
    },

    _delete: function (card) {
      if (!confirm('Delete this card?')) return;
      var self = this;
      if (IS_LOGGED) {
        api.remove(card.id).then(function () {
          self._removeLocal(card.id);
          self._renderList();
        });
      } else {
        store.remove(card.id);
        self._removeLocal(card.id);
        self._renderList();
      }
    },

    _updateLocal: function (updated) {
      for (var i = 0; i < this._cards.length; i++) {
        if (String(this._cards[i].id) === String(updated.id)) {
          this._cards[i] = updated;
          return;
        }
      }
    },

    _removeLocal: function (id) {
      this._cards = this._cards.filter(function (c) {
        return String(c.id) !== String(id);
      });
    },

    /* ── Export / Import ───────────────────────────────────────────────── */
    _exportCards: function () {
      var data;
      if (IS_LOGGED) {
        data = JSON.stringify(this._cards, null, 2);
      } else {
        data = store.exportJSON();
      }
      var blob = new Blob([data], { type: 'application/json' });
      var url  = URL.createObjectURL(blob);
      var a    = document.createElement('a');
      a.href     = url;
      a.download = 'ahovndict-flashcards.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    },

    _importFromDevice: function () {
      var self = this;
      var cards = store.getAll();
      if (!cards.length) {
        self.showToast('No local cards found.', true);
        return;
      }
      var pending = cards.length;
      var done    = 0;
      var failed  = 0;
      cards.forEach(function (c) {
        api.add({
          front:   c.front,
          reading: c.reading,
          meaning: c.meaning,
          example: c.example
        }).then(function () {
          done++;
          if (done + failed === pending) {
            store._cards = [];
            store.save();
            self.refresh().then(function () {
              self.showToast('Imported ' + done + ' card(s) from device!');
            });
          }
        }).catch(function () {
          failed++;
          if (done + failed === pending) {
            self.showToast('Imported ' + done + ', failed ' + failed + '.', !!failed);
          }
        });
      });
    },

    /* ── Toast ──────────────────────────────────────────────────────────── */
    showToast: function (msg, isError) {
      var t = document.createElement('div');
      t.className = 'ahfc-toast' + (isError ? ' ahfc-toast-error' : '');
      t.textContent = msg;
      document.body.appendChild(t);
      setTimeout(function () {
        t.classList.add('ahfc-toast-hide');
        setTimeout(function () { document.body.removeChild(t); }, 400);
      }, 2800);
    }
  };

  /* ═══════════════════════════════════════════════════════════════════════
   * Escape HTML
   * ═══════════════════════════════════════════════════════════════════════ */
  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  /* ═══════════════════════════════════════════════════════════════════════
   * Boot
   * ═══════════════════════════════════════════════════════════════════════ */
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { ui.init(); });
  } else {
    ui.init();
  }

}());
