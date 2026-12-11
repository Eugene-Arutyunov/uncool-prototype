/*
  Прототип «сеть плитками», v4. Страница /tilesv4/.
  Общая часть (сеть, плитки, текст истории) — /assets/tiles/core.js; здесь облако и чтение.
  Сделана из v3 без линий. Персоналий нет; есть одно окошко без истории — старый логотип «Яndex».
  Выезжающую панель core v4 не использует: истории идут прямо по прокрутке страницы.

  Главная — облако: плитки разного размера с большими промежутками лежат на пяти слоях глубины.
  Яркость у всех одна; дальний слой мельче, ближний лежит сверху. Слои по-разному сдвигаются
  за курсором (параллакс). Зоны наведения без зазоров: курсор всегда «на» ближайшей плитке. Эта плитка
  чуть съезжает к курсору, остальные поворачиваются к ней, как в v3.

  В центре облака всегда стоит плитка-вступление (маленький значок Яндекса с увеличенным промежутком
  вокруг); её текст — первый в ленте. Пока он на экране, плитки не улетают, а обтекают колонку текста
  по полям слева и справа и потом возвращаются.

  Чтение — по прокрутке страницы, как в прототипе «История без попапа». Листать можно сразу с главной:
  первым въедет вступление, дальше истории. Нажатие на плитку: следующей в ленте встаёт её история,
  страница прокручивается к ней. Пока окно истории въезжает снизу, плитки разлетаются
  в стороны за края экрана, а выбранная остаётся миниатюрой слева от окна. История кончилась — окно
  уходит вверх, плитки возвращаются в облако: можно выбрать другую или листать дальше, снизу въедет
  следующая история (пока в случайном порядке). Всё движение привязано к прокрутке, а не ко времени.
  История с видео («Первая реклама») открывается без окна: её плитка вырастает и гаснет, на её месте
  проявляется ролик по центру экрана с описанием истории под ним; по прокрутке всё так же сжимается обратно.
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

  /* плитка не из core: картинка со свечением, как у остальных */
  function extraTile(spec, tag, className) {
    var el = h(tag, "tile " + className);
    el.setAttribute("aria-label", spec.label);
    var screen = el.appendChild(h("span", "tile__screen"));
    /* как в core.js: «экран» — картинка без чёрного поля со свечением, поле выходит за его края */
    var pad = Math.min(spec.w, spec.h) * 0.15 / 1.3;
    var sw = spec.w - 2 * pad, sh = spec.h - 2 * pad;
    var img = h("img", "tile__image");
    img.src = spec.src;
    img.alt = "";
    img.style.width = (spec.w / sw * 100).toFixed(3) + "%";
    img.style.height = (spec.h / sh * 100).toFixed(3) + "%";
    img.style.left = (-pad / sw * 100).toFixed(3) + "%";
    img.style.top = (-pad / sh * 100).toFixed(3) + "%";
    screen.appendChild(img);
    screen.style.aspectRatio = (sw / sh).toFixed(4);
    screen.appendChild(h("span", "tile__label", spec.label));
    return { el: el, ratio: sw / sh };
  }

  /* окошко с логотипом — без истории: нажатие на него ничего не открывает */
  if (data.logo) {
    var logoTile = extraTile(data.logo, "div", "tile_logo");
    logoTile.el.setAttribute("role", "img");
    items.push({ node: null, el: logoTile.el, ratio: logoTile.ratio });
  }

  /* Плитка-вступление: всегда в центре облака, самая крупная; её «история» — текст о проекте,
     она первая в ленте, и прокрутка с главной начинается с неё */
  var introNode = null;
  if (data.intro) {
    var introTile = extraTile(data.intro, "button", "tile_intro");
    introTile.el.type = "button";
    introNode = { id: "intro", type: "intro", label: data.intro.label, story: {} };
    items.push({ node: introNode, el: introTile.el, ratio: introTile.ratio, center: true });
  }
  /* размер плитки-вступления относительно плитки ближнего слоя обычного размера */
  var INTRO_SCALE = 0.3125;
  /* насколько промежуток вокруг плитки-вступления больше, чем между остальными, px: раскладка
     добивается одинакового наименьшего промежутка g, вокруг вступления выходит g + CENTER_EXTRA ≈ 2g */
  var CENTER_EXTRA = 24;

  /* ---------- Облако ---------- */

  /* слои: 0 — ближний, 4 — дальний; во сколько раз плитка слоя меньше плитки ближнего */
  var LAYER_SCALE = [1, 0.86, 0.74, 0.64, 0.55];
  /* какую долю окна плитки занимают вместе */
  var FILL = 0.56;
  /* сколько плиток заметно крупнее остальных и во сколько раз */
  var BIG_COUNT = 6;
  var BIG_SCALE = 1.9;
  /* сжатие разброса размеров: k^SPREAD (<1 — крупные мельче, мелкие крупнее; общая площадь та же через FILL) */
  var SPREAD = 0.85;
  /* пары историй, которые меняются местом и размером в облаке */
  var SWAP = [["ШАД", "Народные сайты"]];
  /* Промежутки небольшие; плитки могут слегка наезжать друг на друга — не больше чем на OVERLAP px.
     Если не помещаются и так, все плитки чуть уменьшаются. */
  var OVERLAP = 12;
  var EDGE = 24;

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
    /* несколько плиток заметно крупнее остальных; они на ближних слоях, чтобы при наезде
       лежать сверху */
    var big = items.filter(function (it) { return !it.center; }).map(function (it) { return { it: it, r: rnd() }; })
      .sort(function (a, b) { return a.r - b.r; }).slice(0, BIG_COUNT).map(function (x) { return x.it; });
    items.forEach(function (it, i) {
      var isBig = big.indexOf(it) >= 0;
      it.layer = it.center ? 0 : isBig ? i % 2 : layers[i];
      it.k = it.center ? INTRO_SCALE : Math.pow((0.75 + rnd() * 0.6) * LAYER_SCALE[it.layer] * (isBig ? BIG_SCALE : 1), SPREAD);
    });
    /* по просьбе: ШАД и «Народные сайты» меняются местами и размерами — «Народные сайты» крупнее */
    SWAP.forEach(function (pair) {
      var a = items.filter(function (it) { return it.node && it.node.label === pair[0]; })[0];
      var b = items.filter(function (it) { return it.node && it.node.label === pair[1]; })[0];
      if (!a || !b) return;
      var k = a.k, layer = a.layer;
      a.k = b.k; a.layer = b.layer;
      b.k = k; b.layer = layer;
    });
    items.forEach(function (it) { it.el.dataset.layer = it.layer; });
  })();

  /* промежуток между прямоугольниками: наибольшее из расстояний по осям; меньше нуля — пересекаются */
  function distance(a, b) {
    var dx = Math.max(a.x - (b.x + b.w), b.x - (a.x + a.w));
    var dy = Math.max(a.y - (b.y + b.h), b.y - (a.y + a.h));
    return Math.max(dx, dy);
  }

  /* сколько раскладок с разным зерном пробуется и сколько мест у каждой плитки */
  var SEEDS = 12;
  var GROWN_TRIES = 200;

  /* Одна раскладка: крупные плитки ставятся первыми; каждая из tries случайных мест выбирает то,
     где до соседей дальше всего. worst — самый маленький промежуток, который получился. */
  function attempt(order, base, seed, tries, W, H) {
    var rnd = random(seed);
    var placed = [], worst = Infinity;
    /* плитка-вступление стоит ровно по центру, остальные раскладываются вокруг неё */
    items.forEach(function (it) {
      if (!it.center) return;
      var w = base * it.k * Math.sqrt(it.ratio), hh = base * it.k / Math.sqrt(it.ratio);
      placed.push({ it: it, r: { x: (W - w) / 2, y: (H - hh) / 2, w: w, h: hh } });
    });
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
        for (var i = 0; i < placed.length; i++) {
          score = Math.min(score, distance(r, placed[i].r) - (placed[i].it.center ? CENTER_EXTRA : 0));
        }
        if (score > bestScore) { bestScore = score; best = r; }
      }
      worst = Math.min(worst, bestScore);
      placed.push({ it: it, r: best });
    });
    return { placed: placed, worst: worst };
  }

  /* Размер плиток — такой, чтобы вместе они занимали долю FILL окна. Раскладка пробуется с разными
     зёрнами, берётся та, где наименьший промежуток больше всего; если плитки наезжают сильнее
     OVERLAP, все чуть уменьшаются. */
  function cloud(W, H) {
    var area = items.reduce(function (sum, it) { return sum + it.k * it.k; }, 0);
    var base = Math.sqrt(FILL * W * H / area);
    var order = items.filter(function (it) { return !it.center; }).sort(function (a, b) { return b.k - a.k; });
    var result = null;
    for (var shrink = 0; shrink < 30; shrink++) {
      result = null;
      for (var seed = 1; seed <= SEEDS; seed++) {
        var p = attempt(order, base, seed, GROWN_TRIES, W, H);
        if (!result || p.worst > result.worst) result = p;
      }
      if (result.worst >= -OVERLAP) break;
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
  /* обтекание текста вступления: невидимая плашка = текст + FLOW_PAD; плитки начинают отъезжать
     за FLOW_REACH до неё (скруглённый «нос»), у плашки становятся мельче до FLOW_SCALE;
     если поле сбоку уже FLOW_MIN_BAND — обтекания нет, плитки разлетаются, как у историй, px */
  var FLOW_PAD = 32;
  var FLOW_REACH = 160;
  var FLOW_SCALE = 0.8;
  var FLOW_MIN_BAND = 120;
  /* длина строки текста в истории — как max-width в story.css */
  var STORY_LINE = 520;
  var SIDE_MIN = 180;
  /* высота экрана облака между историями — больше окна, чтобы облако успевало собраться целиком */
  var GAP_VH = 140;

  var reader = h("div", "reader");
  reader.setAttribute("aria-label", "Истории");
  document.body.appendChild(reader);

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

  /* экран облака: пустой, со стрелкой вниз у нижнего края — можно листать дальше */
  function gap(first) {
    var el = h("div", first ? "reader__gap reader__gap_first" : "reader__gap");
    el.insertAdjacentHTML("beforeend", NEXT_MARK);
    return el;
  }

  /* текст вступления: белым по чёрному, без окна; абзац — пока заглушка */
  var INTRO_TEXT = "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur.";

  function addSheet(node) {
    if (node === introNode) {
      var intro = h("article", "reader__sheet reader__sheet_intro");
      var body = intro.appendChild(h("div", "reader__intro"));
      body.appendChild(h("h1", "reader__intro-title", node.label));
      body.appendChild(h("p", "reader__intro-text", INTRO_TEXT));
      reader.appendChild(intro);
      reader.appendChild(gap(false));
      sheets.push({ node: node, el: intro, video: null, text: [body.firstChild, body.lastChild] });
      queue = queue.filter(function (n) { return n !== node; });
      return;
    }
    /* у истории с видео вместо окна с текстом — пустое место в ленте: её плитка сама вырастает в ролик */
    var video = node.story.video;
    var el = h(video ? "div" : "article", video ? "reader__sheet reader__sheet_video" : "reader__sheet");
    if (!video) el.appendChild(core.render(node));
    reader.appendChild(el);
    reader.appendChild(gap(false));
    sheets.push({ node: node, el: el, video: video || null });
    queue = queue.filter(function (n) { return n !== node; });
  }

  /* Лента готова с самого начала: под облаком главной сразу вступление, за ним — истории в случайном
     порядке, так что листать можно и без нажатия. */
  function startRibbon() {
    reader.textContent = "";
    sheets = [];
    reader.appendChild(gap(true));
    queue = (introNode ? [introNode] : []).concat(shuffled(core.stories));
    document.body.classList.add("is-reading");
    more();
  }

  /* Нажатие на историю: всё, что в ленте ниже открытого экрана облака, убирается (и возвращается
     в начало очереди), следующей встаёт выбранная. Страница едет к ней. */
  function open(node) {
    var keep = 0;
    sheets.forEach(function (s, i) { if (s.el.getBoundingClientRect().bottom < window.innerHeight / 2) keep = i + 1; });
    var back = [];
    sheets.splice(keep).forEach(function (s) {
      var next = s.el.nextSibling;
      s.el.remove();
      if (next) next.remove();
      back.push(s.node);
    });
    queue = back.concat(queue.filter(function (n) { return back.indexOf(n) < 0; }));
    addSheet(node);
    more();
    frame();
    var top = sheets[sheets.length - 1].el.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: top - window.innerHeight * 0.08, behavior: still.matches ? "auto" : "smooth" });
  }

  /* закрыть: наверх, к облаку главной; лента собирается заново */
  function closeReader() {
    window.scrollTo({ top: 0, behavior: "auto" });
    startRibbon();
    frame();
  }

  /* следующая история подгружается, когда до конца ленты меньше двух экранов */
  function more() {
    var guard = 0;
    while (queue.length && guard++ < 3 &&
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

  /* Обтекание: текст вступления — невидимая плашка box, которая едет вверх по прокрутке. Плитки стоят на
     своих местах, пока плашка их не коснётся; тогда плитка съезжает вбок — в ту сторону, где её центр, —
     ровно настолько, чтобы не задеть плашку, и чуть уменьшается. Сила сдвига растёт плавно за FLOW_REACH
     до касания, поэтому плитки объезжают плашку по скруглённой траектории и возвращаются за ней.
     Задетые соседи отодвигаются дальше наружу, чтобы не громоздиться друг на друга. */
  function flowAround(W, H, box) {
    var mid = (box.l + box.r) / 2;
    var P = items.map(function (it) {
      var c = it.home;
      if (!c) return null;
      var o = Math.min(c.y + c.h, box.b) - Math.max(c.y, box.t);
      var s = ease(clamp01((o + FLOW_REACH) / FLOW_REACH));
      var w = c.w * lerp(1, FLOW_SCALE, s), hh = w / it.ratio;
      var x = c.x + (c.w - w) / 2, y = c.y + (c.h - hh) / 2;
      var side = c.x + c.w / 2 < mid ? -1 : 1;
      if (s > 0) {
        if (side < 0 && x + w > box.l) x -= (x + w - box.l) * s;
        if (side > 0 && x < box.r) x += (box.r - x) * s;
      }
      return { x: x, y: y, w: w, h: hh, side: side, s: s };
    });
    var live = P.filter(Boolean);
    for (var iter = 0; iter < 6; iter++) {
      for (var i = 0; i < live.length; i++) for (var j = 0; j < live.length; j++) {
        var p = live[i], q = live[j];
        if (i === j || p.side !== q.side || p.s === 0) continue;
        /* q — дальше от плашки, чем p: если p на него наехал, q отодвигается наружу */
        var pIn = p.side < 0 ? p.x + p.w : -p.x, qIn = q.side < 0 ? q.x + q.w : -q.x;
        if (qIn > pIn) continue;
        var ox = Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x);
        var oy = Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y);
        if (ox <= OVERLAP || oy <= OVERLAP) continue;
        q.x += q.side * (ox - OVERLAP);
        q.s = Math.max(q.s, p.s * 0.9);
      }
    }
    live.forEach(function (p) { p.x = Math.max(EDGE, Math.min(W - EDGE - p.w, p.x)); });
    /* у края экрана места вбок нет — оставшиеся наезды разводим по вертикали */
    for (iter = 0; iter < 6; iter++) {
      for (i = 0; i < live.length; i++) for (j = i + 1; j < live.length; j++) {
        p = live[i]; q = live[j];
        if (p.s === 0 && q.s === 0) continue;
        ox = Math.min(p.x + p.w, q.x + q.w) - Math.max(p.x, q.x);
        oy = Math.min(p.y + p.h, q.y + q.h) - Math.max(p.y, q.y);
        if (ox <= OVERLAP || oy <= OVERLAP) continue;
        var d = (oy - OVERLAP) / 2, up = p.y + p.h / 2 < q.y + q.h / 2 ? -1 : 1;
        p.y += up * d; q.y -= up * d;
      }
    }
    live.forEach(function (p) {
      p.y = Math.max(EDGE, Math.min(H - EDGE - p.h, p.y));
      /* вертикальный сдвиг мог снова завести плитку на плашку — выталкиваем вбок ещё раз */
      if (p.y < box.b && p.y + p.h > box.t) {
        if (p.side < 0) p.x = Math.min(p.x, box.l - p.w);
        else p.x = Math.max(p.x, box.r);
      }
    });
    return P;
  }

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
    /* Вступление: плитки не улетают, а обтекают колонку текста — уходят в поля слева и справа от неё,
       сохраняя порядок по горизонтали и свою высоту на экране, и становятся мельче (могут чуть наезжать
       друг на друга). Если полей почти нет (узкий экран) — разлетаются, как у историй. */
    var around = null;
    if (!best || best.s.node === introNode) {
      var is = sheets.filter(function (s) { return s.text; })[0];
      if (is) {
        var a = is.text[0].getBoundingClientRect(), b = is.text[1].getBoundingClientRect();
        var box = { l: Math.min(a.left, b.left) - FLOW_PAD, r: Math.max(a.right, b.right) + FLOW_PAD,
          t: a.top - FLOW_PAD, b: b.bottom + FLOW_PAD };
        if (Math.min(box.l, W - box.r) - EDGE >= FLOW_MIN_BAND &&
          box.b > -FLOW_REACH && box.t < H + FLOW_REACH) around = flowAround(W, H, box);
      }
    }
    items.forEach(function (it, idx) {
      var c = it.home;
      if (!c) return;
      var x = c.x, y = c.y, w = c.w, fade = 1;
      if (around) {
        x = around[idx].x; y = around[idx].y; w = around[idx].w;
      } else if (t > 0) {
        var tx, ty, tw;
        if (best && best.s.video && it.node === best.s.node) {
          /* история с видео: её плитка вырастает до ролика по центру экрана */
          var vr = videoRect(W, H);
          tw = vr.w;
          tx = vr.x;
          ty = vr.y + (vr.h - tw / it.ratio) / 2;
          /* выросшая плитка гаснет, и на её месте проявляется ролик */
          fade = 1 - clamp01((t - 0.8) / 0.17);
        } else if (best && it.node === best.s.node && !narrow.matches && it.node !== introNode) {
          /* миниатюра выбранной: слева от окна, держится у верха экрана, пока окно на экране */
          tw = Math.min(260, side - 2 * EDGE);
          var th = tw / it.ratio;
          tx = side - EDGE - tw;
          ty = Math.max(EDGE, Math.min(best.r.top + 72, best.r.bottom - th - EDGE));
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
      st.opacity = fade < 1 ? fade.toFixed(3) : "";
      it.el.classList.toggle("is-current", !!best && t > 0.5 && it.node === best.s.node);
    });
    if (bt > 0.02) hover(null);
    showVideo(best && best.s.video && bt > 0.97 ? best.s : null, W, H);
    document.body.style.setProperty("--sheet", sw + "px");
    document.body.style.setProperty("--text", Math.min(TEXT, sw - 48) + "px");
  }

  /* ---------- Ролик ----------
     Плитка истории с видео вырастает до ролика 16:9 по центру экрана; когда выросла совсем, поверх неё
     появляется сам ролик (YouTube). Прокрутка дальше или назад — ролик убирается (и останавливается),
     плитка сжимается обратно в облако. */
  /* ролик — 66% наибольшего, что влезает в экран (по ширине и высоте), и не шире VIDEO_MAX */
  var VIDEO_MAX = 845;
  var VIDEO_SHARE = 0.66;
  var videoBox = h("div", "reader__video");
  document.body.appendChild(videoBox);
  /* под роликом — описание истории из Notion (поле «О чём история»), белым по чёрному */
  var caption = h("p", "reader__caption");
  document.body.appendChild(caption);
  var videoNow = null;

  function videoRect(W, H) {
    var w = Math.min(VIDEO_MAX, (W - 2 * EDGE) * VIDEO_SHARE, (H - 2 * EDGE) * 16 / 9 * VIDEO_SHARE), hh = w * 9 / 16;
    return { x: (W - w) / 2, y: (H - hh) / 2, w: w, h: hh };
  }

  function showVideo(sheet, W, H) {
    var id = sheet && sheet.video;
    if (id) {
      var r = videoRect(W, H);
      videoBox.style.left = r.x + "px";
      videoBox.style.top = r.y + "px";
      videoBox.style.width = r.w + "px";
      videoBox.style.height = r.h + "px";
      /* описание — той же колонкой, что текст в историях: место и длина строки как в окне истории */
      var column = Math.min(TEXT, sheetWidth(W) - 48);
      caption.style.left = (W - column) / 2 + "px";
      caption.style.top = (r.y + r.h + 24) + "px";
      caption.style.width = Math.min(STORY_LINE, column) + "px";
    }
    if (id === videoNow) return;
    videoNow = id;
    videoBox.textContent = "";
    videoBox.classList.toggle("is-shown", !!id);
    caption.classList.toggle("is-shown", !!id);
    if (!id) return;
    caption.textContent = sheet.node.story.about || "";
    var iframe = document.createElement("iframe");
    iframe.src = "https://www.youtube-nocookie.com/embed/" + id + "?autoplay=1&rel=0&playsinline=1";
    iframe.title = "Видео к истории";
    iframe.allow = "autoplay; fullscreen; picture-in-picture";
    iframe.allowFullscreen = true;
    videoBox.appendChild(iframe);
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
    var over = event.target.closest && event.target.closest(".reader__sheet, .reader__video, .reader__caption, .tune");
    if (!cloudShown() || over) { hover(null); return; }
    hover(nearest(event.clientX, event.clientY), event.clientX, event.clientY);
  }, { passive: true });
  document.documentElement.addEventListener("pointerleave", function () { hover(null); });

  /* Нажатия разбирает v4 сам (в фазе перехвата, до core): по плиткам и по облаку — открыть
     наведённую историю; по окну истории — ничего. */
  document.addEventListener("click", function (event) {
    if (event.target.closest(".reader__sheet, .reader__video, .reader__caption, .net-theatre, .tune")) return;
    event.stopPropagation();
    event.preventDefault();
    /* открыта история или ролик: нажатие на чёрное поле вокруг закрывает ленту (крестика нет) */
    if (!cloudShown()) { closeReader(); return; }
    var it = nearest(event.clientX, event.clientY);
    if (it && it.node) open(it.node);
  }, true);

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && !document.querySelector(".net-theatre")) closeReader();
  });

  /* ---------- Бегунки «насыщенность», «контраст» и баланс красного, зелёного, синего ----------
     Середина — картинки как есть, края — от 0 до двойного значения (контраст — от 0,5 до 1,5,
     каналы цвета — от 0,5 до 1,5: множитель канала, чёрное остаётся чёрным).
     Каналы — через SVG-фильтр (в CSS отдельного фильтра на канал нет); пока все три в середине,
     фильтр не подключается.
     Мягче контраст здесь — через brightness, а не contrast(<1): так чёрное поле вокруг экрана
     остаётся чёрным и не проступает серыми прямоугольниками. Значения помнятся в браузере,
     двойной клик по бегунку возвращает середину. */
  var tune = h("div", "tune");
  function slider(label, key) {
    var row = tune.appendChild(h("label", "tune__row"));
    row.appendChild(h("span", "tune__label", label));
    var range = row.appendChild(h("input", "tune__range"));
    range.type = "range"; range.min = "0"; range.max = "100"; range.step = "1";
    range.value = localStorage.getItem(key) || "50";
    range.addEventListener("input", function () {
      applyTune();
      try { localStorage.setItem(key, range.value); } catch (e) {}
    });
    range.addEventListener("dblclick", function () { range.value = "50"; range.dispatchEvent(new Event("input")); });
    return range;
  }
  var satRange = slider("Насыщенность", "tilesv4-saturate");
  var conRange = slider("Контраст", "tilesv4-contrast");
  var rRange = slider("Красный", "tilesv4-red");
  var gRange = slider("Зелёный", "tilesv4-green");
  var bRange = slider("Синий", "tilesv4-blue");
  document.body.appendChild(tune);
  var NS = "http://www.w3.org/2000/svg";
  var svg = document.createElementNS(NS, "svg");
  svg.setAttribute("width", "0"); svg.setAttribute("height", "0");
  svg.setAttribute("aria-hidden", "true");
  svg.style.position = "absolute";
  var filt = svg.appendChild(document.createElementNS(NS, "filter"));
  filt.id = "tune-rgb";
  filt.setAttribute("color-interpolation-filters", "sRGB");
  var matrix = filt.appendChild(document.createElementNS(NS, "feColorMatrix"));
  matrix.setAttribute("type", "matrix");
  document.body.appendChild(svg);
  function applyTune() {
    var v = satRange.value / 50;                    /* 0..2 */
    var c = 1 + 0.5 * (conRange.value / 50 - 1);    /* 0.5..1.5 */
    var ch = [rRange, gRange, bRange].map(function (r) { return 1 + 0.5 * (r.value / 50 - 1); });
    var rgb = ch.some(function (k) { return k !== 1; });
    matrix.setAttribute("values",
      ch[0].toFixed(2) + " 0 0 0 0  0 " + ch[1].toFixed(2) + " 0 0 0  0 0 " + ch[2].toFixed(2) + " 0 0  0 0 0 1 0");
    grid.style.setProperty("--tune",
      "saturate(" + v.toFixed(2) + ") contrast(" + Math.max(1, c).toFixed(2) + ") brightness(" + Math.min(1, c).toFixed(2) + ")" +
      (rgb ? " url(#tune-rgb)" : ""));
  }
  applyTune();

  core.start(layout);
  startRibbon();
  frame();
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
