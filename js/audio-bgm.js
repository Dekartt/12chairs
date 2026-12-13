(function (global) {
  'use strict';

  var TRACKS = {
    bedroom: './assets/audio/bgm_bedroom.mp3',
    street: './assets/audio/bgm_street.mp3',
    dreams: './assets/audio/bgm_dreams.mp3'
  };

  var STORAGE_KEY_FALLBACK = 'chairs12_bgm_muted';
  var BASE_VOLUME = 0.32;
  var DUCK_VOLUME = 0.15;
  var AUTOPLAY_FADE_MS = 800;
  var CROSSFADE_MS = 1200;

  var deckA = createDeck();
  var deckB = createDeck();
  var activeDeck = null;

  var currentSrc = '';
  var muted = readMutedPref();
  var isPlaying = false;
  var awaitingGesture = false;
  var pausedByVisibility = false;
  var ducked = false;

  var fadeRaf = 0;
  var duckRaf = 0;
  var duckTimer = 0;
  var unlockArmed = false;
  var boundButtons = [];

  function createDeck() {
    var a = new Audio();
    a.loop = true;
    a.preload = 'auto';
    a.volume = 0;
    a._trackUrl = '';
    return a;
  }

  function readMutedPref() {
    try {
      if (global.QuestState && typeof global.QuestState.getFlag === 'function') {
        var flag = global.QuestState.getFlag('bgmMuted', null);
        if (typeof flag === 'boolean') return flag;
      }
    } catch (e) {}
    try {
      return global.localStorage && global.localStorage.getItem(STORAGE_KEY_FALLBACK) === 'true';
    } catch (e) {
      return false;
    }
  }

  function writeMutedPref(val) {
    var next = Boolean(val);
    try {
      if (global.localStorage) {
        global.localStorage.setItem(STORAGE_KEY_FALLBACK, String(next));
      }
    } catch (e) {}
    try {
      if (global.QuestState && typeof global.QuestState.setFlag === 'function') {
        global.QuestState.setFlag('bgmMuted', next);
      }
    } catch (e) {}
  }

  function getTargetVolume() {
    return ducked ? DUCK_VOLUME : BASE_VOLUME;
  }

  function clampVol(v) {
    return Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));
  }

  function cancelFades() {
    if (fadeRaf) {
      cancelAnimationFrame(fadeRaf);
      fadeRaf = 0;
    }
    if (duckRaf) {
      cancelAnimationFrame(duckRaf);
      duckRaf = 0;
    }
  }

  function getOtherDeck(deck) {
    return deck === deckA ? deckB : deckA;
  }

  function getUiState() {
    if (muted) return 'muted';
    if (awaitingGesture) return 'awaiting-gesture';
    if (pausedByVisibility) return 'paused-hidden';
    if (isPlaying) return 'playing';
    return 'idle';
  }

  function syncUI() {
    var docEl = global.document && global.document.documentElement;
    var stateName = getUiState();
    if (docEl) {
      docEl.dataset.bgmTrack = currentSrc || '';
      docEl.dataset.bgmState = stateName;
    }

    for (var i = 0; i < boundButtons.length; i++) {
      var btn = boundButtons[i];
      if (!btn || !btn.isConnected) continue;
      if (muted) {
        btn.textContent = '\u266B \u041C\u0443\u0437\u044B\u043A\u0430: \u0412\u042B\u041A\u041B';
        btn.classList.remove('bgm-pulse');
        btn.classList.add('bgm-muted');
        btn.setAttribute('aria-pressed', 'false');
      } else if (awaitingGesture) {
        btn.textContent = '\u266B \u0412\u043A\u043B\u044E\u0447\u0438\u0442\u044C \u043C\u0443\u0437\u044B\u043A\u0443';
        btn.classList.add('bgm-pulse');
        btn.classList.remove('bgm-muted');
        btn.setAttribute('aria-pressed', 'false');
      } else {
        btn.textContent = '\u266B \u041C\u0443\u0437\u044B\u043A\u0430: \u0412\u041A\u041B';
        btn.classList.remove('bgm-pulse');
        btn.classList.remove('bgm-muted');
        btn.setAttribute('aria-pressed', 'true');
      }
    }
  }

  function safePlay(deck, onSuccess, onBlocked) {
    try {
      var p = deck.play();
      if (p && typeof p.then === 'function') {
        p.then(function () {
          if (onSuccess) onSuccess();
        }).catch(function () {
          if (onBlocked) onBlocked();
        });
      } else {
        if (onSuccess) onSuccess();
      }
    } catch (e) {
      if (onBlocked) onBlocked();
    }
  }

  function armUnlockListeners() {
    if (unlockArmed || !global.document) return;
    unlockArmed = true;
    global.document.addEventListener('pointerdown', handleFirstGesture, { capture: true, passive: true });
    global.document.addEventListener('keydown', handleFirstGesture, { capture: true, passive: true });
    global.document.addEventListener('touchstart', handleFirstGesture, { capture: true, passive: true });
  }

  function disarmUnlockListeners() {
    if (!unlockArmed || !global.document) return;
    unlockArmed = false;
    global.document.removeEventListener('pointerdown', handleFirstGesture, { capture: true });
    global.document.removeEventListener('keydown', handleFirstGesture, { capture: true });
    global.document.removeEventListener('touchstart', handleFirstGesture, { capture: true });
  }

  function handleFirstGesture(ev) {
    if (ev && ev.target && typeof ev.target.closest === 'function') {
      if (ev.target.closest('[data-bgm-toggle]')) {
        return;
      }
    }
    disarmUnlockListeners();
    if (!muted && currentSrc) {
      startDeck(currentSrc, AUTOPLAY_FADE_MS, true);
    }
  }

  function crossfadeDecks(outDeck, inDeck, durationMs) {
    cancelFades();
    var dur = Math.max(0, durationMs || 0);
    var outStart = outDeck ? clampVol(outDeck.volume) : 0;
    var inStart = inDeck ? clampVol(inDeck.volume) : 0;

    if (dur === 0) {
      if (outDeck && outDeck !== inDeck) {
        outDeck.volume = 0;
        try { outDeck.pause(); } catch (e) {}
      }
      if (inDeck) {
        inDeck.volume = clampVol(getTargetVolume());
      }
      return;
    }

    var t0 = performance.now();
    function tick(now) {
      var progress = Math.min(1, (now - t0) / dur);
      var eased = progress * (2 - progress);
      var target = getTargetVolume();

      if (inDeck) {
        inDeck.volume = clampVol(inStart + (target - inStart) * eased);
      }
      if (outDeck && outDeck !== inDeck) {
        outDeck.volume = clampVol(outStart * (1 - eased));
      }

      if (progress < 1) {
        fadeRaf = requestAnimationFrame(tick);
      } else {
        fadeRaf = 0;
        if (outDeck && outDeck !== inDeck) {
          outDeck.volume = 0;
          try { outDeck.pause(); } catch (e) {}
        }
      }
    }
    fadeRaf = requestAnimationFrame(tick);
  }

  function rampVolume(deck, targetVol, durationMs, onDone) {
    if (!deck) return;
    if (duckRaf) {
      cancelAnimationFrame(duckRaf);
      duckRaf = 0;
    }
    var startVol = clampVol(deck.volume);
    var dur = Math.max(0, durationMs || 0);
    if (dur === 0) {
      deck.volume = clampVol(targetVol);
      if (onDone) onDone();
      return;
    }
    var t0 = performance.now();
    function tick(now) {
      var p = Math.min(1, (now - t0) / dur);
      var eased = p * (2 - p);
      deck.volume = clampVol(startVol + (targetVol - startVol) * eased);
      if (p < 1) {
        duckRaf = requestAnimationFrame(tick);
      } else {
        duckRaf = 0;
        if (onDone) onDone();
      }
    }
    duckRaf = requestAnimationFrame(tick);
  }

  function startDeck(src, fadeMs, keepPosition) {
    if (!src || muted) return;
    if (global.document && global.document.visibilityState === 'hidden') {
      pausedByVisibility = true;
      syncUI();
      return;
    }

    var wasPlaying = isPlaying;
    var oldDeck = activeDeck;
    var reuseSameDeck = keepPosition && oldDeck && oldDeck._trackUrl === src;
    var nextDeck = reuseSameDeck ? oldDeck : getOtherDeck(oldDeck);

    activeDeck = nextDeck;
    if (!reuseSameDeck) {
      if (nextDeck._trackUrl !== src) {
        nextDeck._trackUrl = src;
        nextDeck.src = src;
      }
      try { nextDeck.currentTime = 0; } catch (e) {}
    }
    nextDeck.loop = true;
    nextDeck.volume = 0;

    safePlay(
      nextDeck,
      function () {
        if (muted || currentSrc !== src) {
          try { nextDeck.pause(); } catch (e) {}
          return;
        }
        isPlaying = true;
        awaitingGesture = false;
        pausedByVisibility = false;
        disarmUnlockListeners();
        var fade = (typeof fadeMs === 'number') ? fadeMs : (wasPlaying ? CROSSFADE_MS : AUTOPLAY_FADE_MS);
        crossfadeDecks(reuseSameDeck ? null : oldDeck, nextDeck, fade);
        syncUI();
      },
      function () {
        isPlaying = false;
        awaitingGesture = true;
        try { nextDeck.pause(); } catch (e) {}
        if (oldDeck && oldDeck !== nextDeck) {
          try { oldDeck.pause(); } catch (e) {}
        }
        activeDeck = oldDeck && oldDeck._trackUrl === src ? oldDeck : nextDeck;
        armUnlockListeners();
        syncUI();
      }
    );
  }

  function playTrack(src, opts) {
    if (!src) return;
    opts = opts || {};
    var fadeMs = typeof opts.fadeMs === 'number' ? opts.fadeMs : undefined;

    if (src === currentSrc) {
      syncUI();
      if (muted) return;
      if (isPlaying) return;
      if (awaitingGesture) return;
      startDeck(src, fadeMs !== undefined ? fadeMs : AUTOPLAY_FADE_MS, true);
      return;
    }

    currentSrc = src;
    if (muted) {
      stopAllImmediate();
      syncUI();
      return;
    }

    if (awaitingGesture) {
      if (activeDeck) {
        activeDeck._trackUrl = src;
        activeDeck.src = src;
      }
      armUnlockListeners();
      syncUI();
      return;
    }

    startDeck(src, fadeMs !== undefined ? fadeMs : (isPlaying ? CROSSFADE_MS : AUTOPLAY_FADE_MS), false);
  }

  function stopAllImmediate() {
    cancelFades();
    if (duckTimer) {
      clearTimeout(duckTimer);
      duckTimer = 0;
    }
    ducked = false;
    isPlaying = false;
    pausedByVisibility = false;
    [deckA, deckB].forEach(function (d) {
      d.volume = 0;
      try { d.pause(); } catch (e) {}
    });
  }

  function setMuted(nextMuted) {
    var flag = Boolean(nextMuted);
    muted = flag;
    writeMutedPref(flag);

    if (flag) {
      awaitingGesture = false;
      disarmUnlockListeners();
      cancelFades();
      if (duckTimer) {
        clearTimeout(duckTimer);
        duckTimer = 0;
      }
      ducked = false;
      var playingDeck = activeDeck;
      if (isPlaying && playingDeck) {
        isPlaying = false;
        pausedByVisibility = false;
        syncUI();
        rampVolume(playingDeck, 0, 260, function () {
          stopAllImmediate();
          syncUI();
        });
      } else {
        stopAllImmediate();
        syncUI();
      }
      return;
    }

    if (currentSrc) {
      startDeck(currentSrc, AUTOPLAY_FADE_MS, true);
    } else {
      syncUI();
    }
  }

  function toggle() {
    if (muted) {
      setMuted(false);
    } else if (awaitingGesture || (!isPlaying && currentSrc)) {
      muted = false;
      writeMutedPref(false);
      awaitingGesture = false;
      disarmUnlockListeners();
      startDeck(currentSrc, AUTOPLAY_FADE_MS, true);
    } else {
      setMuted(true);
    }
    return !muted;
  }

  function duck(durationMs) {
    if (!isPlaying || muted || !activeDeck || fadeRaf) return;
    var dur = Math.max(150, typeof durationMs === 'number' ? durationMs : 700);
    ducked = true;
    rampVolume(activeDeck, DUCK_VOLUME, 90);
    if (duckTimer) clearTimeout(duckTimer);
    duckTimer = setTimeout(function () {
      duckTimer = 0;
      ducked = false;
      if (isPlaying && !muted && activeDeck && !fadeRaf) {
        rampVolume(activeDeck, BASE_VOLUME, 260);
      }
    }, dur);
  }

  function bindButton(el) {
    if (!el) return;
    el.setAttribute('data-bgm-toggle', '1');
    if (boundButtons.indexOf(el) === -1) {
      boundButtons.push(el);
      el.addEventListener('click', function () {
        toggle();
      });
    }
    syncUI();
  }

  if (global.document) {
    global.document.addEventListener('visibilitychange', function () {
      if (global.document.visibilityState === 'hidden') {
        if (isPlaying && !muted) {
          cancelFades();
          isPlaying = false;
          pausedByVisibility = true;
          [deckA, deckB].forEach(function (d) {
            try { d.pause(); } catch (e) {}
          });
          syncUI();
        }
      } else if (global.document.visibilityState === 'visible') {
        if (pausedByVisibility && !muted && currentSrc) {
          pausedByVisibility = false;
          startDeck(currentSrc, 450, true);
        }
      }
    });
  }

  global.addEventListener('storage', function (ev) {
    if (!ev) return;
    var qKey = global.QuestState && global.QuestState.STORAGE_KEY;
    if (ev.key === STORAGE_KEY_FALLBACK || (qKey && ev.key === qKey)) {
      var next = readMutedPref();
      if (next !== muted) {
        setMuted(next);
      }
    }
  });

  syncUI();

  global.BGM = {
    TRACKS: TRACKS,
    playTrack: playTrack,
    toggle: toggle,
    setMuted: setMuted,
    isMuted: function () { return muted; },
    duck: duck,
    bindButton: bindButton,
    getCurrentTrack: function () { return currentSrc; },
    getState: getUiState
  };
})(window);
