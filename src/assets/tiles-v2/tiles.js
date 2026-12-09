/*
  Прототип «сеть плитками», v2. Страница /tilesv2/.
  Общая часть (сеть, плитки, панель истории, подсветка связей) — /assets/tiles/core.js,
  вступление и прогресс — /assets/tiles/intro.js; здесь только раскладка.
*/
(function () {
  "use strict";

  var parts;
  var core = TilesCore({
    /* число в заголовке — сколько историй подсвечено */
    onLight: function (count) { parts.setCount(count); },
    onSelect: function (id) { parts.visit(id); },
  });
  parts = TilesIntro(core);

  var grid = core.grid, nodes = core.nodes, h = core.h, narrow = core.narrow, unit = core.unit;
  var intro = parts.el, introBox = parts.box, bar = parts.bar;
  var COLUMNS_NARROW = 3;

  /* Вступление занимает три средние колонки (на узком экране — все три).
     Плитки обтекают его и мельчают ровно настолько, чтобы вся сетка помещалась в экран без прокрутки:
     перебираются варианты числа колонок, для каждого подбирается наибольшая ширина колонки,
     при которой самая высокая колонка не выше экрана; берётся вариант с самыми крупными плитками.
     Если ширины не хватает на весь экран, сетка стоит по центру. На узком экране — 3 колонки с прокруткой. */
  var INTRO_HEIGHT = 0.4;
  var INTRO_SPAN = 3;
  var COUNTS = [7, 9, 11];
  var COUNTS_PANEL = [4, 5, 7];


  /* раскладка при ширине колонки w (px): в какую колонку какая плитка и высота самой высокой колонки */
  /* introHeight === null — без вступления (открыта история) */
  function plan(count, w, introHeight, gap) {
    var start = count > INTRO_SPAN ? Math.floor((count - INTRO_SPAN) / 2) : 0;
    var span = introHeight === null ? 0 : Math.min(INTRO_SPAN, count);
    var heights = [], placed = [];
    for (var i = 0; i < count; i++) heights.push(i >= start && i < start + span ? introHeight + gap : 0);
    nodes.forEach(function (n) {
      var k = heights.indexOf(Math.min.apply(null, heights));
      placed.push(k);
      heights[k] += w * unit(n) + gap;
    });
    return { start: start, span: span, placed: placed, w: w, count: count,
      height: Math.max.apply(null, heights) - gap };
  }

  /* наибольшая ширина колонки, при которой сетка помещается в высоту available */
  function fit(count, width, available, introHeight, gap) {
    var lo = 0, hi = (width - gap * (count + 1)) / count;
    var best = plan(count, hi, introHeight, gap);
    if (best.height <= available) return best;
    for (var i = 0; i < 24; i++) {
      var mid = (lo + hi) / 2, p = plan(count, mid, introHeight, gap);
      if (p.height <= available) { lo = mid; best = p; } else hi = mid;
    }
    return best.height <= available ? best : plan(count, lo, introHeight, gap);
  }

  var stateNow = "";
  function layout(force) {
    var panelOpen = core.panelOpen();
    var gap = parseFloat(getComputedStyle(grid).columnGap) || 0;
    /* ширина — конечная, а не на середине анимации: открытая панель занимает 60% экрана */
    var width = document.documentElement.clientWidth * (panelOpen && !narrow.matches ? 0.4 : 1);
    var height = grid.clientHeight;
    var key = [narrow.matches, panelOpen, width, height].join();
    if (key === stateNow && force !== true) return;
    stateNow = key;
    /* вступление — 2/5 экрана, но не меньше, чем нужно тексту с отступами сверху и снизу:
       если крупный заголовок не помещается, раскладка пересчитывается под нужную высоту */
    var introHeight = build(window.innerHeight * INTRO_HEIGHT);
    if (introHeight) build(introHeight);
  }

  /* Пока открыта история (на широком экране), заголовка и описания нет: прогресс-бар переезжает
     наверх над плитками, а плитки занимают всё остальное место */
  function build(introHeight) {
    var panelOpen = core.panelOpen();
    var compact = panelOpen && !narrow.matches;
    grid.classList.toggle("is-compact", compact);
    if (compact) introHeight = null;
    var gridStyle = getComputedStyle(grid);
    var gap = parseFloat(gridStyle.columnGap) || 0;
    var width = document.documentElement.clientWidth * (compact ? 0.4 : 1);
    var height = grid.clientHeight - parseFloat(gridStyle.paddingTop) + gap;
    var best;
    if (narrow.matches) {
      best = plan(COLUMNS_NARROW, (width - gap * (COLUMNS_NARROW + 1)) / COLUMNS_NARROW, introHeight, gap);
      best.free = true;
    } else {
      (panelOpen ? COUNTS_PANEL : COUNTS).forEach(function (count) {
        var p = fit(count, width, height - 2 * gap, introHeight, gap);
        if (!best || p.w > best.w) best = p;
      });
    }
    grid.textContent = "";
    grid.classList.toggle("is-fitted", !best.free);
    var cols = [];
    for (var i = 0; i < best.count; i++) {
      var col = grid.appendChild(h("div", "tiles-grid__column"));
      if (!best.free) col.style.flex = "0 0 " + best.w + "px";
      cols.push(col);
    }
    /* в первой из средних колонок — само вступление шириной в span колонок, в остальных — пустое место */
    if (compact) {
      /* прогресс-бар — над колонками, ровно по их ширине; колонки стоят по центру, бар тоже
         (считаем ширину, а не координаты: сетка в этот момент ещё уезжает вправо) */
      grid.appendChild(bar);
      bar.style.width = (best.count * best.w + (best.count - 1) * gap) + "px";
    } else if (bar.parentNode !== introBox) {
      bar.style.width = "";
      introBox.appendChild(bar);
    }
    intro.style.setProperty("--span", best.span);
    for (var j = best.start; j < best.start + best.span; j++) {
      cols[j].appendChild(j === best.start ? intro : h("div", "tiles-intro__place")).style.height = introHeight + "px";
    }
    nodes.forEach(function (n, idx) { cols[best.placed[idx]].appendChild(n.el); });
    if (compact) return 0;
    var style = getComputedStyle(intro);
    var needed = Math.ceil(introBox.offsetHeight + parseFloat(style.paddingTop) + parseFloat(style.paddingBottom));
    return needed > introHeight ? needed : 0;
  }

  core.start(layout);
  /* высота вступления зависит от высоты экрана, а его доля в раскладке — от ширины колонок */
  var resizeTimer;
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { layout(true); }, 150);
  });
})();
