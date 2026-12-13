(function (global) {
  'use strict';

  var STORAGE_KEY = 'chairs12_quest_state';
  var EP_KEYS = ['ep1_done', 'ep2_done', 'ep3_done'];

  function createDefaultState() {
    return {
      ep1_done: false,
      ep2_done: false,
      ep3_done: false,
      completedAt: {},
      flags: {}
    };
  }

  var memoryFallback = createDefaultState();

  function getStorage() {
    try {
      if (global.localStorage) {
        var testKey = '__chairs12_ls_test__';
        global.localStorage.setItem(testKey, '1');
        global.localStorage.removeItem(testKey);
        return global.localStorage;
      }
    } catch (e) {
      return null;
    }
    return null;
  }

  function isPlainObject(val) {
    return Boolean(val) && typeof val === 'object' && !Array.isArray(val);
  }

  function normalizeState(raw) {
    var base = createDefaultState();
    if (!isPlainObject(raw)) {
      return base;
    }
    for (var i = 0; i < EP_KEYS.length; i++) {
      var k = EP_KEYS[i];
      base[k] = Boolean(raw[k]);
    }
    if (isPlainObject(raw.completedAt)) {
      base.completedAt = Object.assign({}, raw.completedAt);
    }
    if (isPlainObject(raw.flags)) {
      base.flags = Object.assign({}, raw.flags);
    }
    return base;
  }

  function load() {
    var storage = getStorage();
    if (!storage) {
      return normalizeState(memoryFallback);
    }

    var state = createDefaultState();
    try {
      var raw = storage.getItem(STORAGE_KEY);
      if (raw) {
        state = normalizeState(JSON.parse(raw));
      }
    } catch (e) {
      state = normalizeState(memoryFallback);
    }

    try {
      for (var i = 0; i < EP_KEYS.length; i++) {
        var key = EP_KEYS[i];
        var flat = storage.getItem(key);
        if (flat === 'true' || flat === '1') {
          state[key] = true;
        }
      }
    } catch (e) {
      // Ignore storage read error
    }

    memoryFallback = normalizeState(state);
    return state;
  }

  function save(nextState) {
    var normalized = normalizeState(nextState);
    memoryFallback = normalizeState(normalized);

    var storage = getStorage();
    if (storage) {
      try {
        storage.setItem(STORAGE_KEY, JSON.stringify(normalized));
        for (var i = 0; i < EP_KEYS.length; i++) {
          var key = EP_KEYS[i];
          if (normalized[key]) {
            storage.setItem(key, 'true');
          } else {
            storage.removeItem(key);
          }
        }
      } catch (e) {
        // Keep in-memory fallback updated even if quota/storage fails
      }
    }

    return normalizeState(normalized);
  }

  function markEpisodeDone(epNum, meta) {
    var n = Number(epNum);
    if (!Number.isFinite(n) || n < 1) {
      return load();
    }
    var state = load();
    var epKey = 'ep' + n + '_done';
    state[epKey] = true;
    state.completedAt['ep' + n] = new Date().toISOString();
    if (isPlainObject(meta)) {
      state.flags = Object.assign({}, state.flags, meta);
    }
    return save(state);
  }

  function isEpisodeDone(epNum) {
    var n = Number(epNum);
    if (!Number.isFinite(n) || n < 1) {
      return false;
    }
    var state = load();
    return Boolean(state['ep' + n + '_done']);
  }

  function getFlag(key, fallback) {
    if (typeof fallback === 'undefined') {
      fallback = null;
    }
    var state = load();
    if (Object.prototype.hasOwnProperty.call(state.flags, key)) {
      return state.flags[key];
    }
    return fallback;
  }

  function setFlag(key, value) {
    var state = load();
    state.flags[key] = value;
    return save(state);
  }

  function reset() {
    var fresh = createDefaultState();
    memoryFallback = createDefaultState();
    var storage = getStorage();
    if (storage) {
      try {
        storage.removeItem(STORAGE_KEY);
        for (var i = 0; i < EP_KEYS.length; i++) {
          storage.removeItem(EP_KEYS[i]);
        }
      } catch (e) {
        // Ignore storage removal errors
      }
    }
    return fresh;
  }

  global.QuestState = {
    STORAGE_KEY: STORAGE_KEY,
    load: load,
    save: save,
    markEpisodeDone: markEpisodeDone,
    isEpisodeDone: isEpisodeDone,
    getFlag: getFlag,
    setFlag: setFlag,
    reset: reset
  };
})(window);
