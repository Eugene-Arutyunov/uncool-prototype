/*
  Прототип «сеть плитками», v3. Страница /tilesv3/.
  Общая часть (сеть, плитки, панель истории, подсветка связей) — /assets/tiles/core.js;
  здесь раскладка, поворот плиток и линии между связанными плитками. Сделана из v1: вступления и прогресса нет.

  Раскладка: все плитки всегда целиком в окне, прокрутки нет ни на каком экране. Колонок столько,
  сколько нужно: чем их больше, тем плитки уже и ниже, и тем больше их влезает. Из всех вариантов
  берётся тот, где плитки крупнее всего.

  Поворот: плитки чуть поворачиваются лицом к той, что под курсором, — не следят за самим курсором,
  а смотрят на центр плитки, на которую он наведён. Поворачиваются только связанные с ней плитки;
  сама плитка под курсором и погасшие остаются плоскими.
*/
(function () {
  "use strict";

  var core = TilesCore({
    onFocus: function (node) { turn(node); },
  });

  var grid = core.grid, nodes = core.nodes, h = core.h, narrow = core.narrow, unit = core.unit;

  /* ---------- Раскладка ---------- */

  var MAX_COLUMNS = 24;
  /* открытая панель истории занимает 60% окна (то же число в tiles.css), сетке остаётся 40% */
  var GRID_SHARE = 0.4;

  /* раскладка при ширине колонки w (px): в какую колонку какая плитка и высота самой высокой колонки.
     Плитки идут по году, каждая встаёт в самую короткую колонку. */
  function plan(count, w, gap) {
    var heights = [], placed = [];
    for (var i = 0; i < count; i++) heights.push(0);
    nodes.forEach(function (n) {
      var k = heights.indexOf(Math.min.apply(null, heights));
      placed.push(k);
      heights[k] += w * unit(n) + gap;
    });
    return { placed: placed, w: w, count: count, height: Math.max.apply(null, heights) - gap };
  }

  /* наибольшая ширина колонки, при которой сетка из count колонок помещается в высоту available */
  function fit(count, width, available, gap) {
    var lo = 0, hi = (width - gap * (count + 1)) / count;
    var best = plan(count, hi, gap);
    if (best.height <= available) return best;
    best = null;
    for (var i = 0; i < 24; i++) {
      var mid = (lo + hi) / 2, p = plan(count, mid, gap);
      if (p.height <= available) { lo = mid; best = p; } else hi = mid;
    }
    return best;
  }

  var stateNow = "";
  function layout(force) {
    var key = [narrow.matches, core.panelOpen(), document.documentElement.clientWidth, grid.clientHeight].join();
    if (key === stateNow && force !== true) return;
    stateNow = key;
    var gridStyle = getComputedStyle(grid);
    var gap = parseFloat(gridStyle.columnGap) || 0;
    /* ширина — конечная, а не на середине анимации панели; на узком экране панель лежит поверх сетки */
    var width = document.documentElement.clientWidth * (core.panelOpen() && !narrow.matches ? GRID_SHARE : 1);
    var available = grid.clientHeight - 2 * gap;
    /* из всех чисел колонок — то, при котором плитки крупнее всего */
    var best = null;
    for (var count = 1; count <= MAX_COLUMNS; count++) {
      var p = fit(count, width, available, gap);
      if (p && (!best || p.w > best.w)) best = p;
    }
    /* окно такое маленькое, что не помещается ничего: самые мелкие плитки, какие есть */
    if (!best) best = plan(MAX_COLUMNS, Math.max(1, (width - gap * (MAX_COLUMNS + 1)) / MAX_COLUMNS), gap);

    grid.textContent = "";
    lines.textContent = "";
    grid.appendChild(lines);
    grid.style.setProperty("--column", best.w + "px");
    column = best.w;
    var cols = [];
    for (var i = 0; i < best.count; i++) {
      var col = grid.appendChild(h("div", "tiles-grid__column"));
      col.style.flex = "0 0 " + best.w + "px";
      cols.push(col);
    }
    nodes.forEach(function (n, idx) { cols[best.placed[idx]].appendChild(n.el); });
    turn(null);
  }

  /* ---------- Поворот к плитке под курсором ----------
     Каждая плитка смотрит в точку над центром плитки под курсором, на высоте DEPTH ширин колонки:
     соседние поворачиваются чуть-чуть, дальние — заметнее. TURN ослабляет поворот, чтобы он оставался
     намёком: дальше TURN × 90° плитка не повернётся. Углы уходят в CSS (--rx, --ry), поворот — в tiles.css. */
  var DEPTH = 3;
  var TURN = 0.8;
  var column = 0;

  function center(n) {
    var el = n.el;
    return { x: el.offsetLeft + el.offsetWidth / 2, y: el.offsetTop + el.offsetHeight / 2 };
  }

  /* ---------- Линии к связанным плиткам ----------
     От центра плитки под курсором — к центру каждой связанной, как дорожки на печатной плате:
     прямой участок по горизонтали или вертикали, излом на 45°, диагональ, излом обратно и снова прямо
     (route). Линии, которые уходят в одну сторону, идут параллельно с шагом TRACE_STEP, а не друг по другу.
     Линия окрашена в ключевой цвет плитки,
     к которой тянется. Курсор ушёл с плитки — её линии втягиваются обратно в неё (tiles.css) и после этого
     удаляются; линии новой плитки появляются сразу.
     Глубина: плитка под курсором ближе всех, линии — за ней, остальные плитки — за линиями.
     Плитки смешиваются с фоном по screen и потому прозрачны для линий, так что «за плиткой» сделано маской:
     у каждой группы линий вырезано место плитки, из которой они выходят. */
  var SVG = "http://www.w3.org/2000/svg";
  var lines = svg("svg", { "class": "tiles-lines", "aria-hidden": "true" });
  var maskId = 0;
  lines.addEventListener("transitionend", function (event) {
    var group = event.target.parentNode;
    event.target.remove();
    if (!group.querySelector("path")) group.remove();
  });

  /* шаг между параллельными дорожками, px */
  var TRACE_STEP = 4;

  /* Дорожка из a в b только под углами 0, 45 и 90°: по ведущей оси (той, где расстояние больше)
     половина прямого участка, затем диагональ, затем вторая половина прямого участка */
  function route(a, b) {
    var dx = b.x - a.x, dy = b.y - a.y;
    var sx = dx < 0 ? -1 : 1, sy = dy < 0 ? -1 : 1;
    var ax = Math.abs(dx), ay = Math.abs(dy);
    var p1, p2;
    if (ax >= ay) {
      var half = (ax - ay) / 2;
      p1 = { x: a.x + sx * half, y: a.y };
      p2 = { x: p1.x + sx * ay, y: b.y };
    } else {
      var halfY = (ay - ax) / 2;
      p1 = { x: a.x, y: a.y + sy * halfY };
      p2 = { x: b.x, y: p1.y + sy * ax };
    }
    return [a, p1, p2, b].map(function (p, i) {
      return (i ? "L" : "M") + p.x.toFixed(1) + " " + p.y.toFixed(1);
    }).join(" ");
  }

  function svg(name, attrs, parent) {
    var node = document.createElementNS(SVG, name);
    for (var key in attrs) node.setAttribute(key, attrs[key]);
    if (parent) parent.appendChild(node);
    return node;
  }

  /* Ключевой цвет плитки: средний цвет картинки, в котором яркие насыщенные пиксели весят больше серых,
     доведённый до полной яркости, чтобы линия читалась на чёрном. У серой картинки выходит белый.
     Считается один раз, когда картинка загружена; до тех пор линия белая. */
  var canvas = document.createElement("canvas");
  canvas.width = canvas.height = 16;
  var ctx = canvas.getContext("2d", { willReadFrequently: true });

  function keyColor(n) {
    if (n.color) return n.color;
    var img = n.el.querySelector(".tile__image");
    if (!img || !img.complete || !img.naturalWidth) return "#fff";
    /* без чёрного поля со свечением вокруг «экрана» — та же доля, что в core.js */
    var pad = Math.min(img.naturalWidth, img.naturalHeight) * 0.15 / 1.3;
    ctx.drawImage(img, pad, pad, img.naturalWidth - 2 * pad, img.naturalHeight - 2 * pad, 0, 0, 16, 16);
    var px = ctx.getImageData(0, 0, 16, 16).data;
    var r = 0, g = 0, b = 0;
    for (var i = 0; i < px.length; i += 4) {
      var max = Math.max(px[i], px[i + 1], px[i + 2]), min = Math.min(px[i], px[i + 1], px[i + 2]);
      var weight = (max - min) * max / 65025 + 0.02;
      r += px[i] * weight; g += px[i + 1] * weight; b += px[i + 2] * weight;
    }
    var top = Math.max(r, g, b) || 1;
    n.color = "rgb(" + [r, g, b].map(function (c) { return Math.round(c / top * 255); }).join(",") + ")";
    return n.color;
  }

  /* Почти незаметный переключатель линий в правом нижнем углу; выбор помнится между визитами */
  var linesOn = localStorage.getItem("tiles-v3-lines") !== "off";
  var toggle = h("button", "tiles-lines-toggle", "линии");
  toggle.type = "button";
  toggle.setAttribute("aria-pressed", String(linesOn));
  toggle.addEventListener("click", function (event) {
    event.stopPropagation();
    linesOn = !linesOn;
    toggle.setAttribute("aria-pressed", String(linesOn));
    localStorage.setItem("tiles-v3-lines", linesOn ? "on" : "off");
    if (!linesOn) lines.textContent = "";
  });
  document.body.appendChild(toggle);

  function connect(target) {
    Array.prototype.forEach.call(lines.querySelectorAll("path:not(.is-out)"), function (line) {
      line.setAttribute("class", "is-out");
    });
    if (!target || !linesOn) return;
    var from = center(target);
    var el = target.el;
    var id = "tiles-mask-" + (++maskId);
    var group = svg("g", { mask: "url(#" + id + ")" }, lines);
    var mask = svg("mask", { id: id, maskUnits: "userSpaceOnUse", x: 0, y: 0, width: grid.clientWidth, height: grid.clientHeight }, group);
    svg("rect", { width: grid.clientWidth, height: grid.clientHeight, fill: "#fff" }, mask);
    /* плитка человека круглая; у остальных скругление ≈ 4% короткой стороны, как в картинках */
    var radius = target.type === "person" ? el.offsetWidth / 2 : Math.min(el.offsetWidth, el.offsetHeight) * 0.04;
    svg("rect", { x: el.offsetLeft, y: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight, rx: radius, fill: "#000" }, mask);
    /* связанные плитки по сторонам света: куда дорожка уходит из плитки под курсором */
    var sides = {};
    nodes.forEach(function (n) {
      if (n === target || !n.el.classList.contains("is-on")) return;
      var to = center(n);
      var dx = to.x - from.x, dy = to.y - from.y;
      var side = Math.abs(dx) >= Math.abs(dy) ? (dx < 0 ? "left" : "right") : (dy < 0 ? "up" : "down");
      (sides[side] = sides[side] || []).push({ n: n, to: to });
    });
    Object.keys(sides).forEach(function (side) {
      var list = sides[side];
      var across = side === "left" || side === "right" ? "y" : "x";
      /* по порядку поперёк направления, чтобы параллельные дорожки не перекрещивались */
      list.sort(function (a, b) { return a.to[across] - b.to[across]; });
      list.forEach(function (item, k) {
        var start = { x: from.x, y: from.y };
        start[across] += (k - (list.length - 1) / 2) * TRACE_STEP;
        svg("path", { pathLength: 1, d: route(start, item.to), stroke: keyColor(item.n) }, group);
      });
    });
    if (!group.querySelector("path")) group.remove();
  }

  function turn(target) {
    connect(target);
    var to = target && center(target);
    var depth = DEPTH * column;
    nodes.forEach(function (n) {
      var rx = 0, ry = 0;
      /* поворачиваются только связанные с ней (подсвеченные) плитки, остальные лежат плоско */
      if (to && n !== target && depth && n.el.classList.contains("is-on")) {
        var from = center(n);
        var deg = TURN * 180 / Math.PI;
        /* цель правее — плитка поворачивается вправо; цель ниже — наклоняется вниз */
        ry = Math.atan((to.x - from.x) / depth) * deg;
        rx = -Math.atan((to.y - from.y) / depth) * deg;
      }
      n.el.style.setProperty("--rx", rx.toFixed(2) + "deg");
      n.el.style.setProperty("--ry", ry.toFixed(2) + "deg");
    });
  }

  core.start(layout);
  /* размер плиток зависит и от ширины, и от высоты окна */
  var resizeTimer;
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { layout(true); }, 150);
  });
})();
