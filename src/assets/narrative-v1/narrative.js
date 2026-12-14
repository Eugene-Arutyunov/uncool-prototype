/*
  Прототип «Нарратив v1». Страница /narrativev1/. Сделан из /tilesv4/ (assets/tiles-v4/tiles.js).
  Отличия от v4:
  — истории в ленте идут в каноническом порядке, по годам (а не случайно); после выбранной — следующие
    по годам, затем непрочитанные более ранние; уже прочитанное не повторяется;
  — летающие плитки догоняют прокрутку с задержкой ~0,9 с (narrative.css), текст и окна — без задержки;
  — масштаб в пределах 5–10%, как удаление вдаль: разлетаясь, плитки чуть уменьшаются (FLY_SCALE);
    поднимаясь снизу на свой экран, приходят чуть крупнее и уменьшаются до своего размера (RISE_SCALE);
  — слои: новый экран всегда ближе к зрителю. Въезжающее снизу окно истории ложится поверх плиток,
    а когда история дочитана, возвращающиеся плитки ложатся поверх её белого нижнего края (класс
    is-tiles-front на body);
  — значка-вступления в центре облака нет. Начало страницы: 1) текст «30 историй Яндекса» и звёздное небо —
    один обычный слой в потоке (.intro, два экрана), звёзды обступают текст и просто уезжают при прокрутке;
    2) на втором экране, среди звёзд, — артефакты (не истории): эволюция логотипа, «Народные сайты»,
    «Первая реклама». Они ведут себя, как описал Женя: вне потока, догоняют прокрутку с задержкой,
    уходя вверх — чуть уменьшаются (удаляются), снизу — чуть крупнее; ролик играет прямо в артефакте;
    3) облако плиток (истории до EARLY_YEAR включительно) наезжает поверх. Артефактов нет ни в облаке,
    ни в ленте. Дальше лента историй;
  — стрелок вниз нет;
  — сверху интерфейс yandex.ru/company в тёмной теме (шапка, «‹ О компании»), разметка — в index.njk.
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

  /* окошка с логотипом в облаке нет: логотип — артефакт «эволюция логотипа» на втором экране */

  /* ---------- Облако ---------- */

  /* в облаке — только истории до этого года включительно (и логотип); остальные плитки ждут под
     экраном и появляются только миниатюрой у своей истории */
  var EARLY_YEAR = 2009;
  /* артефакты — не истории: живут на втором экране, в облако и ленту не попадают */
  var ARTIFACT_STORIES = ["Народные сайты", "Первая реклама"];
  items.forEach(function (it) {
    it.artifact = !!it.node && ARTIFACT_STORIES.indexOf(it.node.label) >= 0;
    it.late = !!it.node && (it.node.year > EARLY_YEAR || it.artifact);
  });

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
  var SWAP = [["ШАД", "Народные сайты"], ["Кинопоиск", "Навигатор"]];
  /* Промежутки небольшие; плитки могут слегка наезжать друг на друга — не больше чем на OVERLAP px.
     Если не помещаются и так, все плитки чуть уменьшаются. */
  var OVERLAP = 12;
  var EDGE = 24;
  /* сверху облако не заходит под шапку сайта */
  var TOP = 84;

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
    var big = items.map(function (it) { return { it: it, r: rnd() }; })
      .sort(function (a, b) { return a.r - b.r; }).slice(0, BIG_COUNT).map(function (x) { return x.it; });
    items.forEach(function (it, i) {
      var isBig = big.indexOf(it) >= 0;
      it.layer = isBig ? i % 2 : layers[i];
      it.k = Math.pow((0.75 + rnd() * 0.6) * LAYER_SCALE[it.layer] * (isBig ? BIG_SCALE : 1), SPREAD);
    });
    /* по просьбе: пары из SWAP меняются местами и размерами — «Народные сайты» и «Навигатор» крупнее */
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
    order.forEach(function (it) {
      var w = base * it.k * Math.sqrt(it.ratio), hh = base * it.k / Math.sqrt(it.ratio);
      var best = null, bestScore = -Infinity;
      for (var t = 0; t < tries; t++) {
        var r = {
          x: EDGE + rnd() * Math.max(0, W - 2 * EDGE - w),
          y: TOP + rnd() * Math.max(0, H - TOP - EDGE - hh),
          w: w, h: hh,
        };
        var score = Infinity;
        for (var i = 0; i < placed.length; i++) {
          score = Math.min(score, distance(r, placed[i].r));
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
    /* размер плиток — как если бы в облаке были все: плитки те же, просто их меньше */
    var order = items.filter(function (it) { return !it.late; }).sort(function (a, b) { return b.k - a.k; });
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
    /* поздние — под нижним краем экрана, вразброс по ширине */
    var rnd = random(5);
    items.forEach(function (it) {
      if (!it.late) return;
      var w = base * it.k * Math.sqrt(it.ratio), hh = base * it.k / Math.sqrt(it.ratio);
      result.placed.push({ it: it, r: { x: EDGE + rnd() * Math.max(0, W - 2 * EDGE - w), y: H + 80, w: w, h: hh } });
    });
    return result.placed;
  }

  /* ---------- Чтение: лента по прокрутке страницы ----------
     В ленте по очереди: экран облака (пустой промежуток, сквозь него видно плитки), окно истории,
     снова экран облака и так далее. Плитки лежат в фиксированном слое под лентой. */

  /* окно истории: наибольшая ширина, колонка текста внутри (поля по бокам — под будущие элементы),
     наименьшее место слева под миниатюру, px */
  var SHEET = 1100;
  var TEXT = 640;
  /* длина строки текста в истории — как max-width в story.css */
  var STORY_LINE = 520;
  var SIDE_MIN = 180;
  /* высота экрана облака между историями — больше окна, чтобы облако успевало собраться целиком */
  var GAP_VH = 140;
  /* во сколько раз уменьшается плитка, улетая за край (удаляется), и во сколько раз она крупнее,
     пока ещё внизу, под своим экраном (ближе к зрителю) */
  var FLY_SCALE = 0.93;
  var RISE_SCALE = 1.07;

  var reader = h("div", "reader");
  reader.setAttribute("aria-label", "Истории");
  document.body.appendChild(reader);

  var sheets = [];   /* окна историй в ленте: {node, el} */
  var queue = [];    /* истории, которые ещё не показывались, по годам */

  /* канонический порядок: по году, при равном — по названию */
  function chrono(list) {
    return list.slice().sort(function (a, b) {
      return (a.year - b.year) || String(a.label).localeCompare(String(b.label), "ru");
    });
  }

  function sheetWidth(W) { return narrow.matches ? W : Math.min(SHEET, W - 2 * SIDE_MIN); }

  /* Первый экран: текст о проекте по центру.
     Заголовок — на 10 колонок 12-колоночной сетки (поля EDGE, промежутки GUTTER): кегль подбирается
     так, чтобы строка заняла всю эту ширину (fitTitle). Абзац — пока заглушка. */
  var GUTTER = 24;
  var HERO_TEXT = "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat. Duis aute irure dolor in reprehenderit in voluptate velit esse cillum dolore eu fugiat nulla pariatur.";
  var heroTitle = null, firstGap = null;

  /* Первые два экрана — обычный блок в потоке перед лентой (.intro): текст и звёзды просто прокручиваются.
     Он лежит под облаком (z-index ниже сетки плиток), облако наезжает на него снизу. */
  var intro = h("section", "intro");
  var heroBox = intro.appendChild(h("div", "intro__hero")).appendChild(h("div", "reader__hero-box"));
  heroTitle = heroBox.appendChild(h("h1", "reader__hero-title", "30 историй Яндекса"));
  heroBox.appendChild(h("p", "reader__hero-text", HERO_TEXT));
  document.body.insertBefore(intro, reader);

  /* Звёздное небо: STAR_COUNT квадратиков 1–4 px — белые, жёлтые и фиолетовые, места с постоянным зерном,
     на оба экрана; на первом обступают текст (в прямоугольник текста не попадают). Мерцают слегка. */
  var STAR_COUNT = 50;
  var STAR_COLORS = ["#ffffff", "#ffd84d", "#a98bff"];
  (function () {
    var rnd = random(23);
    for (var i = 0; i < STAR_COUNT; i++) {
      var x, y, guard = 0;
      do {
        x = 2 + rnd() * 96;
        /* доля высоты блока (два экрана): первая треть звёзд — на первом экране вокруг текста */
        y = i < 16 ? 4 + rnd() * 44 : 50 + rnd() * 48;
      } while (y < 50 && x > 8 && x < 92 && y > 14 && y < 36 && guard++ < 50);
      var star = intro.appendChild(h("span", "star"));
      var size = 1 + Math.floor(Math.pow(rnd(), 2.2) * 4);
      var color = STAR_COLORS[Math.floor(rnd() * STAR_COLORS.length)];
      star.style.cssText = "left:" + x.toFixed(2) + "%;top:" + y.toFixed(2) + "%;width:" + size +
        "px;height:" + size + "px;background:" + color + ";color:" + color + ";--blink:" + (2 + rnd() * 4).toFixed(1) +
        "s;--delay:" + (-rnd() * 6).toFixed(1) + "s";
    }
  })();

  /* ---------- Артефакты второго экрана ----------
     Не в потоке: отдельный неподвижный слой (.artifacts) между звёздами и облаком. Место каждого задано
     на втором экране (x и ширина — доли ширины окна, y — доля высоты экрана, depth — во сколько быстрее
     или медленнее прокрутки он едет: чуть разная скорость даёт параллакс). Положение считает frame():
     с задержкой ~0,9 с (transition в narrative.css), масштаб — от положения на экране: внизу ×1,04,
     вверху ×0,96 (удаляется). Без белой подложки. */
  var ART_SCALE = 0.04;
  var artifactsLayer = h("div", "artifacts");
  document.body.insertBefore(artifactsLayer, reader);
  var artifacts = [];

  function storyNode(label) { return core.stories.filter(function (n) { return n.label === label; })[0]; }

  function addArtifact(spec) {
    var el = artifactsLayer.appendChild(h(spec.tag || "div", "artifact " + spec.className));
    el.setAttribute("aria-label", spec.label);
    var a = { el: el, x: spec.x, y: spec.y, w: spec.w, maxW: spec.maxW, ratio: spec.ratio, depth: spec.depth };
    artifacts.push(a);
    return a;
  }

  /* эволюция логотипа — холст с перетеканием (logo-morph.js) */
  (function () {
    var a = addArtifact({ className: "artifact_logo", label: "Эволюция логотипа Яндекса", x: 0.07, y: 0.22, w: 0.36, maxW: 560, ratio: 1000 / 562, depth: 0.94 });
    var canvas = a.el.appendChild(h("canvas", "artifact__canvas"));
    canvas.width = 640; canvas.height = 360;
    a.el.appendChild(h("span", "artifact__label", "Эволюция логотипа"));
    if (window.LogoMorph) window.LogoMorph(canvas, "/assets/narrative-v1/logo-morph/");
  })();

  /* «Народные сайты» и «Первая реклама» — картинки их плиток; у рекламы по нажатию играет ролик */
  [
    { label: "Народные сайты", x: 0.62, y: 0.1, w: 0.2, maxW: 300, depth: 1.06 },
    { label: "Первая реклама", x: 0.47, y: 0.58, w: 0.25, maxW: 380, depth: 1 },
  ].forEach(function (spec) {
    var node = storyNode(spec.label);
    if (!node) return;
    var screenEl = node.el.querySelector(".tile__screen");
    var a = addArtifact({ tag: node.story.video ? "button" : "div", className: "artifact_tile", label: spec.label + ", " + node.year,
      x: spec.x, y: spec.y, w: spec.w, maxW: spec.maxW, ratio: node.ratio, depth: spec.depth });
    var screenCopy = a.el.appendChild(screenEl.cloneNode(true));
    screenCopy.querySelectorAll(".tile__label").forEach(function (l) { l.remove(); });
    a.el.appendChild(h("span", "artifact__label", spec.label + ", " + node.year));
    if (node.story.video) {
      a.el.type = "button";
      a.el.classList.add("artifact_video");
      a.el.addEventListener("click", function () {
        if (a.el.classList.contains("is-playing")) return;
        a.el.classList.add("is-playing");
        var frameEl = h("iframe", "artifact__video");
        frameEl.src = "https://www.youtube-nocookie.com/embed/" + node.story.video + "?autoplay=1&rel=0&playsinline=1";
        frameEl.title = spec.label;
        frameEl.allow = "autoplay; fullscreen; picture-in-picture";
        frameEl.allowFullscreen = true;
        screenCopy.appendChild(frameEl);
      });
    }
  });

  function placeArtifacts(W, H, introTop) {
    artifacts.forEach(function (a) {
      var w = Math.min(a.maxW, a.w * W);
      var hh = w / a.ratio;
      /* второй экран начинается на высоте экрана ниже начала .intro */
      var docY = H + a.y * H;
      var y = introTop * a.depth + docY;
      var mid = (y + hh / 2) / H;
      var k = 1 + ART_SCALE * Math.max(-1, Math.min(1, (mid - 0.5) * 2));
      a.el.style.width = w.toFixed(1) + "px";
      a.el.style.transform = "translate3d(" + (a.x * W).toFixed(1) + "px," + y.toFixed(1) + "px,0) scale(" + k.toFixed(4) + ")";
      /* совсем ушедший вверх ролик останавливаем */
      if (y + hh < -H && a.el.classList.contains("is-playing")) {
        a.el.classList.remove("is-playing");
        var f = a.el.querySelector(".artifact__video");
        if (f) f.remove();
      }
    });
  }


  function fitTitle() {
    if (!heroTitle) return;
    var W = document.documentElement.clientWidth;
    var col = (W - 2 * EDGE - 11 * GUTTER) / 12;
    var span = 10 * col + 9 * GUTTER;
    heroTitle.style.width = span.toFixed(1) + "px";
    /* ширина строки при кегле 100 px → нужный кегль */
    heroTitle.style.fontSize = "100px";
    var probe = document.createRange();
    probe.selectNodeContents(heroTitle);
    var k = span / probe.getBoundingClientRect().width;
    heroTitle.style.fontSize = (100 * k * 0.995).toFixed(1) + "px";
  }

  /* экран облака: пустой, сквозь него видно плитки */
  function gap(first) {
    return h("div", first ? "reader__gap reader__gap_first" : "reader__gap");
  }

  function addSheet(node) {
    /* у истории с видео вместо окна с текстом — пустое место в ленте: её плитка сама вырастает в ролик */
    var video = node.story.video;
    var el = h(video ? "div" : "article", video ? "reader__sheet reader__sheet_video" : "reader__sheet");
    el.dataset.story = node.label + ", " + node.year;
    if (!video) el.appendChild(core.render(node));
    reader.appendChild(el);
    reader.appendChild(gap(false));
    sheets.push({ node: node, el: el, video: video || null });
    queue = queue.filter(function (n) { return n !== node; });
  }

  /* Лента готова с самого начала: первый экран с текстом, второй — облако, за ним истории по годам,
     так что листать можно и без нажатия. */
  function startRibbon() {
    reader.textContent = "";
    sheets = [];
    firstGap = reader.appendChild(gap(true));
    fitTitle();
    queue = chrono(core.stories).filter(function (n) { return ARTIFACT_STORIES.indexOf(n.label) < 0; });
    document.body.classList.add("is-reading");
    more();
  }

  /* Нажатие на историю: всё, что в ленте ниже открытого экрана облака, убирается, следующей встаёт
     выбранная, за ней — очередь по годам. Страница едет к выбранной. */
  function open(node) {
    var keep = 0;
    sheets.forEach(function (s, i) { if (s.el.getBoundingClientRect().bottom < window.innerHeight / 2) keep = i + 1; });
    sheets.splice(keep).forEach(function (s) {
      var next = s.el.nextSibling;
      s.el.remove();
      if (next) next.remove();
    });
    /* дальше — по годам от выбранной; потом непрочитанные более ранние; прочитанное не повторяется */
    var read = sheets.map(function (s) { return s.node; });
    var rest = chrono(core.stories).filter(function (n) { return n !== node && read.indexOf(n) < 0 && ARTIFACT_STORIES.indexOf(n.label) < 0; });
    var at = rest.filter(function (n) { return n.year < node.year || (n.year === node.year && String(n.label).localeCompare(String(node.label), "ru") < 0); }).length;
    queue = rest.slice(at).concat(rest.slice(0, at));
    addSheet(node);
    more();
    frame();
    var top = sheets[sheets.length - 1].el.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: top - window.innerHeight * 0.08, behavior: still.matches ? "auto" : "smooth" });
  }

  /* закрыть: к облаку (второй экран); лента собирается заново */
  function closeReader() {
    window.scrollTo({ top: firstGap ? firstGap.getBoundingClientRect().top + window.scrollY : 0, behavior: "auto" });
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
  var lift = 0;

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
    /* окно истории, которое ещё въезжает снизу, — новее облака и лежит поверх плиток; в остальное время
       плитки поверх окон: возвращаясь, они наезжают на белый нижний край дочитанной истории */
    var entering = sheets.some(function (s) {
      var r = s.el.getBoundingClientRect();
      return r.top > 0 && r.top < H;
    });
    document.body.classList.toggle("is-tiles-front", !entering);
    var t = ease(bt);
    var sw = sheetWidth(W);
    var side = (W - sw) / 2;
    /* Облако — третий экран: пока до него не докрутили, плитки ниже на столько, сколько осталось
       (меряем само место в ленте: 100vh и innerHeight бывают разными). Первые два экрана — слои под
       облаком: небо въезжает поверх текста, облако — поверх неба; нижний слой чуть уменьшается и темнеет. */
    var gapTop = firstGap ? firstGap.getBoundingClientRect().top : 0;
    lift = Math.max(0, gapTop);
    placeArtifacts(W, H, intro.getBoundingClientRect().top);
    items.forEach(function (it) {
      var c = it.home;
      if (!c) return;
      var x = c.x, y = c.y, w = c.w, fade = 1;
      if (t > 0) {
        var tx, ty, tw;
        if (best && best.s.video && it.node === best.s.node) {
          /* история с видео: её плитка вырастает до ролика по центру экрана */
          var vr = videoRect(W, H);
          tw = vr.w;
          tx = vr.x;
          ty = vr.y + (vr.h - tw / it.ratio) / 2;
          /* выросшая плитка гаснет, и на её месте проявляется ролик */
          fade = 1 - clamp01((t - 0.8) / 0.17);
        } else if (best && it.node === best.s.node && !narrow.matches) {
          /* миниатюра выбранной: слева от окна, держится у верха экрана, пока окно на экране */
          tw = Math.min(260, side - 2 * EDGE);
          var th = tw / it.ratio;
          tx = side - EDGE - tw;
          ty = Math.max(EDGE, Math.min(best.r.top + 72, best.r.bottom - th - EDGE));
        } else {
          /* остальные разлетаются: в ту сторону, где ближе край, и за него — и чуть растут, как будто
             пролетаем мимо них */
          var left = c.x + c.w / 2 < W / 2;
          tw = c.w * FLY_SCALE;
          tx = left ? -c.w - 60 - (W / 2 - c.x) * 0.3 : W + 60 + (c.x + c.w - W / 2) * 0.3;
          ty = c.y + (c.y + c.h / 2 - H / 2) * 0.4;
        }
        x = lerp(c.x, tx, t); y = lerp(c.y, ty, t); w = lerp(c.w, tw, t);
      }
      /* пока облако поднимается на свой экран, плитки чуть крупнее — подходят из глубины к своему месту */
      if (lift > 0) {
        var grow = 1 + (RISE_SCALE - 1) * clamp01(lift / H);
        x -= w * (grow - 1) / 2;
        w *= grow;
      }
      y += lift;
      /* поздние плитки видно, только пока они — миниатюра читаемой истории */
      if (it.late) fade = best && it.node === best.s.node ? Math.min(fade, t) : 0;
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
    fitTitle();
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
      if (!c || it.late) return;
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
      /* плитка-вступление всегда стоит фронтально */
      if (on && depth && it !== target) {
        /* цель правее — плитка поворачивается вправо; цель ниже — наклоняется вниз */
        ry = Math.atan((target.cx - it.cx) / depth) * deg;
        rx = -Math.atan((target.cy - it.cy) / depth) * deg;
      }
      it.el.style.setProperty("--rx", rx.toFixed(2) + "deg");
      it.el.style.setProperty("--ry", ry.toFixed(2) + "deg");
    });
  }

  /* облако на экране: истории не открыты и второй экран докручен */
  function cloudShown() { return reading.t <= 0.02 && lift < 2; }

  window.addEventListener("pointermove", function (event) {
    if (!still.matches) {
      grid.style.setProperty("--mx", ((event.clientX / window.innerWidth) * 2 - 1).toFixed(3));
      grid.style.setProperty("--my", ((event.clientY / window.innerHeight) * 2 - 1).toFixed(3));
    }
    /* над окном истории или кнопкой — не облако */
    var over = event.target.closest && event.target.closest(".reader__sheet, .reader__video, .reader__caption, .header, .narrative-crumbs, .artifact");
    if (!cloudShown() || over) { hover(null); return; }
    hover(nearest(event.clientX, event.clientY), event.clientX, event.clientY);
  }, { passive: true });
  document.documentElement.addEventListener("pointerleave", function () { hover(null); });

  /* Нажатия разбирает v4 сам (в фазе перехвата, до core): по плиткам и по облаку — открыть
     наведённую историю; по окну истории — ничего. */
  document.addEventListener("click", function (event) {
    if (event.target.closest(".reader__sheet, .reader__video, .reader__caption, .net-theatre, .header, .narrative-crumbs, .artifact")) return;
    event.stopPropagation();
    event.preventDefault();
    /* первый экран: нажатия ничего не делают */
    if (lift >= 2) return;
    /* открыта история или ролик: нажатие на чёрное поле вокруг закрывает ленту (крестика нет) */
    if (!cloudShown()) { closeReader(); return; }
    var it = nearest(event.clientX, event.clientY);
    if (it && it.node) open(it.node);
  }, true);

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && !document.querySelector(".net-theatre")) closeReader();
  });

  /* ---------- Модульная сетка: 12 колонок поверх страницы ----------
     Только показывает сетку, на раскладку не влияет. Поля по краям — EDGE (24 px), промежуток между
     колонками — 24 px. Клавиша G прячет и показывает её; выбор помнится в браузере. */
  var GRID_KEY = "narrativev1-grid";
  var columns = h("div", "grid12");
  columns.setAttribute("aria-hidden", "true");
  for (var col = 0; col < 12; col++) columns.appendChild(h("span", "grid12__col"));
  document.body.appendChild(columns);
  columns.hidden = localStorage.getItem(GRID_KEY) === "off";
  document.addEventListener("keydown", function (event) {
    if (event.key !== "g" && event.key !== "G" && event.key !== "п" && event.key !== "П") return;
    if (event.metaKey || event.ctrlKey || event.altKey || /INPUT|TEXTAREA/.test(event.target.tagName)) return;
    columns.hidden = !columns.hidden;
    try { localStorage.setItem(GRID_KEY, columns.hidden ? "off" : "on"); } catch (e) {}
  });

  /* лента (и первый экран) — до первой раскладки облака: иначе плитки в первом кадре встают на второй
     экран без поправки на первый и потом съезжают вниз */
  startRibbon();
  core.start(layout);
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
