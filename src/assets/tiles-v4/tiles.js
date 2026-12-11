/*
  Прототип «сеть плитками», v4. Страница /tilesv4/.
  Общая часть (сеть, плитки, текст истории) — /assets/tiles/core.js; здесь облако и чтение.
  Сделана из v3 без линий. Персоналий нет; есть одно окошко без истории — старый логотип «Яndex».
  Выезжающую панель core v4 не использует: истории идут прямо по прокрутке страницы.

  Главная — облако: плитки разного размера с большими промежутками лежат на пяти слоях глубины.
  Яркость у всех одна; дальний слой мельче, ближний лежит сверху. Слои по-разному сдвигаются
  за курсором (параллакс). Зоны наведения без зазоров: курсор всегда «на» ближайшей плитке. Эта плитка
  чуть съезжает к курсору, остальные поворачиваются к ней, как в v3.

  Чтение — по прокрутке страницы, как в прототипе «История без попапа». Нажатие на плитку: под облаком
  встаёт её история, страница прокручивается к ней. Пока окно истории въезжает снизу, плитки разлетаются
  в стороны за края экрана, а выбранная остаётся миниатюрой слева от окна; связанные с ней — мельче,
  под ней и в поле справа (нажатие на такую ставит её историю следующей). История кончилась — окно
  уходит вверх, плитки возвращаются в облако: можно выбрать другую или листать дальше, снизу въедет
  следующая история (пока в случайном порядке). Всё движение привязано к прокрутке, а не ко времени.
*/
(function () {
  "use strict";

  /* id истории из адреса забираем до запуска core, иначе core откроет свою панель */
  var startId = location.hash.length > 1 ? decodeURIComponent(location.hash.slice(1)) : null;
  if (startId) history.replaceState(null, "", location.pathname);

  /* Ссылки на другие истории внутри текста выбирают историю через core — открываем её в ленте,
     а выбор core сразу снимаем: его панель в v4 не показывается */
  var resetting = false;
  var core = TilesCore({
    onSelect: function (id) {
      if (!id || resetting) return;
      Promise.resolve().then(function () {
        resetting = true;
        core.select(null);
        resetting = false;
        var node = core.stories.filter(function (s) { return s.id === id; })[0];
        if (node) open(node);
      });
    },
  });
  var grid = core.grid, h = core.h, narrow = core.narrow;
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


  /* ---------- Чтение: лента по прокрутке страницы ----------
     В ленте по очереди: экран облака (пустой промежуток, сквозь него видно плитки), окно истории,
     снова экран облака и так далее. Плитки лежат в фиксированном слое под лентой. */

  /* окно истории: наибольшая ширина, колонка текста внутри (поля по бокам — под будущие элементы),
     наименьшее место слева под миниатюру, px */
  var SHEET = 1100;
  var TEXT = 640;
  var SIDE_MIN = 180;
  /* высота экрана облака между историями — больше окна, чтобы облако успевало собраться целиком */
  var GAP_VH = 140;

  var reader = h("div", "reader");
  reader.setAttribute("aria-label", "Истории");
  document.body.appendChild(reader);
  var closeButton = h("button", "reader__close", "×");
  closeButton.type = "button";
  closeButton.setAttribute("aria-label", "Закрыть истории");
  closeButton.addEventListener("click", function (event) { event.stopPropagation(); closeReader(); });
  document.body.appendChild(closeButton);

  var NEXT_MARK = '<svg class="reader__next" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round">' +
    '<circle cx="12" cy="12" r="11.5"/><path d="M12 7v10M8 13l4 4 4-4"/></svg>';

  var sheets = [];   /* окна историй в ленте: {node, el} */
  var queue = [];    /* истории, которые ещё не показывались, в случайном порядке */

  function shuffled(list) {
    var a = list.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1)), t = a[i];
      a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function sheetWidth(W) { return narrow.matches ? W : Math.min(SHEET, W - 2 * SIDE_MIN); }

  /* экран облака: пустой, со стрелкой вниз у нижнего края */
  function gap(first) {
    var el = h("div", first ? "reader__gap reader__gap_first" : "reader__gap");
    if (!first) el.insertAdjacentHTML("beforeend", NEXT_MARK);
    return el;
  }

  function addSheet(node) {
    var el = h("article", "reader__sheet");
    el.appendChild(core.render(node));
    reader.appendChild(el);
    reader.appendChild(gap(false));
    sheets.push({ node: node, el: el });
    queue = queue.filter(function (n) { return n !== node; });
  }

  /* Нажатие на историю. Если лента ещё не начата — начинается с неё. Если сейчас открыт экран облака
     между историями — всё, что ниже, убирается, и следующей встаёт выбранная. Страница едет к ней. */
  function open(node) {
    if (!sheets.length) {
      document.body.classList.add("is-reading");
      reader.appendChild(gap(true));
      queue = shuffled(core.stories);
    } else {
      var keep = 0;
      sheets.forEach(function (s, i) { if (s.el.getBoundingClientRect().top < window.innerHeight / 2) keep = i + 1; });
      sheets.splice(keep).forEach(function (s) {
        var next = s.el.nextSibling;
        s.el.remove();
        if (next) next.remove();
        if (queue.indexOf(s.node) < 0) queue.push(s.node);
      });
    }
    addSheet(node);
    more();
    frame();
    var top = sheets[sheets.length - 1].el.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: top - window.innerHeight * 0.08, behavior: still.matches ? "auto" : "smooth" });
  }

  function closeReader() {
    if (!sheets.length) return;
    window.scrollTo({ top: 0, behavior: "auto" });
    reader.textContent = "";
    sheets = [];
    queue = [];
    document.body.classList.remove("is-reading");
    frame();
  }

  /* следующая история подгружается, когда до конца ленты меньше двух экранов */
  function more() {
    var guard = 0;
    while (sheets.length && queue.length && guard++ < 3 &&
      document.documentElement.scrollHeight - window.scrollY - window.innerHeight < 2 * window.innerHeight) {
      addSheet(queue[0]);
    }
  }

  /* ---------- Кадр: положение плиток по прокрутке ----------
     t — насколько окно истории сейчас занимает экран: 0 — облако, 1 — чтение. Окно въезжает снизу —
     t растёт; его низ поднимается выше 60% экрана — t падает до нуля, когда окно ушло совсем. */

  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function ease(t) { return t * t * (3 - 2 * t); }
  function lerp(a, b, t) { return a + (b - a) * t; }

  var reading = { t: 0, sheet: null };

  function frame() {
    var W = document.documentElement.clientWidth, H = window.innerHeight;
    var best = null, bt = 0;
    sheets.forEach(function (s) {
      var r = s.el.getBoundingClientRect();
      var enter = clamp01(1 - (r.top - 0.15 * H) / (0.85 * H));
      var leave = clamp01((0.6 * H - r.bottom) / (0.6 * H));
      var t = enter * (1 - leave);
      if (t > bt) { bt = t; best = { s: s, r: r }; }
    });
    reading.t = bt;
    reading.sheet = best && best.s;
    document.body.classList.toggle("is-open", bt > 0.02);
    var t = ease(bt);
    var sw = sheetWidth(W);
    var side = (W - sw) / 2;
    var docked = best && !narrow.matches ? dock(best, W, H, side) : {};
    items.forEach(function (it) {
      var c = it.home;
      if (!c) return;
      var x = c.x, y = c.y, w = c.w;
      var spot = it.node && docked[it.node.id];
      if (t > 0) {
        var tx, ty, tw;
        if (spot) {
          tx = spot.x; ty = spot.y; tw = spot.w;
        } else {
          /* остальные разлетаются: в ту сторону, где ближе край, и за него */
          var left = c.x + c.w / 2 < W / 2;
          tw = c.w;
          tx = left ? -c.w - 60 - (W / 2 - c.x) * 0.3 : W + 60 + (c.x + c.w - W / 2) * 0.3;
          ty = c.y + (c.y + c.h / 2 - H / 2) * 0.4;
        }
        x = lerp(c.x, tx, t); y = lerp(c.y, ty, t); w = lerp(c.w, tw, t);
      }
      var st = it.el.style;
      st.width = w.toFixed(1) + "px";
      st.setProperty("--x", x.toFixed(1) + "px");
      st.setProperty("--y", y.toFixed(1) + "px");
      st.setProperty("--persp", (w * 5).toFixed(0) + "px");
      it.el.classList.toggle("is-current", !!best && t > 0.5 && it.node === best.s.node);
      it.el.classList.toggle("is-docked", !!spot && t > 0.5);
    });
    if (bt > 0.02) hover(null);
    document.body.style.setProperty("--sheet", sw + "px");
    document.body.style.setProperty("--text", Math.min(TEXT, sw - 48) + "px");
  }

  /* Связанные истории — как в core: с общим героем, событием или технологией. Сначала те,
     с которыми общего больше. */
  var relatedCache = {};
  function relatedOf(node) {
    if (relatedCache[node.id]) return relatedCache[node.id];
    var score = {};
    node.links.forEach(function (l) {
      l.node.links.forEach(function (l2) {
        if (l2.node !== node && l2.node.type === "story") score[l2.node.id] = (score[l2.node.id] || 0) + 1;
      });
    });
    var list = core.stories.filter(function (s) { return score[s.id]; })
      .sort(function (a, b) { return score[b.id] - score[a.id] || a.year - b.year; });
    return (relatedCache[node.id] = list);
  }

  /* Где стоят миниатюры при открытой истории: выбранная — слева от окна, у верха экрана, пока окно
     на экране; под ней и в поле справа — связанные, мельче. Размер связанных — наибольший, при котором
     все они помещаются в оба поля. Миниатюра вписана в ячейку 4:3 с сохранением пропорций. */
  var DOCK_GAP = 10;
  function dock(best, W, H, side) {
    var spots = {};
    var node = best.s.node;
    var main = items.filter(function (it) { return it.node === node; })[0];
    var R = side - 2 * EDGE;
    if (!main || R < 40) return spots;
    var mw = Math.min(260, R), mh = mw / main.ratio;
    var top = Math.max(EDGE, Math.min(best.r.top + 72, best.r.bottom - mh - EDGE));
    spots[node.id] = { x: side - EDGE - mw, y: top, w: mw };

    var rel = relatedOf(node);
    if (!rel.length) return spots;
    /* поля: слева — под выбранной, справа — во всю высоту, от верха окна */
    var areas = [
      { x0: EDGE, y0: top + mh + 2 * DOCK_GAP, y1: H - EDGE, side: "left" },
      { x0: side + best.r.width + EDGE, y0: top, y1: H - EDGE, side: "right" },
    ];
    function capacity(cw) {
      var ch = cw * 3 / 4;
      var cols = Math.max(0, Math.floor((R + DOCK_GAP) / (cw + DOCK_GAP)));
      return areas.map(function (a) {
        var rows = Math.max(0, Math.floor((a.y1 - a.y0 + DOCK_GAP) / (ch + DOCK_GAP)));
        return { cols: cols, rows: rows, n: cols * rows, ch: ch };
      });
    }
    var cw = Math.min(mw * 0.7, R), caps;
    for (; cw > 24; cw -= 2) {
      caps = capacity(cw);
      if (caps[0].n + caps[1].n >= rel.length) break;
    }
    caps = capacity(cw);
    var k = 0;
    areas.forEach(function (a, ai) {
      var cap = caps[ai];
      for (var i = 0; i < cap.n && k < rel.length; i++, k++) {
        var it = items.filter(function (m) { return m.node === rel[k]; })[0];
        if (!it) continue;
        var col = i % cap.cols, row = Math.floor(i / cap.cols);
        /* слева колонки идут от окна наружу, справа — тоже от окна */
        var cx = a.side === "left" ? side - EDGE - (col + 1) * cw - col * DOCK_GAP : a.x0 + col * (cw + DOCK_GAP);
        var w = Math.min(cw, cap.ch * it.ratio), hh = w / it.ratio;
        spots[it.node.id] = { x: cx + (cw - w) / 2, y: a.y0 + row * (cap.ch + DOCK_GAP) + (cap.ch - hh) / 2, w: w };
      }
    });
    return spots;
  }

  var ticking = false;
  window.addEventListener("scroll", function () {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(function () { ticking = false; more(); frame(); });
  }, { passive: true });

  /* ---------- Раскладка облака ---------- */

  var built = false, homeKey = "";
  function layout() {
    if (!built) {
      grid.textContent = "";
      items.forEach(function (it) { grid.appendChild(it.el); });
      built = true;
    }
    var W = document.documentElement.clientWidth, H = window.innerHeight;
    /* облако считается заново только при новом размере окна */
    var key = W + "x" + H;
    if (key !== homeKey) {
      homeKey = key;
      cloud(W, H).forEach(function (p) {
        p.it.home = { x: p.r.x, y: p.r.y, w: p.r.w, h: p.r.h };
        p.it.cx = p.r.x + p.r.w / 2;
        p.it.cy = p.r.y + p.r.h / 2;
        p.it.w = p.r.w;
      });
    }
    frame();
    /* переезды плиток включаются после первой раскладки: при загрузке они не вылетают из угла */
    if (!grid.classList.contains("is-ready")) {
      requestAnimationFrame(function () { requestAnimationFrame(function () { grid.classList.add("is-ready"); }); });
    }
  }

  /* ---------- Наведение без зазоров, сдвиг, поворот, параллакс ----------
     Наведённой считается ближайшая к курсору плитка (расстояние до её прямоугольника, внутри — ноль):
     зоны наведения делят весь экран без промежутков, и курсор переходит из одной сразу в другую.
     Нажатие в любом месте облака открывает наведённую плитку. */

  var still = window.matchMedia("(prefers-reduced-motion: reduce)");
  /* насколько экран плитки съезжает к курсору: доля расстояния от центра и предел, px */
  var DRIFT = 0.08;
  var DRIFT_MAX = 10;
  /* поворот, как в v3: точка взгляда над центром наведённой плитки на высоте DEPTH средних ширин,
     дальше TURN × 90° плитка не повернётся */
  var DEPTH = 3;
  var TURN = 0.8;

  var hovered = null;

  function nearest(x, y) {
    var best = null, bd = Infinity;
    items.forEach(function (it) {
      var c = it.home;
      if (!c) return;
      var dx = Math.max(c.x - x, 0, x - (c.x + c.w)), dy = Math.max(c.y - y, 0, y - (c.y + c.h));
      var d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = it; }
    });
    return best;
  }

  function hover(it, x, y) {
    if (hovered && hovered !== it) {
      hovered.el.classList.remove("is-hover");
      hovered.el.style.setProperty("--hx", "0px");
      hovered.el.style.setProperty("--hy", "0px");
    }
    var changed = hovered !== it;
    hovered = it;
    if (it) {
      it.el.classList.add("is-hover");
      if (!still.matches) {
        var c = it.home;
        var lim = function (v) { return Math.max(-DRIFT_MAX, Math.min(DRIFT_MAX, v * DRIFT)); };
        it.el.style.setProperty("--hx", lim(x - (c.x + c.w / 2)).toFixed(1) + "px");
        it.el.style.setProperty("--hy", lim(y - (c.y + c.h / 2)).toFixed(1) + "px");
      }
    }
    if (changed) {
      turn(it);
      /* окошко с логотипом не открывается */
      grid.style.cursor = it && it.node ? "pointer" : "";
    }
  }

  function turn(target) {
    var on = target && !still.matches;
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

  function cloudShown() { return reading.t <= 0.02; }

  window.addEventListener("pointermove", function (event) {
    if (!still.matches) {
      grid.style.setProperty("--mx", ((event.clientX / window.innerWidth) * 2 - 1).toFixed(3));
      grid.style.setProperty("--my", ((event.clientY / window.innerHeight) * 2 - 1).toFixed(3));
    }
    /* над окном истории или кнопкой — не облако */
    var over = event.target.closest && event.target.closest(".reader__sheet, .reader__close");
    if (!cloudShown() || over) { hover(null); return; }
    hover(nearest(event.clientX, event.clientY), event.clientX, event.clientY);
  }, { passive: true });
  document.documentElement.addEventListener("pointerleave", function () { hover(null); });

  /* Нажатия разбирает v4 сам (в фазе перехвата, до core): по плиткам и по облаку — открыть
     наведённую историю; по окну истории — ничего. */
  document.addEventListener("click", function (event) {
    if (event.target.closest(".reader__sheet, .reader__close, .net-theatre")) return;
    event.stopPropagation();
    event.preventDefault();
    if (!cloudShown()) {
      /* при открытой истории нажатие на миниатюру связанной ставит её следующей и едет к ней */
      var tile = event.target.closest(".tile.is-docked:not(.is-current)");
      var docked = tile && items.filter(function (m) { return m.el === tile; })[0];
      if (docked && docked.node) open(docked.node);
      return;
    }
    var it = nearest(event.clientX, event.clientY);
    if (it && it.node) open(it.node);
  }, true);

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && !document.querySelector(".net-theatre")) closeReader();
  });

  core.start(layout);
  var resizeTimer;
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(layout, 150);
  });
  if (startId) {
    var first = core.stories.filter(function (s) { return s.id === startId; })[0];
    if (first) open(first);
  }
})();
