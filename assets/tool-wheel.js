/* 幸运大转盘
   奖项可带权重 → 扇区按均分或权重绘制 → 加密随机按权重定结果
   → 缓动停靠到指针 → WebAudio 咔哒/中奖音 → store.push('winners') 留档 */
(function () {
  'use strict';

  var $ = function (s) { return document.querySelector(s); };
  var store = window.WheelStore;

  var canvas = $('#whCanvas');
  var ctx = canvas ? canvas.getContext('2d') : null;
  var stage = $('#whStage');
  var itemsEl = $('#whItems');
  var modeEl = $('#whMode');
  var removeEl = $('#whRemove');
  var muteEl = $('#whMute');
  var spinBtn = $('#whSpin');
  var hubBtn = $('#whHub');
  var resultEl = $('#whResult');
  var countEl = $('#whCount');
  var stateEl = $('#whState');
  var logEl = $('#whLog');
  var sumEl = $('#whSum');
  var printMeta = $('#printMeta');
  var printBody = $('#printBody');
  var storeFlag = $('#storeStatus');

  var SAMPLE = '一等奖,1\n二等奖,3\n三等奖,6\n幸运奖,10\n再来一次,10\n谢谢参与,20';
  var TWO_PI = Math.PI * 2;
  var MAX_ITEMS = 12;

  /* 暖调扇区配色：陶土橙深浅交替 + 米色，深底配米白字 */
  var PALETTE = [
    { bg: '#CC785C', fg: '#FAF9F5' },
    { bg: '#EADFD2', fg: '#3B2A21' },
    { bg: '#A9583E', fg: '#FAF9F5' },
    { bg: '#DCC0A8', fg: '#33241D' },
    { bg: '#8C5A46', fg: '#F8F1E7' },
    { bg: '#EFE7DA', fg: '#4A342A' },
    { bg: '#BE7357', fg: '#FBF5EE' },
    { bg: '#C9A88C', fg: '#33241D' }
  ];

  var S = {
    items: parseItems(SAMPLE),
    mode: 'equal',
    remove: true,
    muted: false,
    winners: []
  };
  var ready = false;
  var spinning = false;
  var rot = 0;
  var removedStack = [];   // 撤销移除用

  /* ---------- 基础工具 ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function fmt(ts) {
    var t = new Date(typeof ts === 'number' ? ts : (ts || Date.now()));
    if (isNaN(t.getTime())) t = new Date();
    var p = function (n) { return n < 10 ? '0' + n : '' + n; };
    return t.getFullYear() + '-' + p(t.getMonth() + 1) + '-' + p(t.getDate()) + ' ' +
      p(t.getHours()) + ':' + p(t.getMinutes()) + ':' + p(t.getSeconds());
  }
  function seed32() {
    if (window.crypto && window.crypto.getRandomValues) {
      var a = new Uint32Array(1);
      window.crypto.getRandomValues(a);
      return a[0];
    }
    return Math.floor(Math.random() * 4294967296);
  }
  function reduced() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  function nextSeq() {
    return S.winners.reduce(function (m, w) { return Math.max(m, Number(w.seq) || 0); }, 0) + 1;
  }

  /* ---------- 奖项解析 ---------- */
  function parseItems(text) {
    var out = [];
    String(text || '').split(/\r?\n/).forEach(function (line) {
      line = line.trim();
      if (!line) return;
      var parts = line.split(/[,\t，]+/);
      var name = (parts[0] || '').trim();
      var weight = parseFloat(parts[1]);
      if (!name) return;
      out.push({ name: name, weight: isFinite(weight) && weight > 0 ? weight : 1 });
    });
    return out.slice(0, MAX_ITEMS);
  }
  function itemsText(list) {
    return list.map(function (i) {
      return i.weight === 1 ? i.name : i.name + ',' + i.weight;
    }).join('\n');
  }

  /* 扇区角度：均分 = 一样大（概率也相同）；按权重 = 角度即概率 */
  function slices() {
    var n = S.items.length;
    if (!n) return [];
    if (S.mode === 'equal') {
      return S.items.map(function () { return TWO_PI / n; });
    }
    var sum = S.items.reduce(function (a, i) { return a + (Number(i.weight) || 1); }, 0) || 1;
    return S.items.map(function (i) { return TWO_PI * (Number(i.weight) || 1) / sum; });
  }

  /* ---------- 决定中奖扇区 ---------- */
  function pickWinner() {
    var n = S.items.length;
    if (n <= 1) return { index: 0, seed: seed32() };
    if (S.mode === 'equal') {
      var seed = seed32();
      var max = Math.floor(4294967296 / n) * n;
      var s = seed, guard = 0;
      while (s >= max && guard++ < 64) s = seed32();
      return { index: s % n, seed: s };
    }
    var sum = S.items.reduce(function (a, i) { return a + (Number(i.weight) || 1); }, 0);
    var seed2 = seed32();
    var r = (seed2 / 4294967296) * sum;      // [0, sum)
    var acc = 0;
    for (var i = 0; i < n; i++) {
      acc += Number(S.items[i].weight) || 1;
      if (r < acc) return { index: i, seed: seed2 };
    }
    return { index: n - 1, seed: seed2 };
  }

  /* ---------- 绘制 ---------- */
  function fitText(text, maxW, font) {
    ctx.font = font;
    if (ctx.measureText(text).width <= maxW) return text;
    var t = text;
    while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
    return t + '…';
  }

  function draw() {
    if (!ctx) return;
    var w = canvas.clientWidth || 0;
    var h = canvas.clientHeight || 0;
    if (!w || !h) return;
    var cx = w / 2, cy = h / 2;
    var R = Math.min(w, h) / 2 - 6;

    ctx.clearRect(0, 0, w, h);

    if (!S.items.length) {
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, TWO_PI);
      ctx.fillStyle = 'rgba(204,120,92,.07)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(20,20,19,.16)';
      ctx.setLineDash([5, 6]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(108,106,100,1)';
      ctx.font = '14px "Segoe UI","Microsoft YaHei",sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('左边填奖项', cx, cy);
      return;
    }

    var sl = slices();
    var start = 0;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);

    S.items.forEach(function (item, i) {
      var s = sl[i];
      var a0 = start - Math.PI / 2;
      var a1 = a0 + s;
      var color = PALETTE[i % PALETTE.length];

      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, R, a0, a1);
      ctx.closePath();
      ctx.fillStyle = color.bg;
      ctx.fill();
      ctx.strokeStyle = 'rgba(250,249,245,.55)';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      /* 文字沿半径：扇区中线上，从外缘向内读；左半边翻转避免倒字 */
      var mid = start + s / 2 - Math.PI / 2;
      var dir = rot + mid;
      var flip = Math.cos(dir) < 0;
      var font = '600 ' + Math.max(11, Math.min(17, R * 0.062)).toFixed(1) + 'px "Songti SC","Noto Serif SC","STSong",SimSun,Georgia,serif';
      var maxW = R * (s < 0.28 ? 0.5 : 0.62);

      ctx.save();
      ctx.rotate(mid);
      if (flip) ctx.rotate(Math.PI);
      ctx.textBaseline = 'middle';
      ctx.textAlign = flip ? 'left' : 'right';
      ctx.fillStyle = color.fg;
      ctx.font = font;
      var label = fitText(item.name, maxW, font);
      ctx.fillText(label, flip ? -(R - 18) : (R - 18), 0);

      /* 小序号贴在中心一侧，方便口头报号 */
      ctx.font = '500 10px "Cascadia Code",Consolas,monospace';
      ctx.globalAlpha = 0.6;
      ctx.textAlign = flip ? 'right' : 'left';
      ctx.fillText(String(i + 1).padStart(2, '0'), flip ? -(R * 0.2) : R * 0.2, 0);
      ctx.globalAlpha = 1;
      ctx.restore();

      start += s;
    });

    ctx.restore();

    /* 外圈 */
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, TWO_PI);
    ctx.strokeStyle = 'rgba(20,20,19,.55)';
    ctx.lineWidth = 2;
    ctx.stroke();

    /* 刻度：细密小齿，增加现场感 */
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = 'rgba(20,20,19,.22)';
    ctx.lineWidth = 1;
    for (var t = 0; t < 72; t++) {
      var ang = t * TWO_PI / 72;
      var long = t % 6 === 0;
      ctx.beginPath();
      ctx.moveTo(Math.cos(ang) * (R - (long ? 9 : 5)), Math.sin(ang) * (R - (long ? 9 : 5)));
      ctx.lineTo(Math.cos(ang) * (R - 1), Math.sin(ang) * (R - 1));
      ctx.stroke();
    }
    ctx.restore();

    /* 中心底盘（HTML 按钮盖在上面） */
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.23, 0, TWO_PI);
    ctx.fillStyle = 'rgba(250,249,245,.92)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(20,20,19,.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  function resize() {
    if (!canvas) return;
    var rect = canvas.getBoundingClientRect();
    if (!rect.width) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  }

  /* ---------- 音效（WebAudio 合成，无外链音频） ---------- */
  var actx = null;
  function audio() {
    if (S.muted) return null;
    var C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    if (!actx) {
      try { actx = new C(); } catch (e) { return null; }
    }
    if (actx.state === 'suspended') actx.resume().catch(function () {});
    return actx;
  }
  function tick() {
    var a = audio();
    if (!a) return;
    var t0 = a.currentTime;
    var osc = a.createOscillator();
    var gain = a.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1250 + Math.random() * 500, t0);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(0.045, t0 + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.05);
    osc.connect(gain);
    gain.connect(a.destination);
    osc.start(t0);
    osc.stop(t0 + 0.06);
  }
  function chime() {
    var a = audio();
    if (!a) return;
    [523.25, 659.25, 783.99].forEach(function (f, i) {
      var t0 = a.currentTime + i * 0.11;
      var osc = a.createOscillator();
      var gain = a.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t0);
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(0.12, t0 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.42);
      osc.connect(gain);
      gain.connect(a.destination);
      osc.start(t0);
      osc.stop(t0 + 0.45);
    });
  }

  /* ---------- 转动 ---------- */
  function boundaryAngles() {
    var sl = slices();
    var out = [0];
    var acc = 0;
    for (var i = 0; i < sl.length - 1; i++) {
      acc += sl[i];
      out.push(acc);
    }
    /* 边界在 rot 空间的位置：rot ≡ -acc (mod 2π) */
    return out.map(function (a) { return ((TWO_PI - (a % TWO_PI)) % TWO_PI); });
  }

  function spin() {
    if (spinning || !ready) return;
    if (!S.items.length) { window.alert('先填几个奖项。'); return; }

    spinning = true;
    setBusy(true);
    resultEl.classList.remove('hit');
    resultEl.textContent = '转动中……';
    stateEl.textContent = '转动中';

    var pick = pickWinner();
    var sl = slices();
    var startAcc = 0;
    for (var i = 0; i < pick.index; i++) startAcc += sl[i];
    var mid = startAcc + sl[pick.index] / 2;

    var targetMod = ((TWO_PI - mid) % TWO_PI + TWO_PI) % TWO_PI;
    var curMod = ((rot % TWO_PI) + TWO_PI) % TWO_PI;
    var delta = ((targetMod - curMod) % TWO_PI + TWO_PI) % TWO_PI;
    var turns = reduced() ? 1 : 4 + Math.floor((seed32() / 4294967296) * 2);
    var from = rot;
    var to = rot + turns * TWO_PI + delta;
    var dur = reduced() ? 420 : 4200 + Math.floor((seed32() / 4294967296) * 700);
    var bounds = boundaryAngles();
    var lastTick = 0;
    var t0 = performance.now();

    function crossings(prev, cur) {
      var n = 0;
      for (var b = 0; b < bounds.length; b++) {
        var base = bounds[b];
        var k0 = Math.ceil((prev - base) / TWO_PI);
        var k1 = Math.floor((cur - base) / TWO_PI);
        if (k1 >= k0) n++;
      }
      return n;
    }

    function frame(now) {
      var p = Math.min(1, (now - t0) / dur);
      var e = 1 - Math.pow(1 - p, 3);
      var prev = rot;
      rot = from + (to - from) * e;
      draw();

      if (crossings(prev, rot) > 0 && now - lastTick > 45) {
        lastTick = now;
        tick();
      }
      if (p < 1) {
        requestAnimationFrame(frame);
      } else {
        rot = to;
        draw();
        finish(pick);
      }
    }
    requestAnimationFrame(frame);
  }

  function finish(pick) {
    var prize = S.items[pick.index];
    if (!prize) { spinning = false; setBusy(false); return; }
    spinning = false;
    setBusy(false);
    chime();
    resultEl.textContent = '🎉 ' + prize.name;
    resultEl.classList.add('hit');
    stateEl.textContent = '结果：' + prize.name;

    var rec = {
      prize: prize.name,
      weight: prize.weight,
      seed: pick.seed,
      ts: Date.now(),
      seq: nextSeq(),
      mode: S.mode
    };
    store.push('winners', rec).then(function (saved) {
      S.winners.unshift(saved);
      renderLog();
      renderPrint();
    });

    if (S.remove) {
      setTimeout(function () {
        removedStack.push({ index: pick.index, item: prize });
        S.items.splice(pick.index, 1);
        itemsEl.value = itemsText(S.items);
        store.set('items', S.items);
        rot = 0;
        countEl.textContent = S.items.length + ' 个奖项';
        draw();
      }, 950);
    }
  }

  function setBusy(on) {
    spinBtn.disabled = on;
    hubBtn.disabled = on;
    spinBtn.textContent = on ? '转动中…' : '再转一次';
  }

  /* ---------- 记录渲染 ---------- */
  function sortedWinners() {
    return S.winners.slice().sort(function (a, b) { return (Number(b.seq) || 0) - (Number(a.seq) || 0); });
  }
  function renderLog() {
    var rows = sortedWinners();
    if (!rows.length) {
      logEl.innerHTML = '<div class="empty">还没有中奖记录，转一次就会出现在这里。</div>';
      sumEl.innerHTML = '';
      return;
    }
    logEl.innerHTML = '<table><thead><tr><th>序号</th><th>奖项</th><th>时间</th><th>随机种子</th></tr></thead><tbody>' +
      rows.map(function (w) {
        return '<tr><td class="n">' + esc(w.seq) + '</td><td>' + esc(w.prize) + '</td>' +
          '<td class="tm">' + esc(fmt(w.ts)) + '</td><td class="sd">' + esc(w.seed) + '</td></tr>';
      }).join('') + '</tbody></table>';

    var counts = {};
    rows.forEach(function (w) { counts[w.prize] = (counts[w.prize] || 0) + 1; });
    sumEl.innerHTML = Object.keys(counts).map(function (k) {
      return '<span>' + esc(k) + ' × ' + counts[k] + '</span>';
    }).join('');
  }

  function renderPrint() {
    var rows = sortedWinners();
    printBody.innerHTML = rows.map(function (w, i) {
      return '<tr><td class="num">' + (i + 1) + '</td><td>' + esc(w.prize) + '</td><td>' + esc(fmt(w.ts)) +
        '</td><td>' + esc(w.seed) + '</td></tr>';
    }).join('') || '<tr class="empty-row"><td colspan="4"></td></tr>';
    printMeta.textContent = '共 ' + rows.length + ' 次 · 生成于 ' + fmt();
  }

  /* ---------- 全屏 ---------- */
  function fullscreenOn() {
    var el = stage;
    if (el.requestFullscreen) return el.requestFullscreen();
    if (el.webkitRequestFullscreen) { el.webkitRequestFullscreen(); return Promise.resolve(); }
    return Promise.resolve();
  }
  function fullscreenOff() {
    if (document.exitFullscreen) return document.exitFullscreen();
    if (document.webkitExitFullscreen) { document.webkitExitFullscreen(); return Promise.resolve(); }
    return Promise.resolve();
  }
  $('#whFull').addEventListener('click', function () {
    if (document.fullscreenElement || document.webkitFullscreenElement) {
      fullscreenOff().then(resize, resize);
    } else {
      fullscreenOn().then(function () { setTimeout(resize, 120); }, function () {
        stateEl.textContent = '浏览器没允许全屏，可按 F11 或换 Chrome 再试';
      });
    }
  });
  document.addEventListener('fullscreenchange', function () {
    $('#whFull').textContent = document.fullscreenElement ? '退出全屏' : '全屏投屏';
    setTimeout(resize, 60);
  });

  /* ---------- 交互 ---------- */
  spinBtn.addEventListener('click', spin);
  hubBtn.addEventListener('click', spin);

  var inputTimer = null;
  itemsEl.addEventListener('input', function () {
    if (!ready || spinning) return;
    window.clearTimeout(inputTimer);
    inputTimer = window.setTimeout(function () {
      S.items = parseItems(itemsEl.value);
      countEl.textContent = S.items.length + ' 个奖项';
      store.set('items', S.items);
      rot = 0;
      draw();
    }, 200);
  });

  modeEl.addEventListener('click', function (e) {
    var btn = e.target.closest('button[data-mode]');
    if (!btn || spinning) return;
    S.mode = btn.getAttribute('data-mode');
    Array.prototype.forEach.call(modeEl.querySelectorAll('button'), function (b) {
      b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
    });
    store.set('mode', S.mode);
    rot = 0;
    draw();
  });

  removeEl.addEventListener('change', function () {
    S.remove = removeEl.checked;
    store.set('remove', S.remove);
  });
  muteEl.addEventListener('change', function () {
    S.muted = muteEl.checked;
    store.set('muted', S.muted);
  });

  $('#whUndo').addEventListener('click', function () {
    if (spinning) return;
    var last = removedStack.pop();
    if (!last) { window.alert('没有可撤销的移除。'); return; }
    S.items.splice(Math.min(last.index, S.items.length), 0, last.item);
    itemsEl.value = itemsText(S.items);
    store.set('items', S.items);
    countEl.textContent = S.items.length + ' 个奖项';
    rot = 0;
    draw();
  });

  $('#whReset').addEventListener('click', function () {
    if (spinning) return;
    if (!window.confirm('用示例奖项覆盖当前盘面？记录不受影响。')) return;
    S.items = parseItems(SAMPLE);
    itemsEl.value = SAMPLE;
    removedStack = [];
    store.set('items', S.items);
    countEl.textContent = S.items.length + ' 个奖项';
    rot = 0;
    resultEl.textContent = '设好奖项，按「开始转动」。';
    resultEl.classList.remove('hit');
    draw();
  });

  $('#whClear').addEventListener('click', function () {
    if (spinning) return;
    if (!S.winners.length) { window.alert('还没有中奖记录。'); return; }
    if (!window.confirm('清空全部中奖记录？盘面奖项不受影响。')) return;
    store.clear('winners').then(function () {
      S.winners = [];
      renderLog();
      renderPrint();
    });
  });

  $('#whCsv').addEventListener('click', function () {
    var rows = [['序号', '奖项', '转动时间', '随机种子', '扇区模式']];
    sortedWinners().forEach(function (w, i) {
      rows.push([i + 1, w.prize, fmt(w.ts), w.seed == null ? '' : w.seed, w.mode === 'weight' ? '按权重' : '均分']);
    });
    if (rows.length === 1) { window.alert('还没有中奖记录。'); return; }
    var csv = rows.map(function (r) {
      return r.map(function (v) { return '"' + String(v).replace(/"/g, '""') + '"'; }).join(',');
    }).join('\r\n');
    var blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '转盘中奖记录_' + fmt().replace(/[: ]/g, '-') + '.csv';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 0);
  });

  $('#whPrint').addEventListener('click', function () { renderPrint(); });

  /* ---------- 数据层状态 ---------- */
  if (store && typeof store.onStatus === 'function') {
    store.onStatus(function (st) {
      storeFlag.textContent = st.label;
      storeFlag.setAttribute('data-mode', st.mode);
    });
  }

  /* ---------- 启动 ---------- */
  if (!store) {
    stateEl.textContent = '数据层未加载（store-wheel.js 缺失）';
    return;
  }

  var ro = null;
  if (window.ResizeObserver) {
    ro = new ResizeObserver(function () { resize(); });
    ro.observe(canvas);
  }
  window.addEventListener('resize', resize);

  Promise.all([
    store.get('items'),
    store.get('mode'),
    store.get('remove'),
    store.get('muted'),
    store.list('winners')
  ]).then(function (r) {
    if (Array.isArray(r[0]) && r[0].length) {
      S.items = r[0].filter(function (i) { return i && i.name; }).slice(0, MAX_ITEMS).map(function (i) {
        return { name: String(i.name), weight: Number(i.weight) > 0 ? Number(i.weight) : 1 };
      });
    }
    if (r[1] === 'weight' || r[1] === 'equal') S.mode = r[1];
    if (typeof r[2] === 'boolean') S.remove = r[2];
    if (typeof r[3] === 'boolean') S.muted = r[3];
    if (Array.isArray(r[4])) S.winners = r[4];

    itemsEl.value = itemsText(S.items);
    removeEl.checked = S.remove;
    muteEl.checked = S.muted;
    Array.prototype.forEach.call(modeEl.querySelectorAll('button'), function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-mode') === S.mode ? 'true' : 'false');
    });
    countEl.textContent = S.items.length + ' 个奖项';

    ready = true;
    renderLog();
    renderPrint();
    resize();
  }).catch(function () {
    ready = true;
    stateEl.textContent = '数据读取失败，已用示例奖项';
    renderLog();
    resize();
  });

  /* 多设备：切回页面时拉一次最新记录 */
  var lastRefresh = 0;
  function refreshWinners() {
    if (!ready || spinning) return;
    if (Date.now() - lastRefresh < 2000) return;
    lastRefresh = Date.now();
    store.list('winners').then(function (rows) {
      if (!Array.isArray(rows)) return;
      S.winners = rows;
      renderLog();
      renderPrint();
    });
  }
  window.addEventListener('focus', refreshWinners);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) refreshWinners(); });
})();
