/* 幸运大转盘：奖项均分 -> 加密随机 -> 转动动画 -> 记录 */
(function () {
  'use strict';

  var $ = function (s) { return document.querySelector(s); };
  var canvas = $('#whCanvas');
  var ctx = canvas.getContext('2d');
  var itemsEl = $('#whItems');
  var btn = $('#whSpin');
  var resultEl = $('#whResult');
  var countEl = $('#whCount');
  var historyEl = $('#whHistory');
  var SAMPLE = ['一等奖', '二等奖', '三等奖', '幸运奖', '再来一次', '谢谢参与'].join('\n');
  var PALETTE = ['#0E2A3A', '#12465C', '#0B2230', '#155A73', '#0F3345', '#1A4C63'];
  var rot = 0;
  var spinning = false;
  var history = [];

  function items() {
    return itemsEl.value.split(/\r?\n/).map(function (s) { return s.trim(); }).filter(Boolean).slice(0, 12);
  }
  function rnd(n) {
    if (window.crypto && window.crypto.getRandomValues && n > 0) {
      var a = new Uint32Array(1);
      var max = Math.floor(4294967296 / n) * n;
      do { window.crypto.getRandomValues(a); } while (a[0] >= max);
      return a[0] % n;
    }
    return Math.floor(Math.random() * n);
  }
  function reduced() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function draw() {
    var list = items();
    var w = canvas.clientWidth || 480;
    var h = canvas.clientHeight || 480;
    var cx = w / 2, cy = h / 2;
    var R = Math.min(w, h) / 2 - 8;
    ctx.clearRect(0, 0, w, h);

    if (!list.length) {
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.fillStyle = '#0B1A24'; ctx.fill();
      ctx.strokeStyle = 'rgba(150,185,220,.25)'; ctx.stroke();
      ctx.fillStyle = '#8FA3B8'; ctx.font = '14px "Microsoft YaHei",sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('左边填奖项', cx, cy);
      return;
    }

    var step = Math.PI * 2 / list.length;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    list.forEach(function (label, i) {
      var a0 = i * step - Math.PI / 2;
      var a1 = a0 + step;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, R, a0, a1);
      ctx.closePath();
      ctx.fillStyle = PALETTE[i % PALETTE.length];
      ctx.fill();
      ctx.strokeStyle = 'rgba(5,7,10,.55)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.save();
      ctx.rotate(a0 + step / 2);
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#EAF2FA';
      ctx.font = '600 ' + Math.max(12, Math.min(18, R * 0.07)) + 'px "Microsoft YaHei",sans-serif';
      var t = label.length > 7 ? label.slice(0, 7) + '…' : label;
      ctx.fillText(t, R - 22, 0, R * 0.64);
      ctx.restore();
    });
    ctx.restore();

    ctx.beginPath(); ctx.arc(cx, cy, 28, 0, Math.PI * 2);
    ctx.fillStyle = '#05070A'; ctx.fill();
    ctx.strokeStyle = '#48C7FF'; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = '#48C7FF';
    ctx.font = '700 13px Consolas,monospace';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('GO', cx, cy + 1);
  }

  function resize() {
    var rect = canvas.getBoundingClientRect();
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(rect.width * dpr));
    canvas.height = Math.max(1, Math.round(rect.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  }

  function updateCount() {
    var n = items().length;
    countEl.innerHTML = n + ' 个奖项';
    if (n > 12) countEl.innerHTML = '12 个奖项（最多 12 个）';
  }

  function renderHistory() {
    if (!history.length) { historyEl.innerHTML = ''; return; }
    var groups = {};
    history.forEach(function (h) { groups[h.prize] = (groups[h.prize] || 0) + 1; });
    historyEl.innerHTML = '<div class="lot-group"><h4>本次记录 · ' + history.length + ' 次</h4><p>' +
      Object.keys(groups).map(function (k) { return '<span>' + k + ' × ' + groups[k] + '</span>'; }).join('') +
      '</p></div>';
  }

  function finish(prize) {
    spinning = false;
    btn.disabled = false;
    btn.textContent = '再转一次';
    resultEl.textContent = '🎉 ' + prize;
    resultEl.classList.add('hit');
    history.unshift({ prize: prize, time: new Date() });
    renderHistory();
    if ($('#whRemove').checked) {
      window.setTimeout(function () {
        var list = itemsEl.value.split(/\r?\n/);
        for (var i = 0; i < list.length; i++) {
          if (list[i].trim() === prize) { list.splice(i, 1); break; }
        }
        itemsEl.value = list.join('\n');
        rot = 0;
        updateCount();
        draw();
      }, 1100);
    }
  }

  function spin() {
    if (spinning) return;
    var list = items();
    if (!list.length) { window.alert('先填几个奖项。'); return; }
    spinning = true;
    btn.disabled = true;
    btn.textContent = '转动中…';
    resultEl.classList.remove('hit');
    resultEl.textContent = '……';

    var winner = rnd(list.length);
    var step = Math.PI * 2 / list.length;
    var target = (Math.PI * 2 - ((winner + 0.5) * step) % (Math.PI * 2)) % (Math.PI * 2);
    var current = ((rot % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    var delta = (target - current + Math.PI * 2) % (Math.PI * 2);
    var turns = reduced() ? 1 : 5;
    var from = rot;
    var to = rot + turns * Math.PI * 2 + delta;
    var dur = reduced() ? 320 : 4200;
    var t0 = performance.now();

    (function frame(now) {
      var p = Math.min(1, (now - t0) / dur);
      var e = 1 - Math.pow(1 - p, 3);
      rot = from + (to - from) * e;
      draw();
      if (p < 1) window.requestAnimationFrame(frame);
      else finish(list[winner]);
    })(t0);
  }

  btn.addEventListener('click', spin);
  itemsEl.addEventListener('input', function () { if (!spinning) { updateCount(); draw(); } });
  $('#whReset').addEventListener('click', function () {
    if (spinning) return;
    itemsEl.value = SAMPLE;
    rot = 0;
    resultEl.textContent = '转到哪个，现场说了算。';
    resultEl.classList.remove('hit');
    updateCount(); draw();
  });
  $('#whCsv').addEventListener('click', function () {
    if (!history.length) { window.alert('还没有中奖记录。'); return; }
    var lines = ['序号,奖项,时间'];
    history.forEach(function (h, i) {
      lines.push([i + 1, h.prize, h.time.toLocaleString('zh-CN', { hour12: false })].map(function (v) {
        return '"' + String(v).replace(/"/g, '""') + '"';
      }).join(','));
    });
    var blob = new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = '转盘中奖记录.csv';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 0);
  });

  window.addEventListener('resize', resize);
  updateCount();
  resize();
})();
