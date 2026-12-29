/*
 * 语音播报客户端（无依赖）
 * 用法：
 *   <script src=".../speech-client.js"></script>
 *   <button data-speech="请闭上您的眼睛">朗读</button>
 *   或 window.ADSpeech.speak('文本', { voice: 'zh-CN-XiaoxiaoNeural', engine: 'auto' })
 * 默认请求 http://127.0.0.1:8787/api/speech/tts，可用 window.AD_SPEECH_BASE 覆盖
 * （设为空字符串表示同源 /api/speech/tts，交给反向代理转发）。
 * 服务不可用时回退浏览器 speechSynthesis（不保证离线中文语音）。
 */
(function () {
  var DEFAULT_BASE = 'http://127.0.0.1:8787';
  var DEFAULT_VOICE = 'zh-CN-XiaoxiaoNeural';
  var current = null;
  var currentSrc = null;
  var currentOnEnd = null;
  var currentPaused = false;

  function base() {
    var custom = window.AD_SPEECH_BASE;
    var raw = typeof custom === 'string' ? custom : DEFAULT_BASE;
    return String(raw).replace(/\/+$/, '');
  }

  function settleCurrent(source) {
    var cb = currentOnEnd;
    currentOnEnd = null;
    currentPaused = false;
    if (cb) {
      try { cb(source ? { source: source } : null); } catch (e) {}
    }
  }

  function stop() {
    if (current) {
      try { current.pause(); } catch (e) {}
      current = null;
    }
    if (currentSrc) {
      try { URL.revokeObjectURL(currentSrc); } catch (e) {}
      currentSrc = null;
    }
    if (window.speechSynthesis) {
      try { window.speechSynthesis.cancel(); } catch (e) {}
    }
    settleCurrent(null);
  }

  function pause() {
    if (current) {
      try { current.pause(); currentPaused = true; } catch (e) {}
      return;
    }
    if (window.speechSynthesis && window.speechSynthesis.speaking) {
      try { window.speechSynthesis.pause(); currentPaused = true; } catch (e) {}
    }
  }

  function resume() {
    if (current) {
      currentPaused = false;
      var playing = current.play();
      if (playing && playing.catch) { playing.catch(function () {}); }
      return;
    }
    if (window.speechSynthesis && window.speechSynthesis.paused) {
      try { window.speechSynthesis.resume(); currentPaused = false; } catch (e) {}
    }
  }

  function browserSpeak(text, onEnd) {
    return new Promise(function (resolve, reject) {
      if (!window.speechSynthesis) { reject(new Error('browser speechSynthesis unavailable')); return; }
      try { window.speechSynthesis.cancel(); } catch (e) {}
      var u = new SpeechSynthesisUtterance(text);
      u.lang = 'zh-CN';
      u.rate = 0.95;
      currentOnEnd = onEnd || null;
      u.onend = function () { settleCurrent('browser'); resolve({ source: 'browser' }); };
      u.onerror = function (e) { settleCurrent(null); reject(new Error(e && e.error ? e.error : 'browser tts error')); };
      window.speechSynthesis.speak(u);
    });
  }

  function speak(text, opts) {
    opts = opts || {};
    text = String(text == null ? '' : text).trim();
    if (!text) { return Promise.resolve({ source: 'none' }); }
    stop();
    var voice = opts.voice || window.AD_SPEECH_VOICE || DEFAULT_VOICE;
    var engine = opts.engine || 'auto';
    var onEnd = typeof opts.onEnd === 'function' ? opts.onEnd : null;
    var url = base() + '/api/speech/tts?text=' + encodeURIComponent(text) +
      '&voice=' + encodeURIComponent(voice) + '&engine=' + encodeURIComponent(engine);
    return fetch(url).then(function (res) {
      if (!res.ok) { throw new Error('tts http ' + res.status); }
      return res.blob();
    }).then(function (blob) {
      return new Promise(function (resolve, reject) {
        var src = URL.createObjectURL(blob);
        var audio = new Audio(src);
        current = audio;
        currentSrc = src;
        currentOnEnd = onEnd;
        var ended = false;
        function release() {
          if (current === audio) { current = null; }
          if (currentSrc === src) {
            try { URL.revokeObjectURL(src); } catch (e) {}
            currentSrc = null;
          }
        }
        audio.onended = function () {
          if (ended) { return; }
          ended = true;
          release();
          settleCurrent('server');
        };
        audio.onerror = function () {
          release();
          if (!ended) { ended = true; reject(new Error('audio play error')); }
        };
        audio.play().then(function () {
          resolve({ source: 'server' });
        }).catch(function (err) {
          if (ended) { return; }
          ended = true;
          release();
          reject(err);
        });
      });
    }).then(function (r) {
      if (opts.onSource) { try { opts.onSource(r); } catch (e) {} }
      return r;
    }).catch(function (err) {
      // 本地服务不可用时回退浏览器语音合成
      return browserSpeak(text, onEnd).then(function (r) {
        if (opts.onSource) { try { opts.onSource(r); } catch (e) {} }
        return r;
      }, function () { throw err; });
    });
  }

  // 统一入口：<button data-speech="文本"> 或任意带 data-speech 的元素
  document.addEventListener('click', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('[data-speech]') : null;
    if (!el) { return; }
    e.preventDefault();
    var text = el.getAttribute('data-speech') || el.textContent;
    if (el.getAttribute('data-speaking') === '1') {
      stop();
      el.removeAttribute('data-speaking');
      el.classList.remove('speaking');
      return;
    }
    var all = document.querySelectorAll('[data-speaking="1"]');
    for (var i = 0; i < all.length; i++) {
      all[i].removeAttribute('data-speaking');
      all[i].classList.remove('speaking');
    }
    el.setAttribute('data-speaking', '1');
    el.classList.add('speaking');
    speak(text, {
      onEnd: function () {
        el.removeAttribute('data-speaking');
        el.classList.remove('speaking');
      }
    }).catch(function () {
      el.removeAttribute('data-speaking');
      el.classList.remove('speaking');
      el.setAttribute('title', '语音服务未启动（请先运行 speech-broadcast/server.py）');
      alert('语音服务未启动或无法播放，请确认 http://127.0.0.1:8787 已运行（或允许浏览器语音播报）。');
    });
  });

  // ---- 自动模式：给既有页面注入朗读按钮（需要 script 带 data-speech-auto 属性） ----
  var SVG_SPEAKER = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" ' +
    'stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M11 5 6 9H3v6h3l5 4V5z"></path><path d="M15.5 8.5a5 5 0 0 1 0 7"></path>' +
    '<path d="M18.5 5.5a9 9 0 0 1 0 13"></path></svg>';

  function ensureStyle() {
    if (document.getElementById('ad-speech-style')) { return; }
    var s = document.createElement('style');
    s.id = 'ad-speech-style';
    s.textContent = '' +
      '.speech-btn{display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;' +
      'margin-left:6px;padding:0;border:1px solid #dbe3ee;border-radius:999px;background:#fff;color:#2563eb;' +
      'cursor:pointer;vertical-align:middle;line-height:1;box-shadow:0 1px 2px rgba(15,23,42,.06);' +
      'transition:background .15s,border-color .15s,color .15s,transform .1s;flex:none}' +
      '.speech-btn:hover{background:#eff6ff;border-color:#bfdbfe}' +
      '.speech-btn:active{transform:scale(.94)}' +
      '.speech-btn:focus-visible{outline:2px solid #93c5fd;outline-offset:1px}' +
      '.speech-btn.speaking{background:#2563eb;border-color:#2563eb;color:#fff}' +
      '.speech-btn svg{display:block}';
    (document.head || document.documentElement).appendChild(s);
  }

  function addButton(el, text) {
    text = String(text || '').replace(/\s+/g, ' ').trim();
    if (!text || el.querySelector('.speech-btn')) { return; }
    ensureStyle();
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'speech-btn';
    b.setAttribute('data-speech', text);
    b.setAttribute('title', '朗读：' + text.slice(0, 40));
    b.setAttribute('aria-label', '朗读题目');
    b.innerHTML = SVG_SPEAKER;
    el.appendChild(b);
  }

  function injectButtons() {
    // 题目 <legend>（T-004 医生端与患者端答题页通用）
    var legends = document.querySelectorAll('.question fieldset legend');
    for (var i = 0; i < legends.length; i++) {
      var legend = legends[i];
      if (legend.querySelector('.speech-btn')) { continue; }
      var text = legend.textContent.replace(/^\s*\d+\.\s*/, '');
      addButton(legend, text);
    }
    // T-005 复杂记录：②区题目标签
    var labels = document.querySelectorAll('.item-row .label');
    for (var j = 0; j < labels.length; j++) {
      var label = labels[j];
      if (label.querySelector('.speech-btn')) { continue; }
      var labelText = label.textContent.replace(/^\s*\d+\.\d+\s*/, '');
      addButton(label, labelText);
    }
    // T-005 复杂记录：①区题图/指导语文字卡
    var instructions = document.querySelectorAll('.z1 div[style*="font-size:16px"]');
    for (var k = 0; k < instructions.length; k++) {
      var ins = instructions[k];
      if (ins.querySelector('.speech-btn')) { continue; }
      addButton(ins, ins.textContent);
    }
    // 患者端 / 家属端门户：评估卡片标题（听清是哪份量表）
    var cards = document.querySelectorAll('.assessment-card h3');
    for (var n = 0; n < cards.length; n++) {
      var cardTitle = cards[n];
      if (cardTitle.querySelector('.speech-btn')) { continue; }
      addButton(cardTitle, cardTitle.textContent);
    }
  }

  var thisScript = document.currentScript;
  var autoMode = (thisScript && thisScript.hasAttribute('data-speech-auto')) || window.AD_SPEECH_AUTO === true;
  if (autoMode) {
    var run = function () {
      injectButtons();
      var pending = false;
      if (window.MutationObserver) {
        var mo = new MutationObserver(function () {
          if (pending) { return; }
          pending = true;
          setTimeout(function () { pending = false; injectButtons(); }, 30);
        });
        mo.observe(document.documentElement, { childList: true, subtree: true });
      }
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', run);
    } else {
      run();
    }
  }

  window.ADSpeech = { speak: speak, stop: stop, pause: pause, resume: resume, base: base, inject: injectButtons };
})();
