/* 静态版解密引导：密码 → PBKDF2 → AES-256-GCM 解密 → 挂回 window → 加载 app.js
   设计要点：产品数据全程以密文形式存在于 lockdata.js，密码错则拿不到任何明文。 */
(function () {
  'use strict';

  var L = window.__QD_LOCK;
  var box = document.getElementById('qdLock');
  var msg = document.getElementById('qdLockMsg');
  var inp = document.getElementById('qdLockPass');
  var btn = document.getElementById('qdLockBtn');
  var SK = 'qd_k';

  function b64ToBuf(s) {
    var bin = atob(s), n = bin.length, u = new Uint8Array(n);
    for (var i = 0; i < n; i++) u[i] = bin.charCodeAt(i);
    return u;
  }
  function bufToB64(buf) {
    var u = new Uint8Array(buf), s = '', CH = 0x8000;
    for (var i = 0; i < u.length; i += CH) {
      s += String.fromCharCode.apply(null, u.subarray(i, i + CH));
    }
    return btoa(s);
  }
  function say(t, color) {
    msg.textContent = t || '';
    msg.style.color = color || '#AF4A37';
  }

  function enterApp() {
    box.classList.add('off');
    setTimeout(function () { if (box.parentNode) box.parentNode.removeChild(box); }, 200);
    var s = document.createElement('script');
    s.src = 'app.js?v=966734f9';
    s.async = false;
    s.onerror = function () { alert('页面脚本加载失败，请刷新重试'); };
    document.body.appendChild(s);
  }

  function deriveKey(pw) {
    var enc = new TextEncoder().encode(pw);
    return crypto.subtle.importKey('raw', enc, { name: 'PBKDF2' }, false, ['deriveKey']).then(function (base) {
      return crypto.subtle.deriveKey(
        { name: 'PBKDF2', salt: b64ToBuf(L.s), iterations: L.it, hash: 'SHA-256' },
        base, { name: 'AES-GCM', length: 256 }, true, ['decrypt']
      );
    });
  }

  function inflate(buf) {
    if (!L.z) return Promise.resolve(new TextDecoder().decode(buf));
    if (typeof DecompressionStream === 'undefined' || typeof Blob === 'undefined' || !Blob.prototype.stream) {
      return Promise.reject(new Error('NO_INFLATE'));
    }
    var stream = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
    return new Response(stream).text();
  }

  function decryptWith(key) {
    return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64ToBuf(L.n) }, key, b64ToBuf(L.c))
      .then(inflate)
      .then(function (txt) {
        var data = JSON.parse(txt);
        Object.keys(data).forEach(function (k) { window[k] = data[k]; });
      });
  }

  function trySession() {
    var raw = sessionStorage.getItem(SK);
    if (!raw) return Promise.resolve(false);
    return crypto.subtle.importKey('raw', b64ToBuf(raw), { name: 'AES-GCM' }, true, ['decrypt'])
      .then(function (key) { return decryptWith(key).then(function () { return true; }); })
      .catch(function () { sessionStorage.removeItem(SK); return false; });
  }

  function submit() {
    var pw = inp.value;
    if (!pw) { say('请输入密码'); inp.focus(); return; }
    btn.disabled = true;
    btn.textContent = '校验中…';
    say('');
    deriveKey(pw)
      .then(function (key) {
        return decryptWith(key).then(function () {
          return crypto.subtle.exportKey('raw', key).then(function (raw) {
            sessionStorage.setItem(SK, bufToB64(raw));
          });
        });
      })
      .then(enterApp)
      .catch(function (err) {
        btn.disabled = false;
        btn.textContent = '进 入';
        if (err && err.message === 'NO_INFLATE') {
          say('浏览器版本过低，请用 Chrome / Edge 最新版打开');
        } else {
          say('密码不对，再试一次');
        }
        inp.select();
      });
  }

  btn.addEventListener('click', submit);
  inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') submit(); });

  (function init() {
    if (!L) { say('数据文件缺失，请刷新页面'); return; }
    if (!(window.crypto && crypto.subtle && window.TextEncoder)) {
      say('当前环境无法解密。请用 https 地址打开，或本地起服务访问（不要直接双击 HTML）');
      return;
    }
    trySession().then(function (hit) {
      if (hit) { enterApp(); return; }
      inp.focus();
    });
  })();
})();
