/*
  Прототип «сеть плитками», v4. Страница /tilesv4/.
  Общая часть (сеть, плитки, текст истории) — /assets/tiles/core.js; здесь раскладка и чтение.
  Сделана из v3 без линий. Персоналий нет; есть одно окошко без истории — старый логотип «Яndex».

  Главная — облако: плитки разного размера с большими промежутками лежат на пяти слоях глубины.
  Дальний слой мельче и темнее, ближний — сверху. Слои по-разному сдвигаются за курсором
  (параллакс), по этому и читается глубина. Наведение ничего не гасит: «экран» плитки чуть съезжает
  к курсору от своего центра.

  Чтение — по нажатию на историю: все плитки гаснут и миниатюрами встают в колонки слева и справа
  от полосы текста по центру. В полосе истории идут одна за другой: после выбранной — остальные
  в случайном порядке, следующая подгружается, когда текст подходит к концу. Горит миниатюра той
  истории, что сейчас читается. Нажатие на миниатюру начинает ленту с её истории.
*/
(function () {
  "use strict";

  var core = TilesCore({
    /* панель core заполняется сразу после этого вызова — ленту собираем следом */
    onSelect: function (id) {
      Promise.resolve().then(function () { startReading(id); });
    },
  });

  var grid = core.grid, h = core.h, narrow = core.narrow, panelBody = core.panelBody;
  var data = JSON.parse(document.getElementById("net-data").textContent);

  /* ---------- Плитки: истории из core и окошко с логотипом ---------- */

  var items = core.nodes.map(function (n) { return { node: n, el: n.el, ratio: n.ratio }; });

  if (data.logo) {
    var logo = data.logo;
    var el = h("div", "tile tile_logo");
    el.setAttribute("role", "img");
    el.setAttribute("aria-label", logo.label);
    var screen = el.appendChild(h("span", "tile__screen"));
    /* как в core.js: «экран» — картинка без чёрного поля со свечением, поле выходит за его края */
    var pad = Math.min(logo.w, logo.h) * 0.15 / 1.3;
    var sw = logo.w - 2 * pad, sh = logo.h - 2 * pad;
    var img = h("img", "tile__image");
    img.src = logo.src;
    img.alt = "";
    img.style.width = (logo.w / sw * 100).toFixed(3) + "%";
    img.style.height = (logo.h / sh * 100).toFixed(3) + "%";
    img.style.left = (-pad / sw * 100).toFixed(3) + "%";
    img.style.top = (-pad / sh * 100).toFixed(3) + "%";
    screen.appendChild(img);
    screen.style.aspectRatio = (sw / sh).toFixed(4);
    screen.appendChild(h("span", "tile__label", logo.label));
    /* окошко без истории: нажатие на него ничего не открывает и не закрывает */
    el.addEventListener("click", function (event) { event.stopPropagation(); });
    items.push({ node: null, el: el, ratio: sw / sh });
  }

  /* ---------- Облако ---------- */

  /* слои: 0 — ближний, 4 — дальний; во сколько раз плитка слоя меньше плитки ближнего */
  var LAYER_SCALE = [1, 0.86, 0.74, 0.64, 0.55];
  /* какую долю окна плитки занимают вместе */
  var FILL = 0.28;
  /* наименьший промежуток между плитками и отступ от края окна, px */
  var MIN_GAP = 32;
  var EDGE = 24;
  /* сколько случайных мест пробует каждая плитка */
  var TRIES = 60;

  /* случайные числа с постоянным зерном: облако одинаковое при каждой загрузке */
  function random(seed) {
    return function () {
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  /* слой и размер каждой плитки: слои поровну, вперемешку */
  (function () {
    var rnd = random(11);
    var layers = items.map(function (_, i) { return i % LAYER_SCALE.length; });
    for (var i = layers.length - 1; i > 0; i--) {
      var j = Math.floor(rnd() * (i + 1)), t = layers[i];
      layers[i] = layers[j]; layers[j] = t;
    }
    items.forEach(function (it, i) {
      it.layer = layers[i];
      it.k = (0.8 + rnd() * 0.5) * LAYER_SCALE[it.layer];
      it.el.dataset.layer = it.layer;
    });
  })();

  /* промежуток между прямоугольниками: наибольшее из расстояний по осям; меньше нуля — пересекаются */
  function distance(a, b) {
    var dx = Math.max(a.x - (b.x + b.w), b.x - (a.x + a.w));
    var dy = Math.max(a.y - (b.y + b.h), b.y - (a.y + a.h));
    return Math.max(dx, dy);
  }

  /* во сколько раз плитки крупнее, чем в первой версии облака, и какой промежуток тогда допустим, px */
  var GROW = 1.2;
  var GROWN_GAP = 16;
  /* сколько раскладок с разным зерном пробуется для увеличенных плиток и сколько мест у каждой плитки */
  var SEEDS = 12;
  var GROWN_TRIES = 200;

  /* Одна раскладка: крупные плитки ставятся первыми; каждая из tries случайных мест выбирает то,
     где до соседей дальше всего. worst — самый маленький промежуток, который получился. */
  function attempt(order, base, seed, tries, W, H) {
    var rnd = random(seed);
    var placed = [], worst = Infinity;
    order.forEach(function (it) {
      var w = base * it.k * Math.sqrt(it.ratio), hh = base * it.k / Math.sqrt(it.ratio);
      var best = null, bestScore = -Infinity;
      for (var t = 0; t < tries; t++) {
        var r = {
          x: EDGE + rnd() * Math.max(0, W - 2 * EDGE - w),
          y: EDGE + rnd() * Math.max(0, H - 2 * EDGE - hh),
          w: w, h: hh,
        };
        var score = Infinity;
        for (var i = 0; i < placed.length; i++) score = Math.min(score, distance(r, placed[i].r));
        if (score > bestScore) { bestScore = score; best = r; }
      }
      worst = Math.min(worst, bestScore);
      placed.push({ it: it, r: best });
    });
    return { placed: placed, worst: worst };
  }

  /* Размер плиток считается, как в первой версии облака (FILL, промежуток не меньше MIN_GAP),
     и увеличивается в GROW раз. Крупные плитки раскладываются с разными зёрнами, берётся раскладка
     с самым большим наименьшим промежутком; если и он меньше GROWN_GAP, плитки чуть уменьшаются. */
  function cloud(W, H) {
    var area = items.reduce(function (sum, it) { return sum + it.k * it.k; }, 0);
    var base = Math.sqrt(FILL * W * H / area);
    var order = items.slice().sort(function (a, b) { return b.k - a.k; });
    for (var n = 0; n < 20 && attempt(order, base, 7, TRIES, W, H).worst < MIN_GAP; n++) base *= 0.93;
    base *= GROW;
    var result = null;
    for (var shrink = 0; shrink < 20; shrink++) {
      result = null;
      for (var seed = 1; seed <= SEEDS; seed++) {
        var p = attempt(order, base, seed, GROWN_TRIES, W, H);
        if (!result || p.worst > result.worst) result = p;
      }
      if (result.worst >= GROWN_GAP) break;
      base *= 0.97;
    }
    return result.placed;
  }

  /* ---------- Миниатюры вокруг полосы текста ---------- */

  /* ширина полосы текста и отступы миниатюр, px */
  var STRIP = 680;
  var SIDE_MIN = 120;
  var THUMB_GAP = 10;
  var THUMB_RATIO = 4 / 3;

  function stripWidth(W) {
    return narrow.matches ? W : Math.min(STRIP, W - 2 * SIDE_MIN);
  }

  /* Колонки слева и справа от полосы: число колонок — то, при котором миниатюры крупнее всего
     и все помещаются в высоту окна. Миниатюра вписана в ячейку с сохранением пропорций. */
  function thumbs(W, H) {
    var strip = stripWidth(W);
    var region = (W - strip) / 2 - 2 * EDGE;
    var halves = [items.slice(0, Math.ceil(items.length / 2)), items.slice(Math.ceil(items.length / 2))];
    var rows = halves[0].length;
    var best = null;
    for (var c = 1; c <= 6; c++) {
      var r = Math.ceil(rows / c);
      var cw = (region - (c - 1) * THUMB_GAP) / c;
      var ch = cw / THUMB_RATIO;
      var maxCh = (H - 2 * EDGE - (r - 1) * THUMB_GAP) / r;
      if (ch > maxCh) { ch = maxCh; cw = ch * THUMB_RATIO; }
      if (!best || cw > best.cw) best = { c: c, r: r, cw: cw, ch: ch };
    }
    var placed = [];
    halves.forEach(function (list, side) {
      var blockW = best.c * best.cw + (best.c - 1) * THUMB_GAP;
      var blockH = best.r * best.ch + (best.r - 1) * THUMB_GAP;
      /* блок прижат к полосе текста и стоит по центру по высоте */
      var left = side === 0 ? (W - strip) / 2 - EDGE - blockW : (W + strip) / 2 + EDGE;
      var top = (H - blockH) / 2;
      list.forEach(function (it, i) {
        var col = i % best.c, row = Math.floor(i / best.c);
        /* слева колонки идут от полосы наружу, справа — тоже от полосы */
        if (side === 0) col = best.c - 1 - col;
        var w = Math.min(best.cw, best.ch * it.ratio), hh = w / it.ratio;
        placed.push({
          it: it,
          r: {
            x: left + col * (best.cw + THUMB_GAP) + (best.cw - w) / 2,
            y: top + row * (best.ch + THUMB_GAP) + (best.ch - hh) / 2,
            w: w, h: hh,
          },
        });
      });
    });
    return placed;
  }

  /* ---------- Раскладка ---------- */

  function place(list) {
    list.forEach(function (p) {
      var s = p.it.el.style;
      s.width = p.r.w.toFixed(1) + "px";
      s.setProperty("--persp", (p.r.w * 5).toFixed(0) + "px");
      s.setProperty("--x", p.r.x.toFixed(1) + "px");
      s.setProperty("--y", p.r.y.toFixed(1) + "px");
      /* центр плитки — для поворота к плитке под курсором */
      p.it.cx = p.r.x + p.r.w / 2;
      p.it.cy = p.r.y + p.r.h / 2;
      p.it.w = p.r.w;
    });
    turn(null);
  }

  var built = false;
  function layout() {
    if (!built) {
      grid.textContent = "";
      items.forEach(function (it) { grid.appendChild(it.el); });
      built = true;
    }
    var W = document.documentElement.clientWidth, H = window.innerHeight;
    document.body.style.setProperty("--strip", stripWidth(W) + "px");
    /* на узком экране полоса во всю ширину, миниатюры прячутся под ней и стоят где были */
    if (core.panelOpen() && narrow.matches) return;
    place(core.panelOpen() ? thumbs(W, H) : cloud(W, H));
    /* переезды плиток включаются после первой раскладки: при загрузке они не вылетают из угла */
    if (!grid.classList.contains("is-ready")) {
      requestAnimationFrame(function () { requestAnimationFrame(function () { grid.classList.add("is-ready"); }); });
    }
  }

  /* ---------- Параллакс и сдвиг под курсором ---------- */

  var still = window.matchMedia("(prefers-reduced-motion: reduce)");
  /* насколько экран плитки съезжает к курсору: доля расстояния от центра и предел, px */
  var DRIFT = 0.08;
  var DRIFT_MAX = 10;

  window.addEventListener("pointermove", function (event) {
    if (still.matches) return;
    var W = window.innerWidth, H = window.innerHeight;
    grid.style.setProperty("--mx", ((event.clientX / W) * 2 - 1).toFixed(3));
    grid.style.setProperty("--my", ((event.clientY / H) * 2 - 1).toFixed(3));
  }, { passive: true });

  items.forEach(function (it) {
    var el = it.el;
    el.addEventListener("pointermove", function (event) {
      if (still.matches) return;
      var box = el.getBoundingClientRect();
      var dx = event.clientX - (box.left + box.width / 2), dy = event.clientY - (box.top + box.height / 2);
      var clamp = function (v) { return Math.max(-DRIFT_MAX, Math.min(DRIFT_MAX, v * DRIFT)); };
      el.style.setProperty("--hx", clamp(dx).toFixed(1) + "px");
      el.style.setProperty("--hy", clamp(dy).toFixed(1) + "px");
    });
    el.addEventListener("pointerenter", function () { turn(it); });
    el.addEventListener("pointerleave", function () {
      el.style.setProperty("--hx", "0px");
      el.style.setProperty("--hy", "0px");
      turn(null);
    });
  });

  /* ---------- Поворот к плитке под курсором, как в v3 ----------
     Все остальные плитки облака чуть поворачиваются лицом к той, что под курсором: смотрят в точку
     над её центром на высоте DEPTH средних ширин плитки — соседние поворачиваются чуть-чуть, дальние
     заметнее. TURN ослабляет поворот: дальше TURN × 90° плитка не повернётся. Сама плитка под курсором
     лежит плоско. В режиме чтения миниатюры не поворачиваются. Углы уходят в CSS (--rx, --ry). */
  var DEPTH = 3;
  var TURN = 0.8;

  function turn(target) {
    var on = target && !core.panelOpen() && !still.matches;
    var depth = 0;
    if (on) {
      items.forEach(function (it) { depth += it.w || 0; });
      depth = DEPTH * depth / items.length;
    }
    var deg = TURN * 180 / Math.PI;
    items.forEach(function (it) {
      var rx = 0, ry = 0;
      if (on && depth && it !== target) {
        /* цель правее — плитка поворачивается вправо; цель ниже — наклоняется вниз */
        ry = Math.atan((target.cx - it.cx) / depth) * deg;
        rx = -Math.atan((target.cy - it.cy) / depth) * deg;
      }
      it.el.style.setProperty("--rx", rx.toFixed(2) + "deg");
      it.el.style.setProperty("--ry", ry.toFixed(2) + "deg");
    });
  }

  /* ---------- Чтение: истории одна за другой ---------- */

  var queue = [], current = null;

  function shuffled(list) {
    var a = list.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1)), t = a[i];
      a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function startReading(id) {
    var first = id && core.stories.filter(function (s) { return s.id === id; })[0];
    queue = [];
    setCurrent(null);
    if (!first) return;
    /* core уже поставил в панель текст выбранной истории — оборачиваем его, как остальные */
    var section = h("section", "reading__story");
    section.dataset.id = first.id;
    while (panelBody.firstChild) section.appendChild(panelBody.firstChild);
    panelBody.appendChild(section);
    queue = shuffled(core.stories.filter(function (s) { return s !== first; }));
    setCurrent(first);
    more();
  }

  /* граница между историями: контурный кружок со стрелкой вниз */
  var NEXT_MARK = '<svg class="reading__next" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round">' +
    '<circle cx="12" cy="12" r="11.5"/><path d="M12 7v10M8 13l4 4 4-4"/></svg>';

  function appendNext() {
    var node = queue.shift();
    if (!node) return false;
    var section = h("section", "reading__story");
    section.dataset.id = node.id;
    section.insertAdjacentHTML("beforeend", NEXT_MARK);
    section.appendChild(core.render(node));
    panelBody.appendChild(section);
    return true;
  }

  /* подгрузить следующую, когда до конца текста меньше экрана */
  function more() {
    var guard = 0;
    while (core.panelOpen() && panelBody.scrollHeight - panelBody.scrollTop - panelBody.clientHeight < panelBody.clientHeight && guard++ < 5) {
      if (!appendNext()) break;
    }
  }

  function setCurrent(node) {
    if (current === node) return;
    if (current) current.el.classList.remove("is-current");
    current = node;
    if (current) current.el.classList.add("is-current");
  }

  /* читается та история, чей верх выше 40% высоты панели */
  panelBody.addEventListener("scroll", function () {
    /* панель закрывается — её прокрутка сбрасывается, это не чтение */
    if (!core.panelOpen()) return;
    more();
    var line = panelBody.scrollTop + panelBody.clientHeight * 0.4;
    var reading = null;
    panelBody.querySelectorAll(".reading__story").forEach(function (section) {
      if (section.offsetTop <= line) reading = section;
    });
    if (reading) setCurrent(core.stories.filter(function (s) { return s.id === reading.dataset.id; })[0] || null);
  }, { passive: true });

  /* в режиме чтения нажатие на миниатюру начинает ленту с её истории, а не закрывает панель */
  grid.addEventListener("click", function (event) {
    if (!core.panelOpen()) return;
    var tile = event.target.closest(".tile");
    var it = tile && items.filter(function (i) { return i.el === tile; })[0];
    if (!it) return;
    event.stopPropagation();
    if (it.node) core.select(it.node.id);
  }, true);

  core.start(layout);
  var resizeTimer;
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(layout, 150);
  });
})();
