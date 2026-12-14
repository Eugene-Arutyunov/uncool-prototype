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
  — значка-вступления в центре облака нет. Начало страницы — обычный блок в потоке (.intro): текст
    «30 историй Яндекса» и под абзацем звёздное небо высотой в экран; всё просто уезжает при прокрутке.
    Дальше лента и облака по десятилетиям: сначала облако историй до 2009 года включительно, после
    последней из них снизу наезжает облако 2010–2019, затем облако с 2020 года (ERA_*). У плиток
    2010-х и 2020-х нет свечения — картинки без него лежат в narrative-v1/plain/;
  — в облаке среди плиток — анимированные артефакты: эволюция логотипа (холст с перетеканием логотипов,
    logo-morph.js, вместо картинки «Яndex»), «Первая реклама» (время от времени помехи, как на старом
    телевизоре) и «Народные сайты» (narod.ru в старом компьютере). Окна с текстом у них нет: реклама
    в ленте вырастает в ролик YouTube, логотип и Народ — на весь экран (FULL);
  — в конце первой истории — две картинки со ссылками-вопросами на «Имя «Яндекс»» и «Библию» (STORY_LINKS);
  — плитки разлетаются в стороны только при появлении первой истории; в остальное время облако лежит
    в экранах облака ленты и просто прокручивается вместе с ними;
  — после первой истории справа выезжает стопка из пяти плиток и раскладывается по дуге (arcState);
  — любая плитка на экране нажимается в любой момент и открывает свою историю (hit);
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

  /* Окошко с логотипом — эволюция логотипа: вместо картинки холст, на котором логотипы перетекают друг
     в друга (logo-morph.js). Не история: нажатие ничего не открывает. Поля расстояний для перетекания
     считаются пару секунд — начинаем сразу после загрузки страницы. */
  var LOGO_RATIO = 640 / 360;
  /* для ленты логотип — как история без текста: открывается на весь экран */
  var logoNode = { id: "logo-evolution", label: "Эволюция логотипа", year: 1997, story: {}, full: true };
  var stories = core.stories.concat([logoNode]);
  var logoCanvas = h("canvas", "tile__canvas");
  logoCanvas.width = 640; logoCanvas.height = 360;
  (function () {
    var el = h("div", "tile tile_logo tile_morph");
    el.setAttribute("role", "img");
    el.setAttribute("aria-label", "Эволюция логотипа Яндекса");
    var screen = el.appendChild(h("span", "tile__screen"));
    screen.appendChild(logoCanvas);
    screen.style.aspectRatio = LOGO_RATIO.toFixed(4);
    screen.appendChild(h("span", "tile__label", "Эволюция логотипа"));
    items.push({ node: logoNode, el: el, ratio: LOGO_RATIO });
  })();
  window.addEventListener("load", function () {
    setTimeout(function () { if (window.LogoMorph) window.LogoMorph(logoCanvas, "/assets/narrative-v1/logo-morph/"); }, 300);
  });

  /* «Народные сайты» в нарративе — narod.ru на экране старого компьютера (картинка со свечением, как
     у остальных плиток; геометрия «экрана» — как в core.js: поле 15% вокруг не входит в размер плитки) */
  function setTileImage(it, src, w, hh) {
    var pad = Math.min(w, hh) * 0.15 / 1.3, sw = w - 2 * pad, sh = hh - 2 * pad;
    var img = it.el.querySelector(".tile__image");
    img.src = src;
    img.style.width = (w / sw * 100).toFixed(3) + "%";
    img.style.height = (hh / sh * 100).toFixed(3) + "%";
    img.style.left = (-pad / sw * 100).toFixed(3) + "%";
    img.style.top = (-pad / sh * 100).toFixed(3) + "%";
    it.ratio = it.node.ratio = sw / sh;
    it.el.querySelector(".tile__screen").style.aspectRatio = it.ratio.toFixed(4);
  }
  items.forEach(function (it) {
    if (it.node && it.node.label === "Народные сайты") {
      setTileImage(it, "/assets/tiles/narodnye-sayty.jpg", 900, 757);
      it.node.full = true;
    }
  });

  /* ---------- Десятилетия ----------
     0 — до 2009 года включительно (и логотип), 1 — 2010–2019, 2 — с 2020 года. У каждого своё облако. */
  function eraOf(node) { return node.year <= 2009 ? 0 : node.year <= 2019 ? 1 : 2; }
  var ERAS = 3;
  items.forEach(function (it) { it.era = eraOf(it.node); });

  /* У плиток 2010-х и 2020-х нет свечения: картинка без поля вокруг экрана (размеры — px) */
  var PLAIN = {"muzyka":[900,533],"taksi":[598,900],"navigator":[900,507],"e-zhivoy-transport":[900,499],"kinopoisk":[900,507],"meteum":[900,439],"stantsiya":[900,600],"zapravki":[900,506],"rovery":[900,599],"lavka-foto":[900,600],"bespilotniki":[900,507],"pandemiya":[900,599],"random-coffee-mug":[844,584],"narodnaya-karta-bubble":[576,360],"brauzer-logo":[758,473],"toloka":[758,474],"alisa-privet":[734,556],"eda-menyu":[480,412],"samokat-3d":[753,471]};
  items.forEach(function (it) {
    if (!it.era) return;
    var img = it.el.querySelector(".tile__image");
    var slug = img && (img.getAttribute("src") || "").split("/").pop().replace(/\.\w+$/, "");
    var size = slug && PLAIN[slug];
    if (!size) return;
    img.src = "/assets/narrative-v1/plain/" + slug + ".jpg";
    img.style.width = img.style.height = "100%";
    img.style.left = img.style.top = "0";
    it.ratio = it.node.ratio = size[0] / size[1];
    it.el.querySelector(".tile__screen").style.aspectRatio = it.ratio.toFixed(4);
    it.el.classList.add("tile_plain");
  });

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
    /* новое десятилетие — ближе к зрителю: его плитки лежат поверх прежних */
    items.forEach(function (it) {
      it.el.dataset.layer = it.layer;
      it.z = 5 - it.layer + it.era * 10;
      it.el.style.zIndex = it.z;
    });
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
    var all = Math.sqrt(FILL * W * H / area);
    var placed = [];
    /* у каждого десятилетия своё облако; размер плиток — как если бы в облаке были все, только в почти
       пустом облаке (2020-е) плитки крупнее, но не больше чем в полтора раза */
    for (var era = 0; era < ERAS; era++) {
      var order = items.filter(function (it) { return it.era === era; }).sort(function (a, b) { return b.k - a.k; });
      if (!order.length) continue;
      var own = order.reduce(function (sum, it) { return sum + it.k * it.k; }, 0);
      var base = all * Math.max(1, Math.min(1.5, Math.sqrt(0.5 * area / own)));
      var result = null;
      for (var shrink = 0; shrink < 30; shrink++) {
        result = null;
        for (var seed = 1; seed <= SEEDS; seed++) {
          var p = attempt(order, base, seed + era * 100, GROWN_TRIES, W, H);
          if (!result || p.worst > result.worst) result = p;
        }
        if (result.worst >= -OVERLAP) break;
        base *= 0.97;
      }
      placed = placed.concat(result.placed);
    }
    return placed;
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

  var sheets = [];   /* окна историй в ленте: {node, el, video, full} */
  /* экраны облаков в ленте: eraGaps[e] — где поднимается облако десятилетия e */
  var eraGaps = [], lastEra = 0;
  /* экран после первой истории, где плитки проезжают дугой */
  var arcGap = null;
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

  /* Начало страницы — обычный блок в потоке перед лентой (.intro): текст и звёзды просто прокручиваются.
     Он лежит под облаком, облако наезжает на него снизу. */
  var intro = h("section", "intro");
  var heroBox = intro.appendChild(h("div", "intro__hero")).appendChild(h("div", "reader__hero-box"));
  heroTitle = heroBox.appendChild(h("h1", "reader__hero-title", "30 историй Яндекса"));
  var heroText = heroBox.appendChild(h("p", "reader__hero-text", HERO_TEXT));
  document.body.insertBefore(intro, reader);

  /* Звёздное небо: STAR_COUNT квадратиков 1–4 px — белые, жёлтые и фиолетовые, места с постоянным зерном.
     Небо — ровно экран высотой и начинается под абзацем (выше звёзд нет). Блок .intro вытягивается,
     чтобы небо уместилось. Мерцают слегка. */
  var STAR_COUNT = 50;
  var STAR_COLORS = ["#ffffff", "#ffd84d", "#a98bff"];
  var stars = [];
  (function () {
    var rnd = random(23);
    for (var i = 0; i < STAR_COUNT; i++) {
      var el = intro.appendChild(h("span", "star"));
      var size = 1 + Math.floor(Math.pow(rnd(), 2.2) * 4);
      var color = STAR_COLORS[Math.floor(rnd() * STAR_COLORS.length)];
      el.style.cssText = "width:" + size + "px;height:" + size + "px;background:" + color + ";color:" + color +
        ";--blink:" + (2 + rnd() * 4).toFixed(1) + "s;--delay:" + (-rnd() * 6).toFixed(1) + "s";
      stars.push({ el: el, x: 0.02 + rnd() * 0.96, y: 0.01 + rnd() * 0.98 });
    }
  })();

  function placeStars() {
    var W = document.documentElement.clientWidth, H = window.innerHeight;
    var base = intro.getBoundingClientRect().top;
    var top = heroText.getBoundingClientRect().bottom - base + 24;
    intro.style.height = Math.max(H, top + H).toFixed(0) + "px";
    stars.forEach(function (s) {
      var x = s.x * W, y = top + s.y * H;
      s.el.style.left = x.toFixed(1) + "px";
      s.el.style.top = y.toFixed(1) + "px";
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

  /* В конце первой истории — две картинки в две колонки, под каждой вопрос-ссылка на свою историю */
  var STORY_LINKS = {
    "Морфология и поиск": [
      { label: "Имя «Яндекс»", img: "/assets/narrative-v1/end/indexer.jpg", text: "А откуда взялся Яндекс?" },
      { label: "Библия", img: "/assets/narrative-v1/end/bibliya.jpg", text: "И причём тут Библия?" },
    ],
  };
  function storyLinks(node) {
    var links = STORY_LINKS[node.label];
    if (!links) return null;
    var box = h("nav", "story-next");
    links.forEach(function (l) {
      var target = stories.filter(function (n) { return n.label === l.label; })[0];
      if (!target) return;
      var a = box.appendChild(h("a", "story-next__item"));
      a.href = "#" + encodeURIComponent(target.id);
      var img = a.appendChild(h("img", "story-next__image"));
      img.src = l.img; img.alt = "";
      a.appendChild(h("span", "story-next__text", l.text));
      a.addEventListener("click", function (event) {
        event.preventDefault();
        open(target, node);
      });
    });
    return box;
  }

  /* экран облака: пустой, сквозь него видно плитки */
  function gap(first) {
    return h("div", first ? "reader__gap reader__gap_first" : "reader__gap");
  }

  function addSheet(node) {
    /* первая история нового десятилетия: экран облака перед ней — место, где поднимается его облако */
    var era = eraOf(node);
    if (era > lastEra) {
      var g = reader.lastChild;
      if (!g || eraGaps.indexOf(g) >= 0) g = reader.appendChild(gap(false));
      g.classList.add("reader__gap_era");
      eraGaps[era] = g;
      lastEra = era;
    }
    /* у истории с видео и у артефактов на весь экран вместо окна с текстом — пустое место в ленте:
       их плитка сама вырастает в ролик или на весь экран */
    var video = node.story.video, full = !video && !!node.full;
    var el = h(video || full ? "div" : "article", video || full ? "reader__sheet reader__sheet_video" : "reader__sheet");
    el.dataset.story = node.label + ", " + node.year;
    if (!video && !full) {
      el.appendChild(core.render(node));
      var links = storyLinks(node);
      if (links) el.appendChild(links);
    }
    reader.appendChild(el);
    var after = reader.appendChild(gap(false));
    /* после первой истории плитки не возвращаются в облако, а проезжают дугой (ARC_*) */
    if (!sheets.length) { after.classList.add("reader__gap_arc"); arcGap = after; }
    sheets.push({ node: node, el: el, video: video || null, full: full });
    queue = queue.filter(function (n) { return n !== node; });
  }

  /* Лента готова с самого начала: после первых экранов — облако, за ним истории и артефакты по годам,
     так что листать можно и без нажатия. */
  function startRibbon() {
    reader.textContent = "";
    sheets = [];
    arcGap = null;
    firstGap = reader.appendChild(gap(true));
    eraGaps = [firstGap];
    lastEra = 0;
    fitTitle();
    queue = chrono(stories);
    document.body.classList.add("is-reading");
    more();
  }

  /* Нажатие на историю: всё, что в ленте ниже открытого экрана облака, убирается, следующей встаёт
     выбранная, за ней — очередь по годам. Страница едет к выбранной. */
  function open(node, from) {
    /* история уже в ленте — просто к ней */
    var already = sheets.filter(function (s) { return s.node === node; })[0];
    if (already) {
      var at = already.el.getBoundingClientRect().top + window.scrollY;
      window.scrollTo({ top: at - window.innerHeight * 0.08, behavior: still.matches ? "auto" : "smooth" });
      return;
    }
    var keep = 0;
    sheets.forEach(function (s, i) {
      /* ссылка из истории: сама история остаётся в ленте */
      if (s.el.getBoundingClientRect().bottom < window.innerHeight / 2 || s.node === from) keep = Math.max(keep, i + 1);
    });
    sheets.splice(keep).forEach(function (s) {
      var next = s.el.nextSibling;
      s.el.remove();
      if (next) next.remove();
    });
    /* облака десятилетий, экраны которых убраны или стали обычными, забываются */
    lastEra = sheets.length ? eraOf(sheets[sheets.length - 1].node) : 0;
    eraGaps.splice(lastEra + 1).forEach(function (g) { if (g) g.classList.remove("reader__gap_era"); });
    /* дальше — только более поздние по годам; прочитанное не повторяется */
    var read = sheets.map(function (s) { return s.node; });
    var all = chrono(stories);
    var from = all.indexOf(node);
    queue = all.filter(function (n, i) { return i > from && read.indexOf(n) < 0; });
    addSheet(node);
    more();
    frame();
    var top = sheets[sheets.length - 1].el.getBoundingClientRect().top + window.scrollY;
    window.scrollTo({ top: top - window.innerHeight * 0.08, behavior: still.matches ? "auto" : "smooth" });
  }

  /* закрыть: к экрану облака сразу за открытой историей */
  function closeReader() {
    var s = reading.sheet, g = s && s.el.nextSibling;
    if (!g) return;
    window.scrollTo({ top: g.getBoundingClientRect().top + window.scrollY, behavior: still.matches ? "auto" : "smooth" });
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
  var arcOn = false;
  /* сдвиг облака каждого десятилетия по вертикали и какое облако сейчас на экране */
  var offsets = [], shownEra = 0;

  /* ---------- Дуга после первой истории ----------
     После первой истории справа снизу выезжает стопка из пяти плиток (ARC_LABELS) и по мере прокрутки
     раскладывается справа налево по пологой дуге (верхняя плитка стопки уходит дальше всех, влево) (в середине выше, к краям ниже); плитки не наклоняются
     и в сторону не едут — ряд просто поднимается с прокруткой. Когда снизу показывается окно следующей
     истории, её плитка горит, остальные гаснут; дальше ряд быстрее уходит вверх за край.
     d — сколько прокручено от появления экрана дуги внизу, G — от его верха до окна следующей истории. */
  var ARC_LABELS = ["Библия", "Имя «Яндекс»", "Народные сайты", "Директ: запуск", "ШАД"];
  /* высота плиток в ряду (доля экрана, пределы px), промежуток, прогиб дуги (доля экрана) */
  /* промежуток отрицательный: плитки лежат немного внахлёст, левая поверх правой */
  var ARC_H = 0.3, ARC_MIN = 150, ARC_MAX = 300, ARC_GAP = -0.12, ARC_SAG = 0.08;
  /* где стоит середина ряда, когда появляется окно следующей истории (доля экрана сверху) */
  var ARC_AT = 0.45;
  /* скорость ухода вверх после появления окна; к какой доле G стопка разложена; задержка между плитками */
  var ARC_EXIT = 1.2, ARC_DEAL = 0.75, ARC_STAGGER = 0.12;
  /* насколько гаснут остальные плитки */
  var ARC_DIM = 0.85;

  function arcState(W, H) {
    if (!arcGap || !arcGap.isConnected || !arcGap.nextSibling) return null;
    var top = arcGap.getBoundingClientRect().top;
    var next = arcGap.nextSibling;
    var G = next.getBoundingClientRect().top - top, d = H - top;
    if (d <= 0) return null;
    var row = ARC_LABELS.map(function (label) {
      return items.filter(function (it) { return it.node && it.node.label === label; })[0];
    }).filter(Boolean);
    var ch = Math.max(ARC_MIN, Math.min(ARC_MAX, H * ARC_H)), sag = H * ARC_SAG;
    var sum = row.reduce(function (a, it) { return a + it.ratio; }, 0) + ARC_GAP * (row.length - 1);
    ch = Math.min(ch, (W - 2 * EDGE) / sum);
    var gap = ARC_GAP * ch, total = sum * ch;
    var rowY = d < G ? H + ch - (H * (1 - ARC_AT) + ch) * d / G : H * ARC_AT - ARC_EXIT * (d - G);
    if (rowY < -ch - sag - 60) return null;
    var litSheet = sheets.filter(function (s) { return s.el === next; })[0];
    var deal = clamp01(d / (ARC_DEAL * G)), n = row.length;
    var left = (W - total) / 2, pos = {};
    row.forEach(function (it, i) {
      var w = ch * it.ratio;
      /* в стопке справа плитки чуть сдвинуты друг относительно друга; первой уходит верхняя — крайняя левая */
      var stack = W - EDGE - w - i * 8;
      var k = ease(clamp01((deal - i * ARC_STAGGER) / (1 - (n - 1) * ARC_STAGGER)));
      pos[it.node.id] = { x: lerp(stack, left, k), w: w, i: i };
      left += w + gap;
    });
    return {
      rowY: rowY, ch: ch, sag: sag, pos: pos, lit: litSheet ? litSheet.node : null,
      dim: clamp01((d - (G - 0.25 * H)) / (0.25 * H)),
    };
  }

  /* артефакт на весь экран: наибольший размер, который помещается под шапкой */
  /* Плитка перескакивает без перелёта (без задержки), если сменилось, где она стоит (облако, миниатюра,
     дуга), или облако перешло в другой экран ленты — иначе с задержкой она пролетела бы через экран. */
  function jump(it, mode, y, H) {
    if (it.mode !== undefined && (it.mode !== mode || Math.abs(y - it.lastY) > 0.8 * H)) {
      it.el.style.transition = "none";
      clearTimeout(it.jumpTimer);
      it.jumpTimer = setTimeout(function () { it.el.style.transition = ""; }, 80);
    }
    it.mode = mode;
    it.lastY = y;
  }

  function sheetOf(el) {
    return el ? sheets.filter(function (s) { return s.el === el; })[0] : null;
  }

  function fullRect(W, H, ratio) {
    var aw = W - 2 * EDGE, ah = H - TOP - EDGE;
    var w = Math.min(aw, ah * ratio), hh = w / ratio;
    return { x: (W - w) / 2, y: TOP + (ah - hh) / 2, w: w };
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
    /* Облако лежит в каждом экране облака ленты, как обычное содержимое: появляется и уходит вместе
       с прокруткой, уже на своих местах (меряем само место в ленте: 100vh и innerHeight бывают разными).
       Облако экрана — десятилетия истории, которая идёт за ним. Для каждого десятилетия берётся его экран,
       ближайший к своему месту. */
    var bestPos = [], nearestAll = Infinity;
    shownEra = 0;
    [].forEach.call(reader.children, function (g) {
      if (!g.classList.contains("reader__gap") || g === arcGap) return;
      var ge = 0;
      if (g !== firstGap) {
        var sh = sheetOf(g.nextSibling) || sheetOf(g.previousSibling);
        ge = sh ? eraOf(sh.node) : 0;
      }
      var pos = g.getBoundingClientRect().top + (g === firstGap ? 0 : 0.2 * H);
      if (bestPos[ge] === undefined || Math.abs(pos) < Math.abs(bestPos[ge])) bestPos[ge] = pos;
      if (Math.abs(pos) < nearestAll) { nearestAll = Math.abs(pos); shownEra = ge; }
    });
    for (var e = 0; e < ERAS; e++) {
      offsets[e] = bestPos[e] === undefined ? 2 * H : Math.max(-1.3 * H, Math.min(1.3 * H, bestPos[e]));
    }
    var arc = arcState(W, H);
    arcOn = !!arc;
    items.forEach(function (it) {
      var c = it.home;
      if (!c) return;
      var p = arc && it.node && arc.pos[it.node.id];
      it.arc = null;
      if (p) {
        /* плитка в ряду по дуге */
        var xc = p.x + p.w / 2, nx = (xc - W / 2) / (W / 2);
        var yc = arc.rowY + arc.sag * nx * nx;
        var lit = it.node === arc.lit;
        it.arc = { x: p.x, y: yc - arc.ch / 2, w: p.w, h: arc.ch };
        var sa = it.el.style;
        sa.width = p.w.toFixed(1) + "px";
        sa.setProperty("--x", it.arc.x.toFixed(1) + "px");
        sa.setProperty("--y", it.arc.y.toFixed(1) + "px");
        sa.setProperty("--persp", (p.w * 5).toFixed(0) + "px");
        sa.opacity = lit ? "" : (1 - ARC_DIM * arc.dim).toFixed(3);
        it.el.classList.toggle("is-current", lit && arc.dim > 0.5);
        sa.zIndex = lit ? 99 : 60 - p.i;
        jump(it, "arc", it.arc.y, H);
        return;
      }
      var off = offsets[it.era];
      var x = c.x, y = c.y + off, w = c.w, fade = 1;
      var mine = !!best && it.node === best.s.node;
      if (t > 0) {
        var tx, ty, tw;
        if (mine && best.s.full) {
          /* артефакт: плитка вырастает на весь экран */
          var fr = fullRect(W, H, it.ratio);
          tw = fr.w; tx = fr.x; ty = fr.y;
        } else if (best && best.s.video && it.node === best.s.node) {
          /* история с видео: её плитка вырастает до ролика по центру экрана */
          var vr = videoRect(W, H);
          tw = vr.w;
          tx = vr.x;
          ty = vr.y + (vr.h - tw / it.ratio) / 2;
          /* выросшая плитка гаснет, и на её месте проявляется ролик */
          fade = 1 - clamp01((t - 0.8) / 0.17);
        } else if (best && it.node === best.s.node && !narrow.matches) {
          var thumb = true;
          /* миниатюра выбранной: слева от окна, держится у верха экрана, пока окно на экране */
          tw = Math.min(260, side - 2 * EDGE);
          var th = tw / it.ratio;
          tx = side - EDGE - tw;
          ty = Math.max(EDGE, Math.min(best.r.top + 72, best.r.bottom - th - EDGE));
        } else if (best.s !== sheets[0]) {
          /* остальные просто остаются на своих местах в своём экране облака и уезжают с прокруткой */
          tx = c.x; ty = y; tw = c.w;
        } else {
          /* только при появлении самой первой истории остальные разлетаются: в ту сторону, где ближе
             край, и за него — и чуть уменьшаются, как будто удаляются */
          var left = c.x + c.w / 2 < W / 2;
          tw = c.w * FLY_SCALE;
          tx = left ? -c.w - 60 - (W / 2 - c.x) * 0.3 : W + 60 + (c.x + c.w - W / 2) * 0.3;
          ty = y + (y + c.h / 2 - H / 2) * 0.4;
        }
        if (thumb) {
          /* миниатюра не перелетает из облака: плитка гаснет на своём месте и проявляется у окна */
          if (t >= 0.5) { x = tx; y = ty; w = tw; }
          fade = Math.abs(2 * t - 1);
        } else {
          x = lerp(c.x, tx, t); y = lerp(y, ty, t); w = lerp(c.w, tw, t);
        }
      }
      /* пока облако поднимается на свой экран, плитки чуть крупнее — подходят из глубины к своему месту */
      if (off > 0) {
        var grow = 1 + (RISE_SCALE - 1) * clamp01(off / H) * (1 - t);
        x -= w * (grow - 1) / 2;
        w *= grow;
      }
      jump(it, thumb && t >= 0.5 ? "thumb" : "cloud", y, H);
      var st = it.el.style;
      st.width = w.toFixed(1) + "px";
      st.setProperty("--x", x.toFixed(1) + "px");
      st.setProperty("--y", y.toFixed(1) + "px");
      st.setProperty("--persp", (w * 5).toFixed(0) + "px");
      st.opacity = fade < 1 ? fade.toFixed(3) : "";
      var current = mine && t > 0.5;
      it.el.classList.toggle("is-current", current);
      st.zIndex = current ? 99 : it.z;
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
    placeStars();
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

  /* плитка под точкой — по тому, где она на экране сейчас; из нескольких — верхняя */
  function hit(x, y) {
    var top = null, tz = -Infinity;
    items.forEach(function (it) {
      if (!it.node || it.el.style.opacity === "0") return;
      var r = it.el.querySelector(".tile__screen").getBoundingClientRect();
      if (x < r.left - 4 || x > r.right + 4 || y < r.top - 4 || y > r.bottom + 4) return;
      var z = +it.el.style.zIndex || 0;
      if (z > tz) { tz = z; top = it; }
    });
    return top;
  }

  function nearest(x, y) {
    var best = null, bd = Infinity;
    items.forEach(function (it) {
      var c = arcOn ? it.arc : it.home && it.era === shownEra
        ? { x: it.home.x, y: it.home.y + offsets[it.era], w: it.home.w, h: it.home.h } : null;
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
        var c = it.arc || { x: it.home.x, y: it.home.y + offsets[it.era], w: it.home.w, h: it.home.h };
        var lim = function (v) { return Math.max(-DRIFT_MAX, Math.min(DRIFT_MAX, v * DRIFT)); };
        it.el.style.setProperty("--hx", lim(x - (c.x + c.w / 2)).toFixed(1) + "px");
        it.el.style.setProperty("--hy", lim(y - (c.y + c.h / 2)).toFixed(1) + "px");
      }
    }
    if (changed) {
      turn(arcOn ? null : it);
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
      if (on && depth && it !== target && it.era === target.era) {
        /* цель правее — плитка поворачивается вправо; цель ниже — наклоняется вниз */
        ry = Math.atan((target.cx - it.cx) / depth) * deg;
        rx = -Math.atan((target.cy - it.cy) / depth) * deg;
      }
      it.el.style.setProperty("--rx", rx.toFixed(2) + "deg");
      it.el.style.setProperty("--ry", ry.toFixed(2) + "deg");
    });
  }

  /* облако на экране: истории не открыты и облако стоит на своём месте */
  function cloudShown() { return reading.t <= 0.02 && (arcOn || Math.abs(offsets[shownEra] || 0) < 0.25 * window.innerHeight); }

  window.addEventListener("pointermove", function (event) {
    if (!still.matches) {
      grid.style.setProperty("--mx", ((event.clientX / window.innerWidth) * 2 - 1).toFixed(3));
      grid.style.setProperty("--my", ((event.clientY / window.innerHeight) * 2 - 1).toFixed(3));
    }
    /* над окном истории или кнопкой — не облако */
    var over = event.target.closest && event.target.closest(".reader__sheet, .reader__video, .reader__caption, .header, .narrative-crumbs");
    /* любая плитка на экране нажимается */
    var under = tileAt(event);
    document.documentElement.style.cursor = under ? "pointer" : "";
    if (!cloudShown() || over) { hover(null); return; }
    hover(nearest(event.clientX, event.clientY), event.clientX, event.clientY);
  }, { passive: true });
  document.documentElement.addEventListener("pointerleave", function () { hover(null); });

  /* Нажатия разбирает v4 сам (в фазе перехвата, до core): по плиткам и по облаку — открыть
     наведённую историю; по окну истории — ничего. */
  /* плитка под курсором; окно истории, которое въезжает поверх плиток, их закрывает */
  function tileAt(event) {
    var t = event.target;
    if (!t.closest || t.closest(".reader__video, .reader__caption, .net-theatre, .header, .narrative-crumbs, .story-next")) return null;
    if (t.closest(".reader__sheet") && !document.body.classList.contains("is-tiles-front")) return null;
    return hit(event.clientX, event.clientY);
  }

  document.addEventListener("click", function (event) {
    var tile = tileAt(event);
    if (tile) {
      event.stopPropagation();
      event.preventDefault();
      open(tile.node);
      return;
    }
    if (event.target.closest(".reader__sheet, .reader__video, .reader__caption, .net-theatre, .header, .narrative-crumbs")) return;
    event.stopPropagation();
    event.preventDefault();
    /* открыта история или ролик: нажатие на чёрное поле вокруг закрывает её (крестика нет) */
    if (reading.t > 0.02) { closeReader(); return; }
    /* облако ещё не на месте (первый экран, смена десятилетий): нажатия ничего не делают */
    if (!cloudShown()) return;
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
  /* по умолчанию выключена; G включает */
  columns.hidden = localStorage.getItem(GRID_KEY) !== "on";
  document.addEventListener("keydown", function (event) {
    if (event.key !== "g" && event.key !== "G" && event.key !== "п" && event.key !== "П") return;
    if (event.metaKey || event.ctrlKey || event.altKey || /INPUT|TEXTAREA/.test(event.target.tagName)) return;
    columns.hidden = !columns.hidden;
    try { localStorage.setItem(GRID_KEY, columns.hidden ? "off" : "on"); } catch (e) {}
  });

  /* «Первая реклама» в облаке: время от времени помехи, как на старом телевизоре — «снег» поверх кадра,
     кадр дёргается вбок, по нему бежит светлая полоса (narrative.css). Только пока плитка видна
     и ролик не открыт. */
  (function () {
    var ad = items.filter(function (it) { return it.node && it.node.story.video; })[0];
    if (!ad) return;
    var screenEl = ad.el.querySelector(".tile__screen");
    var noise = screenEl.insertBefore(h("canvas", "tile__static"), screenEl.querySelector(".tile__label"));
    noise.width = 160; noise.height = 90;
    var nctx = noise.getContext("2d"), img = nctx.createImageData(160, 90);
    var until = 0, next = performance.now() + 1500;
    (function tick(now) {
      requestAnimationFrame(tick);
      var r = ad.el.getBoundingClientRect();
      var shown = r.bottom > 0 && r.top < window.innerHeight && ad.el.style.opacity !== "0" &&
        !document.querySelector(".reader__video.is-shown") && !still.matches;
      if (!shown) { ad.el.classList.remove("is-glitch"); return; }
      if (now > next) { until = now + 180 + Math.random() * 380; next = until + 2200 + Math.random() * 4200; }
      var on = now < until;
      ad.el.classList.toggle("is-glitch", on);
      if (!on) return;
      for (var i = 0; i < img.data.length; i += 4) {
        var v = Math.random() * 255;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255;
      }
      nctx.putImageData(img, 0, 0);
      screenEl.style.setProperty("--jx", ((Math.random() - 0.5) * 8).toFixed(1) + "px");
      screenEl.style.setProperty("--bar", (Math.random() * 100).toFixed(0) + "%");
    })(performance.now());
  })();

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
