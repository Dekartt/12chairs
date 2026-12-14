(function (global) {
  'use strict';

  var STORAGE_TIP_KEY = 'chairs12_rotate_tip_dismissed';
  var boundButtons = [];
  var tipBannerEl = null;

  function isFullscreen() {
    var doc = global.document;
    if (!doc) return false;
    return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
  }

  function lockLandscape() {
    try {
      var so = global.screen && global.screen.orientation;
      if (so && typeof so.lock === 'function') {
        var res = so.lock('landscape');
        if (res && typeof res.catch === 'function') {
          res.catch(function () {});
        }
      }
    } catch (e) {}
  }

  function unlockOrientation() {
    try {
      var so = global.screen && global.screen.orientation;
      if (so && typeof so.unlock === 'function') {
        so.unlock();
      }
    } catch (e) {}
  }

  function revealRotateTip() {
    if (!tipBannerEl) return;
    tipBannerEl.classList.remove('dismissed');
    try {
      if (global.sessionStorage) {
        global.sessionStorage.removeItem(STORAGE_TIP_KEY);
      }
    } catch (e) {}
  }

  function syncUI() {
    var doc = global.document;
    var fs = isFullscreen();
    if (doc && doc.documentElement) {
      doc.documentElement.classList.toggle('is-fullscreen', fs);
    }

    for (var i = 0; i < boundButtons.length; i++) {
      var item = boundButtons[i];
      var el = item.el;
      if (!el || !el.isConnected) continue;
      el.setAttribute('aria-pressed', fs ? 'true' : 'false');
      el.setAttribute('data-fullscreen', fs ? 'true' : 'false');
      el.title = fs ? 'Выйти из полноэкранного режима' : 'На весь экран';
      if (item.showText) {
        el.textContent = fs ? item.exitFullLabel : item.fullLabel;
      } else {
        el.textContent = item.compactLabel;
      }
    }
  }

  function toggleFullscreen(onUnavailable) {
    var doc = global.document;
    if (!doc) return;

    if (isFullscreen()) {
      var exitFn = doc.exitFullscreen || doc.webkitExitFullscreen;
      if (typeof exitFn === 'function') {
        try {
          var exRes = exitFn.call(doc);
          if (exRes && typeof exRes.then === 'function') {
            exRes.then(function () {
              unlockOrientation();
              syncUI();
            }).catch(function () {
              unlockOrientation();
              syncUI();
            });
          } else {
            unlockOrientation();
            syncUI();
          }
        } catch (e) {
          unlockOrientation();
          syncUI();
        }
      } else {
        unlockOrientation();
        syncUI();
      }
      return;
    }

    var root = doc.documentElement;
    var reqFn = root && (root.requestFullscreen || root.webkitRequestFullscreen);
    if (typeof reqFn !== 'function') {
      lockLandscape();
      if (typeof onUnavailable === 'function') onUnavailable();
      syncUI();
      return;
    }

    try {
      var reqRes = reqFn.call(root);
      if (reqRes && typeof reqRes.then === 'function') {
        reqRes.then(function () {
          lockLandscape();
          syncUI();
        }).catch(function () {
          lockLandscape();
          if (typeof onUnavailable === 'function') onUnavailable();
          syncUI();
        });
      } else {
        lockLandscape();
        syncUI();
      }
    } catch (e) {
      lockLandscape();
      if (typeof onUnavailable === 'function') onUnavailable();
      syncUI();
    }
  }

  function bindButton(el, opts) {
    if (!el) return;
    opts = opts || {};
    var entry = {
      el: el,
      compactLabel: opts.compactLabel || '\u26F6',
      fullLabel: opts.fullLabel || '\u26F6 \u041D\u0430 \u0432\u0435\u0441\u044C \u044D\u043A\u0440\u0430\u043D',
      exitFullLabel: opts.exitFullLabel || '\u26F6 \u0421\u0432\u0435\u0440\u043D\u0443\u0442\u044C',
      showText: Boolean(opts.showText)
    };
    boundButtons.push(entry);
    el.addEventListener('click', function () {
      toggleFullscreen(revealRotateTip);
    });
    syncUI();
  }

  function initRotateTip(bannerEl, closeBtnEl) {
    tipBannerEl = bannerEl || null;
    if (!tipBannerEl) return;

    try {
      if (global.sessionStorage && global.sessionStorage.getItem(STORAGE_TIP_KEY) === '1') {
        tipBannerEl.classList.add('dismissed');
      }
    } catch (e) {}

    if (closeBtnEl) {
      closeBtnEl.addEventListener('click', function () {
        tipBannerEl.classList.add('dismissed');
        try {
          if (global.sessionStorage) {
            global.sessionStorage.setItem(STORAGE_TIP_KEY, '1');
          }
        } catch (e) {}
      });
    }
  }

  if (global.document) {
    global.document.addEventListener('fullscreenchange', syncUI);
    global.document.addEventListener('webkitfullscreenchange', syncUI);
  }

  global.ScreenMode = {
    isFullscreen: isFullscreen,
    toggleFullscreen: toggleFullscreen,
    bindButton: bindButton,
    initRotateTip: initRotateTip,
    revealRotateTip: revealRotateTip
  };
})(window);
