/*
  Прототип «Нарратив v1». Страница /narrativev1/. Сделан из /tilesv4/ (assets/tiles-v4/tiles.js).
  Устройство:
  — страница прокручивается нативно; всё лежит в потоке: начало (.intro), навигация (карта историй),
    белые окна историй и разрывы между ними. Летающего слоя с плитками больше нет (слой core спрятан);
  — лента одна и длинная: все истории по годам стоят в ней с самого начала, переход к истории только
    перемещает по ней, ничего не перестраивая;
  — навигация на первом экране (buildMap), по центру: сетка низких ячеек по 5 в строке — истории
    по годам, картинка в каждой; под сеткой — широкая ячейка с тоннелем (оживает при наведении)
    и строка состояния: они прилипают к низу экрана, пока сетка не прокручена до конца, и уезжают
    вместе с ней; ячейка — «случайно
    прыгнуть в новую историю» (только среди непрочитанных); в строке состояния при наведении —
    название и мета-информация из начала истории;
  — картинка, где один объект лежит на чёрном фоне, кадрируется по этому объекту (objectBox);
  — прочитанные истории запоминаются (read; пока идёт разработка, при каждой загрузке список
    сбрасывается — DEV_RESET); у каждой истории свой цвет (colorOf), прочитанные ячейки закрашены им;
  — разрыв после истории — ровно один экран: сверху маленькая копия карты без картинок (10rem),
    под ней самодостаточные объекты прочитанной истории (data.gaps) в одной из простых композиций:
    один по центру; два рядом; три рядом, средний крупнее; четыре рядом; пять рядом, средний крупнее;
    люди — ровной сеткой с небольшой разницей размеров (scene);
  — переход к другой истории (ячейка карты, случайный прыжок, ссылка) — прыжок, который выглядит как
    очень быстрая прокрутка к нужному месту: содержимое срывается с места и тает, звёзды на фоне
    несутся линиями, у цели содержимое проявляется и тормозит (jump);
  — звёздное небо — постоянный слой под страницей; при прокрутке звёзды вытягиваются в линии, которые
    сходятся в одной точке: чем быстрее, тем ближе эта точка к экрану (drawSky);
  — справа свой скроллбар: прогресс по всему проекту, а не по загруженной части ленты (progress);
  — сверху интерфейс yandex.ru/company в тёмной теме (шапка, «‹ О компании»), разметка — в index.njk;
  — короткие истории удлинены выдуманным для прототипа блоком текста (addFiller, filler.json);
  — к настоящему стилизация уходит: 2010-е — жёлтый фон без свечения и звёзд, 2020-е — светло-серая
    страница с белыми окнами; шапка на них обычная светлая (theme).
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
  var still = window.matchMedia("(prefers-reduced-motion: reduce)");
  var data = JSON.parse(document.getElementById("net-data").textContent);

  /* случайные числа с постоянным зерном */
  function random(seed) {
    return function () {
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }

  /* канонический порядок: по году, при равном — по названию */
  function chrono(list) {
    return list.slice().sort(function (a, b) {
      return (a.year - b.year) || String(a.label).localeCompare(String(b.label), "ru");
    });
  }
  var stories = core.stories.slice();
  var order = chrono(stories);

  /* у каждой истории свой цвет: тона идут по кругу с шагом золотого угла, соседние по годам не похожи */
  function colorOf(node) {
    return "hsl(" + ((order.indexOf(node) * 137.508 + 48) % 360).toFixed(1) + " 85% 60%)";
  }

  /* ---------- Прочитанное ----------
     Показаться на экране мало, но и дочитывать до конца не обязательно. История прочитана, когда на ней
     задержались: время считается по числу слов при скорости READ_WPM слов в минуту (это не чтение, а
     просмотр по диагонали), не меньше READ_MIN и не больше READ_MAX секунд. Время идёт, пока окно истории
     занимает середину экрана, вкладка открыта и не идёт прыжок (дважды в секунду).
     Названия прочитанных лежат в localStorage и переживают перезагрузку.
     DEV_RESET — пока идёт разработка: при каждой загрузке страницы список прочитанного сбрасывается. */
  var READ_WPM = 2500, READ_MIN = 4, READ_MAX = 12;
  var READ_KEY = "narrativev1-read";
  var DEV_RESET = true;
  var read = new Set();
  try {
    if (DEV_RESET) localStorage.removeItem(READ_KEY);
    JSON.parse(localStorage.getItem(READ_KEY) || "[]").forEach(function (l) { read.add(l); });
  } catch (e) {}
  function saveRead() {
    try { localStorage.setItem(READ_KEY, JSON.stringify(Array.from(read))); } catch (e) {}
  }
  function paintRead() {
    document.querySelectorAll("[data-cell]").forEach(function (el) {
      el.classList.toggle("is-read", read.has(el.dataset.cell));
    });
    showStatus(null);
  }
  function markRead(node) {
    if (read.has(node.label)) return;
    read.add(node.label);
    saveRead();
    paintRead();
  }

  /* Эволюция логотипа — холст, на котором логотипы перетекают друг в друга (logo-morph.js); стоит
     объектом в одном из разрывов. Поля расстояний для перетекания считаются пару секунд — начинаем
     сразу после загрузки страницы. */
  var LOGO_RATIO = 640 / 360;
  var logoCanvas = h("canvas", "obj__canvas");
  logoCanvas.width = 640; logoCanvas.height = 360;
  window.addEventListener("load", function () {
    setTimeout(function () { if (window.LogoMorph) window.LogoMorph(logoCanvas, "/assets/narrative-v1/logo-morph/"); }, 300);
  });

  /* ---------- Картинки ----------
     Все картинки — со свечением на чёрном поле: поле 15% вокруг «экрана» в размер не входит и выходит
     за края (смешивание screen). place ставит картинку t так, чтобы в рамке box оказалась область area. */
  /* у картинок не на чёрном фоне (plain) свечения и поля нет: «экран» — вся картинка (narrative-v1.11tydata.js) */
  function fieldOf(t) { return t.plain ? 0 : Math.min(t.w, t.h) * 0.15 / 1.3; }
  function screenOf(t) {
    var pad = fieldOf(t);
    return { x: pad, y: pad, w: t.w - 2 * pad, h: t.h - 2 * pad };
  }
  function place(img, t, area) {
    img.style.width = (t.w / area.w * 100).toFixed(3) + "%";
    img.style.height = (t.h / area.h * 100).toFixed(3) + "%";
    img.style.left = (-area.x / area.w * 100).toFixed(3) + "%";
    img.style.top = (-area.y / area.h * 100).toFixed(3) + "%";
  }

  /* Кадрирование по объекту. Если на картинке один объект на чёрном фоне (а не фотография во весь
     «экран»), ячейка карты показывает его крупно: рамка — по границам светлого, с небольшим полем под
     свечение. Светлым считается пиксель ярче CROP_LEVEL; строки и столбцы, где таких меньше двух, — фон.
     Объект, который и так занимает больше CROP_SHARE «экрана», не кадрируется. Исключения — nocrop
     в scenes.json. */
  var CROP_LEVEL = 90, CROP_SHARE = 0.8, CROP_FIELD = 0.06;
  var NOCROP = data.nocrop || [];
  function objectBox(img, t) {
    var n = 96, c = document.createElement("canvas");
    c.width = c.height = n;
    var x = c.getContext("2d", { willReadFrequently: true }), d;
    try { x.drawImage(img, 0, 0, n, n); d = x.getImageData(0, 0, n, n).data; } catch (e) { return null; }
    var cols = [], rows = [], i;
    for (i = 0; i < n; i++) { cols[i] = 0; rows[i] = 0; }
    for (var yy = 0; yy < n; yy++) for (var xx = 0; xx < n; xx++) {
      i = (yy * n + xx) * 4;
      if (Math.max(d[i], d[i + 1], d[i + 2]) > CROP_LEVEL) { cols[xx]++; rows[yy]++; }
    }
    function span(a) {
      var lo = 0, hi = n - 1;
      while (lo < hi && a[lo] < 2) lo++;
      while (hi > lo && a[hi] < 2) hi--;
      return [lo, hi + 1];
    }
    var sx = span(cols), sy2 = span(rows), full = screenOf(t);
    var w = (sx[1] - sx[0]) / n * t.w, hh = (sy2[1] - sy2[0]) / n * t.h;
    if (w * hh > CROP_SHARE * full.w * full.h || w < 0.05 * t.w || hh < 0.05 * t.h) return null;
    var m = CROP_FIELD * Math.max(w, hh);
    return { x: sx[0] / n * t.w - m, y: sy2[0] / n * t.h - m, w: w + 2 * m, h: hh + 2 * m };
  }

  /* ---------- Объёмные модели в карте ----------
     Некоторые картинки карты — 3D-модели: кадры поворота вокруг своей оси, отрендеренные в Blender
     (assets/narrative-v1/models, 13 кадров в ряд, от −20…−25° до +20…+25°). Пока курсор над ячейкой,
     модель поворачивается к нему; ушёл — плавно возвращается. У Библии — облака отдельными слоями
     (два за книгой, одно перед), они сдвигаются за курсором с параллаксом. У Браузера по красному
     бегут блики (маска красного — отдельные кадры, -shine). */
  var MODELS = {
    "Библия": { sprite: "bible", w: 282, h: 385, ratio: 1.3, box: [0.27, 0.04, 0.46, 0.92],
      clouds: [[0, -0.04, 0.5, 0.5, -0.5], [1, 0.58, 0.1, 0.42, -0.3], [2, 0.36, 0.62, 0.6, 1]] },
    "Яндекс Браузер": { sprite: "brauzer", w: 386, h: 391, shine: "brauzer-shine" },
    "Толока — народное обучение ИИ": { sprite: "toloka", w: 426, h: 422 },
    /* Спамооборона: знак выдавлен в объём, тёмно-серый металл */
    "Спамооборона": { sprite: "spamooborona", w: 404, h: 412 },
    /* Кинопоиск: бобина плёнки со сквозными отверстиями */
    "Кинопоиск": { sprite: "kinopoisk", w: 390, h: 390 },
  };
  var MODEL_FRAMES = 13, MODEL_DIR = "/assets/narrative-v1/models/";
  var models = [], modelsQueued = false;

  function model(cell, pic, m) {
    var ratio = m.ratio || m.w / m.h;
    pic.style.aspectRatio = ratio.toFixed(4);
    pic.style.width = (MAP_PIC * (ratio >= 1 ? 100 : 100 * ratio)).toFixed(2) + "%";
    var box = pic.appendChild(h("span", "model"));
    function layer(cls, src, rect) {
      var el = box.appendChild(h("span", cls));
      if (src) el.style.backgroundImage = "url(" + MODEL_DIR + src + ".webp)";
      if (rect) {
        el.style.left = rect[0] * 100 + "%"; el.style.top = rect[1] * 100 + "%";
        el.style.width = rect[2] * 100 + "%";
        if (rect[3]) el.style.height = rect[3] * 100 + "%";
      }
      return el;
    }
    var clouds = (m.clouds || []).map(function (c) {
      var el = layer("model__cloud", "cloud" + c[0], [c[1], c[2], c[3]]);
      el.style.aspectRatio = [500 / 216, 500 / 258, 500 / 187][c[0]].toFixed(3);
      return { el: el, k: c[4] };
    });
    /* облака с отрицательным k — за книгой, с положительным — перед ней */
    layer("model__glow", m.sprite, m.box);
    var sprite = layer("model__sprite", m.sprite, m.box);
    if (m.shine) {
      var shine = layer("model__shine", null, m.box);
      var url = "url(" + MODEL_DIR + m.shine + ".webp)";
      shine.style.webkitMaskImage = shine.style.maskImage = url;
    }
    clouds.forEach(function (c) { if (c.k > 0) box.appendChild(c.el); });
    var o = { box: box, clouds: clouds, frame: (MODEL_FRAMES - 1) / 2, target: (MODEL_FRAMES - 1) / 2, px: 0, py: 0, tx: 0, ty: 0 };
    models.push(o);
    cell.addEventListener("pointermove", function (event) {
      if (still.matches) return;
      var r = cell.getBoundingClientRect();
      var nx = Math.max(-1, Math.min(1, (event.clientX - r.left - r.width / 2) / (r.width / 2)));
      var ny = Math.max(-1, Math.min(1, (event.clientY - r.top - r.height / 2) / (r.height / 2)));
      o.target = (MODEL_FRAMES - 1) / 2 * (1 + nx);
      o.tx = nx; o.ty = ny;
      spinModels();
    });
    cell.addEventListener("pointerleave", function () {
      o.target = (MODEL_FRAMES - 1) / 2; o.tx = 0; o.ty = 0;
      spinModels();
    });
    drawModel(o);
  }

  function drawModel(o) {
    var i = Math.round(o.frame);
    o.box.style.setProperty("--pos", (i / (MODEL_FRAMES - 1) * 100).toFixed(3) + "%");
    o.clouds.forEach(function (c) {
      c.el.style.transform = "translate(" + (o.px * c.k * 10).toFixed(2) + "px," + (o.py * c.k * 5).toFixed(2) + "px)";
    });
  }

  function spinModels() {
    if (modelsQueued) return;
    modelsQueued = true;
    requestAnimationFrame(function step() {
      var moving = false;
      models.forEach(function (o) {
        o.frame += (o.target - o.frame) * 0.18;
        o.px += (o.tx - o.px) * 0.12; o.py += (o.ty - o.py) * 0.12;
        if (Math.abs(o.target - o.frame) > 0.02 || Math.abs(o.tx - o.px) > 0.002 || Math.abs(o.ty - o.py) > 0.002) moving = true;
        drawModel(o);
      });
      if (moving) requestAnimationFrame(step); else modelsQueued = false;
    });
  }

  /* картинка истории в квадратной ячейке карты: вписана целиком, по центру */
  var MAP_PIC = 0.86;   /* доля ширины ячейки (без полей), которую занимает широкая картинка */
  function picture(cell, node) {
    if (MODELS[node.label]) {
      model(cell, cell.appendChild(h("span", "map__pic map__pic_model")), MODELS[node.label]);
      return;
    }
    var t = data.tiles["story:" + node.label];
    if (!t) { cell.appendChild(h("span", "map__name", node.label)); return; }
    var pic = cell.appendChild(h("span", "map__pic"));
    var img = pic.appendChild(h("img", "map__image"));
    img.alt = "";
    function fit(area) {
      var r = area.w / area.h;
      pic.style.aspectRatio = r.toFixed(4);
      pic.style.width = (MAP_PIC * (r >= 1 ? 100 : 100 * r)).toFixed(2) + "%";
      place(img, t, area);
    }
    fit(screenOf(t));
    if (NOCROP.indexOf(node.label) < 0) {
      img.addEventListener("load", function () {
        var box = objectBox(img, t);
        if (box) { fit(box); cell.classList.add("is-cropped"); }
      });
    }
    img.src = t.src;
  }

  /* ---------- Карта историй ----------
     Большая — навигация на первом экране; маленькая (mini) — в начале каждого разрыва, без картинок.
     Сверху сетка ячеек по MAP_ROW в строке (истории по годам, пустые ячейки добивают последнюю строку),
     под ней кнопка случайного прыжка — скруглённый прямоугольник, не ячейка, — и строка состояния
     без контура: название истории под курсором (у большой карты — с годом и мета-информацией).
     У большой карты кнопка и строка лежат в подвале, который прилипает к низу экрана. */
  var MAP_ROW = 5, MAP_SHIFT = [0, 0];   /* сдвиг строк выключен: [доля у верхней строки, у нижней] */
  var statusEl = null, resetEl = null, bigJump = null;

  function buildMap(mini, here) {
    var el = h("nav", mini ? "map map_mini" : "map");
    el.setAttribute("aria-label", "Все истории");
    /* строка состояния: у большой карты — showStatus, у маленькой — название истории и год */
    var miniText = null;
    function say(what) {
      if (!mini) { showStatus(what); return; }
      miniText.textContent = what ? what.label + ", " + what.year : "";
    }
    var cells = el.appendChild(h("div", "map__grid"));
    order.forEach(function (node) {
      var b = cells.appendChild(h("button", "map__cell"));
      b.type = "button";
      b.dataset.cell = node.label;
      b.style.setProperty("--c", colorOf(node));
      b.setAttribute("aria-label", node.label + ", " + node.year);
      if (read.has(node.label)) b.classList.add("is-read");
      if (node === here) b.classList.add("is-here");
      if (!mini) {
        picture(b, node);
        /* строки сдвинуты через одну влево и вправо, чтобы картинки не склеивались в вертикальные
           колонки: чем выше строка, тем сильнее (от MAP_SHIFT[0] у верхней до MAP_SHIFT[1] у нижней,
           доля ширины ячейки) */
        var row = Math.floor(order.indexOf(node) / MAP_ROW), rows = Math.ceil(order.length / MAP_ROW);
        var shift = MAP_SHIFT[0] + (MAP_SHIFT[1] - MAP_SHIFT[0]) * row / Math.max(1, rows - 1);
        b.style.setProperty("--sx", ((row % 2 ? 1 : -1) * shift * 100).toFixed(1) + "cqw");
      }
      b.addEventListener("mouseenter", function () { say(node); });
      b.addEventListener("mouseleave", function () { say(null); });
      b.addEventListener("focus", function () { say(node); });
      b.addEventListener("blur", function () { say(null); });
      b.addEventListener("click", function () { open(node); });
    });
    for (var i = order.length; i % MAP_ROW; i++) cells.appendChild(h("span", "map__cell map__cell_empty"));
    /* у большой карты кнопка прыжка и строка состояния — в подвале, который прилипает к низу экрана */
    var foot = mini ? el : el.appendChild(h("div", "map__foot"));
    var jumpEl = foot.appendChild(h("button", "map__jump"));
    jumpEl.type = "button";
    makeHole(jumpEl);
    if (mini) {
      /* в маленькой карте кнопка без текста */
      jumpEl.setAttribute("aria-label", JUMP_TEXT);
      jumpEl.title = JUMP_TEXT;
      jumpEl.addEventListener("click", function () { randomJump(here); });
      miniText = el.appendChild(h("span", "map__status")).appendChild(h("span", "map__status-text"));
    } else {
      bigJump = jumpEl;
      /* подпись — по центру тоннеля, в одну строку */
      jumpEl.appendChild(h("span", "map__jump-text", JUMP_TEXT));
      /* нажатая кнопка переезжает в угол экрана (flyCorner) */
      jumpEl.addEventListener("click", function () { flyCorner(); randomJump(null); });
      var bar = foot.appendChild(h("div", "map__status"));
      statusEl = bar.appendChild(h("span", "map__status-text"));
      resetEl = bar.appendChild(h("button", "map__reset", "сбросить прочитанное"));
      resetEl.type = "button";
      resetEl.addEventListener("click", function () {
        read.clear();
        sheets.forEach(function (s) { s.time = 0; s.end = false; });
        saveRead();
        paintRead();
      });
      showStatus(null);
      watchMap(el);
    }
    return el;
  }

  /* ---------- Картинки большой карты следят за курсором ----------
     Пока курсор над картой, каждая картинка повёрнута «лицом» к нему: точка взгляда — над курсором
     на высоте LOOK_DEPTH ширин ячейки, дальше LOOK_TURN × 90° картинка не повернётся. Картинка под
     курсором за ним не ездит, только увеличивается (narrative.css). Курсор ушёл с карты — всё плавно
     возвращается в покой: в покое картинки повёрнуты к центру сетки (lookRest).
     Поворачивается только transform у картинки; при prefers-reduced-motion слежения нет. */
  var LOOK_DEPTH = 2.2, LOOK_TURN = 0.8;
  var lookPics = [], lookAt = null, lookQueued = false;

  function watchMap(el) {
    lookPics = Array.prototype.map.call(el.querySelectorAll(".map__pic"), function (pic) {
      return { pic: pic, cell: pic.parentNode };
    });
    el.addEventListener("pointermove", function (event) {
      if (still.matches || event.pointerType === "touch") return;
      lookAt = { x: event.clientX, y: event.clientY };
      el.classList.add("is-look");
      if (!lookQueued) { lookQueued = true; requestAnimationFrame(look); }
    });
    el.addEventListener("pointerleave", function () {
      lookAt = null;
      el.classList.remove("is-look");
      lookRest();
    });
    lookGrid = el.querySelector(".map__grid");
    requestAnimationFrame(lookRest);
    window.addEventListener("resize", lookRest);
  }

  /* в покое картинки повёрнуты к центру сетки */
  var lookGrid = null;
  function lookRest() {
    if (lookAt || !lookGrid) return;
    if (still.matches) return;
    var r = lookGrid.getBoundingClientRect();
    look({ x: r.left + r.width / 2, y: r.top + r.height / 2 });
  }

  function look(point) {
    lookQueued = false;
    if (!point || typeof point === "number") point = lookAt;
    if (!point) return;
    var lookAt_ = point;
    var deg = LOOK_TURN * 180 / Math.PI;
    lookPics.forEach(function (o) {
      var r = o.cell.getBoundingClientRect(), size = r.width;
      var dx = lookAt_.x - (r.left + size / 2), dy = lookAt_.y - (r.top + r.height / 2);
      var depth = LOOK_DEPTH * size, st = o.pic.style;
      st.setProperty("--persp", (size * 5).toFixed(0) + "px");
      /* курсор правее — картинка поворачивается вправо; ниже — наклоняется вниз */
      st.setProperty("--ry", (Math.atan(dx / depth) * deg).toFixed(2) + "deg");
      st.setProperty("--rx", (-Math.atan(dy / depth) * deg).toFixed(2) + "deg");
    });
  }

  /* строка состояния: год, название и мета-информация из начала истории (юнит, технологии) — в строчку, по центру */
  function showStatus(what) {
    if (!statusEl) return;
    statusEl.textContent = "";
    var left = order.filter(function (n) { return !read.has(n.label); }).length;
    if (what) {
      var s = what.story;
      /* год — первым */
      statusEl.appendChild(h("span", null, s.year + (s.approx ? ", примерно" : "")));
      statusEl.appendChild(h("b", null, s.title || what.label));
      [s.unit, (s.techs || []).join(", "),
        read.has(what.label) ? "прочитано" : ""].forEach(function (text) {
        if (text) statusEl.appendChild(h("span", null, String(text)));
      });
    } else {
      statusEl.appendChild(h("span", null, "Историй: " + order.length));
      statusEl.appendChild(h("span", null, "прочитано: " + (order.length - left)));
    }
    resetEl.hidden = left === order.length;
  }

  /* случайный прыжок: только среди непрочитанных; если прочитано всё — в любую, кроме текущей */
  var JUMP_TEXT = "Случайно прыгнуть в новую историю";
  function randomJump(here) {
    var pool = order.filter(function (n) { return !read.has(n.label) && n !== here; });
    if (!pool.length) pool = order.filter(function (n) { return n !== here; });
    open(pool[Math.floor(Math.random() * pool.length)]);
  }

  /* ---------- Кнопка случайного прыжка в углу экрана ----------
     Большая кнопка под сеткой видна только на первом экране. Когда её не видно, та же кнопка доступна
     в правом нижнем углу (.corner, position: fixed): квадрат той же высоты и на той же высоте, что большая
     кнопка, когда она прилипла к низу экрана, — то есть большая, суженная и сдвинутая вправо; подпись
     в четыре строки.
     — Страницу просто прокрутили, и большая кнопка ушла за край — угловая появляется плавно.
     — Большую нажали — она сама «переезжает» в угол: угловая встаёт точно на её место и за CORNER_MS
       съезжает вправо, сужаясь до квадрата; подпись в одну строку сменяется подписью в четыре;
       большая на это время спрятана.
     — Большая снова на экране (вернулись наверх) — угловая плавно исчезает, большая на месте.
     — После нажатия прыжок может оказаться близким, и большая кнопка останется на экране: тогда, когда
       страница доедет, угловая исчезнет, а большая вернётся (cornerHold держит угловую, пока идёт переезд).
     — Нажали, пока идёт прыжок, — ничего не происходит. При prefers-reduced-motion переезда нет.
     cornerSync вызывается на каждом кадре (frame). */
  var CORNER_MS = 700;
  var corner = h("button", "corner");
  corner.type = "button";
  corner.setAttribute("aria-label", JUMP_TEXT);
  /* две подписи: в одну строку, как у большой кнопки (видна только в начале переезда), и в четыре */
  corner.appendChild(h("span", "corner__one", JUMP_TEXT));
  var cornerFour = corner.appendChild(h("span", "corner__four"));
  ["Случайно", "прыгнуть", "в новую", "историю"].forEach(function (line) { cornerFour.appendChild(h("span", null, line)); });
  corner.addEventListener("click", function () {
    if (!corner.classList.contains("is-on")) return;
    randomJump(reading.sheet && reading.t > 0.3 ? reading.sheet.node : null);
  });
  document.body.appendChild(corner);
  makeHole(corner);
  var cornerHold = 0;

  function bigShown() {
    if (!bigJump) return false;
    var r = bigJump.getBoundingClientRect();
    return r.bottom > 0 && r.top < window.innerHeight;
  }

  function flyCorner() {
    if (jumping || still.matches || corner.classList.contains("is-on")) return;
    var r = bigJump.getBoundingClientRect(), st = corner.style;
    /* куда ехать: место угловой кнопки по её стилям */
    corner.classList.add("is-measure");
    var end = corner.getBoundingClientRect();
    corner.classList.remove("is-measure");
    st.transition = "none";
    st.left = r.left + "px"; st.top = r.top + "px"; st.width = r.width + "px"; st.height = r.height + "px";
    st.right = "auto"; st.bottom = "auto";
    /* скругление в начале — как у большой кнопки, по дороге уменьшается до своего */
    st.borderRadius = getComputedStyle(bigJump).borderTopLeftRadius;
    corner.classList.add("is-on", "is-fly", "is-wide");
    bigJump.style.visibility = "hidden";
    corner.getBoundingClientRect();
    st.transition = "";
    corner.classList.remove("is-wide");
    st.left = end.left + "px"; st.top = end.top + "px"; st.width = end.width + "px"; st.height = end.height + "px";
    st.borderRadius = "";
    cornerHold = performance.now() + CORNER_MS + 100;
    setTimeout(function () {
      /* доехала: дальше стоит в углу по своим стилям */
      corner.classList.remove("is-fly");
      ["left", "top", "width", "height", "right", "bottom"].forEach(function (k) { st[k] = ""; });
      cornerSync();
    }, CORNER_MS + 100);
  }

  function cornerSync() {
    if (performance.now() < cornerHold || jumping) return;
    var on = !bigShown();
    corner.classList.toggle("is-on", on);
    if (!on && bigJump) bigJump.style.visibility = "";
  }

  /* ---------- Тоннель на кнопках случайного прыжка ----------
     У каждой кнопки — большой, угловой и маленьких в разрывах — свой холст (makeHole). Только радиальные
     градиенты: дальнее свечение и мягкие светящиеся кольца, которые складываются светом; к центру
     темнеет. В покое картинка неподвижна; при наведении кольца бегут к краям — у всех кнопок одинаково. */
  var RINGS = 7;
  var RING_COLORS = ["255,255,255", "255,216,77", "169,139,255"];
  /* список заводится при первой кнопке: угловая создаётся раньше, чем выполняется эта строка */
  var holes;

  function makeHole(button) {
    var canvas = h("canvas", "hole"), c = canvas.getContext("2d");
    var hole = { W: 0, H: 0, time: 0, last: 0, on: false };
    button.insertBefore(canvas, button.firstChild);

    hole.size = function () {
      var r = canvas.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
      /* кнопка, которая сейчас растянута переездом, меряется по своему обычному размеру */
      hole.W = canvas.offsetWidth || r.width; hole.H = canvas.offsetHeight || r.height;
      canvas.width = Math.round(hole.W * dpr); canvas.height = Math.round(hole.H * dpr);
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      hole.draw();
    };

    hole.draw = function () {
      var W = hole.W, H = hole.H, cx = W / 2, cy = H / 2, R = Math.hypot(W, H) * 0.6;
      c.globalCompositeOperation = "source-over";
      c.globalAlpha = 1;
      c.clearRect(0, 0, W, H);
      if (!W) return;
      var r0 = Math.min(W, H) * 0.13, g, i;
      c.globalCompositeOperation = "lighter";
      /* дальнее свечение */
      g = c.createRadialGradient(cx, cy, 0, cx, cy, R * 0.8);
      g.addColorStop(0, "rgba(169,139,255,.3)");
      g.addColorStop(0.5, "rgba(120,80,255,.1)");
      g.addColorStop(1, "rgba(120,80,255,0)");
      c.fillStyle = g;
      c.fillRect(0, 0, W, H);
      /* кольца тоннеля: чем дальше от центра, тем шире и мягче */
      for (i = 0; i < RINGS; i++) {
        var s = (i / RINGS + hole.time * 0.1) % 1;
        var r = r0 + (R - r0) * Math.pow(s, 1.8), half = r * 0.22 + 4;
        var alpha = Math.min(1, s * 4) * (1 - s) * 0.5;
        g = c.createRadialGradient(cx, cy, Math.max(0, r - half), cx, cy, r + half);
        g.addColorStop(0, "rgba(" + RING_COLORS[i % 3] + ",0)");
        g.addColorStop(0.5, "rgba(" + RING_COLORS[i % 3] + "," + alpha.toFixed(3) + ")");
        g.addColorStop(1, "rgba(" + RING_COLORS[i % 3] + ",0)");
        c.fillStyle = g;
        c.fillRect(0, 0, W, H);
      }
      c.globalCompositeOperation = "source-over";
    };

    function tick(now) {
      if (!hole.on) return;
      requestAnimationFrame(tick);
      hole.time += hole.last ? Math.min(0.1, (now - hole.last) / 1000) * 3 : 0;
      hole.last = now;
      hole.draw();
    }
    button.addEventListener("mouseenter", function () {
      if (hole.on || still.matches) return;
      hole.on = true; hole.last = 0;
      requestAnimationFrame(tick);
    });
    button.addEventListener("mouseleave", function () { hole.on = false; });
    /* холст перемеряется при любой смене размера кнопки: угловая кнопка сужается при переезде,
       и градиент, нарисованный под прежнюю ширину, иначе остаётся сплющенным */
    if (window.ResizeObserver) new ResizeObserver(function () {
      if (canvas.offsetWidth !== hole.W || canvas.offsetHeight !== hole.H) hole.size();
    }).observe(canvas);
    holes = holes || [];
    holes.push(hole);
    return hole;
  }

  /* ---------- Лента ----------
     В потоке по очереди: карта историй, окно истории, разрыв, окно истории, разрыв и так далее. */

  /* окно истории: наибольшая ширина, колонка текста внутри, наименьшее поле по бокам, px */
  var SHEET = 1100;
  var TEXT = 640;
  var SIDE_MIN = 180;
  var EDGE = 24;

  var reader = h("div", "reader");
  reader.setAttribute("aria-label", "Истории");
  document.body.appendChild(reader);

  var sheets = [];   /* окна историй в ленте: {node, el} */
  var mapEl = null;

  function sheetWidth(W) { return narrow.matches ? W : Math.min(SHEET, W - 2 * SIDE_MIN); }

  /* Первый экран: заголовок — на 10 колонок 12-колоночной сетки (поля EDGE, промежутки GUTTER): кегль
     подбирается так, чтобы строка заняла всю эту ширину (fitTitle). Абзац той же ширины — текст с главной
     (src/index.njk), конец переписан под нарратив. Сразу под ними — карта историй. */
  var GUTTER = 24;
  var HERO_TEXT = "Яндекс начинался с поисковика, который понимал русский язык, а вырос в десятки сервисов, которыми пользуются каждый день. Здесь 30 историй о том, как появлялись продукты, откуда брались названия и почему странные решения оказывались верными.";
  var intro = h("section", "intro");
  var heroBox = intro.appendChild(h("div", "intro__hero")).appendChild(h("div", "reader__hero-box"));
  var heroTitle = heroBox.appendChild(h("h1", "reader__hero-title", "30 историй Яндекса"));
  var heroText = heroBox.appendChild(h("p", "reader__hero-text", HERO_TEXT));
  document.body.insertBefore(intro, reader);

  function fitTitle() {
    var W = document.documentElement.clientWidth;
    var col = (W - 2 * EDGE - 11 * GUTTER) / 12;
    var span = 10 * col + 9 * GUTTER;
    heroTitle.style.width = span.toFixed(1) + "px";
    heroText.style.width = span.toFixed(1) + "px";
    /* карта историй — той же ширины, что заголовок */
    if (mapEl && !narrow.matches) mapEl.style.width = span.toFixed(1) + "px";
    else if (mapEl) mapEl.style.width = "";
    /* ширина строки при кегле 100 px → нужный кегль */
    heroTitle.style.fontSize = "100px";
    var probe = document.createRange();
    probe.selectNodeContents(heroTitle);
    var k = span / probe.getBoundingClientRect().width;
    heroTitle.style.fontSize = (100 * k * 0.995).toFixed(1) + "px";
  }

  /* ---------- Звёздное небо и линии ----------
     Постоянный слой под всей страницей (холст во весь экран). В покое — звёзды: мелкие квадратики 1–4 px,
     места с постоянным зерном, слегка мерцают. Три слоя глубины: при прокрутке ближние едут быстрее
     дальних (доля STAR_DEPTH от прокрутки), по вертикали небо зациклено.
     При прокрутке звёзды вытягиваются в линии, и линии сходятся в одной точке — как перед прыжком
     в гиперпространство. Точка схода лежит на вертикали через центр экрана, позади по ходу движения
     (листаем вниз — сверху): линии расходятся туда, куда летим. На малой скорости она очень далеко за
     экраном (VANISH_FAR высот экрана), и линии почти параллельны; чем быстрее, тем она ближе: на скорости
     VANISH_SPEED px/с — вдвое ближе. При обычной прокрутке она так и остаётся далеко; к экрану подходит
     только в прыжке (jump), где скорость огромная. Дальше от точки схода — линия длиннее.
     У каждой темы своя графика (SKY): космос — тонкие светящиеся линии трёх цветов и звёзды в покое;
     жёлтая — широкие белые и чёрные полосы; светло-серая — очень тонкие полупрозрачные тёмные линии, длиннее.
     На жёлтой и серой в покое ничего нет: линии появляются только в движении. skyEra (0…2) — какая тема
     сейчас, дробное значение — переход: цвет, толщина и остальное плавно меняются от одной графики
     к другой (и при прокрутке между десятилетиями, и в прыжке).
     vel — сглаженная скорость прокрутки, jumpVel — скорость прыжка, skyShift — путь, который звёзды
     пролетели в прыжках. */
  var STAR_AREA = 9000;                 /* одна звезда на столько px² экрана */
  var STAR_DEPTH = [0.05, 0.12, 0.24];
  var STREAK = 0.04, STREAK_MAX = 220;  /* длина линии: px на px/с скорости (на ближнем слое) и предел */
  var VANISH_FAR = 60, VANISH_SPEED = 4500;
  /* графика по темам: colors — цвета линий; толщина = размер звезды × mult + add; glow — свечение, px;
     rest — видимость в покое; alpha — непрозрачность линий; long — во сколько раз линии длиннее */
  var SKY = [
    { colors: [[255, 255, 255], [255, 216, 77], [169, 139, 255]], mult: 1, add: 0, glow: 6, rest: 1, alpha: 1, long: 1 },
    { colors: [[255, 255, 255], [20, 20, 20]], mult: 5, add: 6, glow: 0, rest: 0, alpha: 1, long: 1 },
    { colors: [[26, 26, 26]], mult: 0, add: 0.6, glow: 0, rest: 0, alpha: 0.3, long: 1.8 },
  ];
  var sky = document.createElement("canvas");
  sky.className = "sky";
  sky.setAttribute("aria-hidden", "true");
  var skyCtx = sky.getContext("2d");
  document.body.insertBefore(sky, intro);
  var stars = [], skyW = 0, skyH = 0, skyEra = 0;

  function buildSky(W, H) {
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    skyW = W; skyH = H;
    sky.width = Math.round(W * dpr); sky.height = Math.round(H * dpr);
    skyCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var rnd = random(23);
    stars = [];
    for (var i = 0, n = Math.round(W * H / STAR_AREA); i < n; i++) {
      var size = 1 + Math.floor(Math.pow(rnd(), 2.2) * 4);
      stars.push({
        x: rnd() * W, y: rnd() * H, size: size,
        /* крупные звёзды — ближние */
        depth: STAR_DEPTH[Math.min(2, Math.floor((size - 1) / 1.5 + rnd() * 0.8))],
        pick: Math.floor(rnd() * 60),
        blink: 0.4 + rnd() * 1.2, phase: rnd() * 6.28,
      });
    }
  }

  function drawSky(now) {
    var c = skyCtx;
    c.clearRect(0, 0, skyW, skyH);
    if (!stars.length) return;
    var v = still.matches ? 0 : vel + jumpVel, a = Math.abs(v);
    /* две соседние графики и доля перехода между ними */
    var e = Math.max(0, Math.min(SKY.length - 1, skyEra));
    var A = SKY[Math.floor(e)], B = SKY[Math.min(SKY.length - 1, Math.floor(e) + 1)], f = e - Math.floor(e);
    var rest = lerp(A.rest, B.rest, f);
    if (rest <= 0.01 && a < 1) return;
    var cap = STREAK_MAX * (1 + 2 * jumpK) * lerp(A.long, B.long, f);
    var wrap = skyH + 3 * STREAK_MAX;
    var time = (now || performance.now()) / 1000;
    /* точка схода: расстояние от центра экрана, px; позади по ходу движения */
    var far = VANISH_FAR * skyH / (1 + Math.pow(a / VANISH_SPEED, 2));
    var vx = skyW / 2, vy = skyH / 2 - (v >= 0 ? far : -far);
    var mult = lerp(A.mult, B.mult, f), add = lerp(A.add, B.add, f);
    c.shadowBlur = lerp(A.glow, B.glow, f);
    c.lineCap = "butt";
    stars.forEach(function (st) {
      var y = st.y * wrap / skyH - (still.matches ? 0 : (sy + skyShift) * st.depth);
      y = ((y % wrap) + wrap) % wrap - 1.5 * STREAK_MAX;
      var x0 = st.x + st.size / 2, y0 = y + st.size / 2;
      var dx = x0 - vx, dy = y0 - vy, d = Math.hypot(dx, dy) || 1;
      /* предел длины мягкий: линия подходит к нему плавно и так же плавно укорачивается */
      var len = cap * (1 - Math.exp(-a * STREAK * lerp(A.long, B.long, f) * st.depth / STAR_DEPTH[2] * Math.min(2, d / (far + skyH / 2)) / cap));
      var twinkle = still.matches ? 1 : 0.72 + 0.28 * Math.sin(time * st.blink + st.phase);
      var alpha = lerp(rest * twinkle, lerp(A.alpha, B.alpha, f), clamp01(len / 12));
      if (alpha <= 0.01) return;
      var ca = A.colors[st.pick % A.colors.length], cb = B.colors[st.pick % B.colors.length];
      var color = "rgb(" + Math.round(lerp(ca[0], cb[0], f)) + "," + Math.round(lerp(ca[1], cb[1], f)) + "," + Math.round(lerp(ca[2], cb[2], f)) + ")";
      c.globalAlpha = alpha;
      c.fillStyle = c.strokeStyle = c.shadowColor = color;
      if (len < 1) { c.fillRect(st.x, y, st.size, st.size); return; }
      /* звезда летит к точке схода — хвост тянется от неё, в сторону движения страницы */
      c.lineWidth = Math.max(0.5, st.size * mult + add);
      c.beginPath();
      c.moveTo(x0 - dx / d * st.size / 2, y0 - dy / d * st.size / 2);
      c.lineTo(x0 + dx / d * len, y0 + dy / d * len);
      c.stroke();
    });
    c.globalAlpha = 1;
  }
  setInterval(function () { if (!ticking && !document.hidden && !still.matches) drawSky(); }, 125);

  /* ---------- Прыжок ----------
     Переход к далёкой истории выглядит как очень быстрая прокрутка к ней, но всю дорогу страница
     не проезжает. Содержимое срывается с места в сторону цели и тает (первая треть, JUMP_RUN экрана пути);
     пока его не видно, страница встаёт за JUMP_RUN экрана до цели; в последней трети содержимое
     проявляется и, тормозя, доезжает до места. Эффект — на фоне: всё это время звёзды несутся со скоростью
     до JUMP_SPEED px/с и вытягиваются в линии, которые сходятся в одной точке (drawSky). Фон и графика
     линий за время прыжка плавно переходят от темы исходного места к теме цели (theme).
     jumpK (0…1) — насколько прыжок в разгаре. При prefers-reduced-motion страница просто встаёт на место. */
  /* разгон короткий (доля JUMP_IN времени), торможение длинное и мягкое (доля JUMP_OUT) */
  var JUMP_MS = 1700, JUMP_IN = 0.24, JUMP_OUT = 0.58, JUMP_RUN = 0.8, JUMP_SPEED = 36000;
  /* короткий прыжок (через одну-две истории): доля длительности и доля скорости звёзд */
  var JUMP_SHORT = { ms: 0.55, speed: 0.4 };
  var jumping = null, jumpK = 0, jumpVel = 0, skyShift = 0;

  /* куда прокрутить, чтобы окно истории встало у верха экрана */
  function topOf(el) { return el.getBoundingClientRect().top + window.scrollY - window.innerHeight * 0.08; }

  function jump(el, short) {
    if (still.matches) { window.scrollTo(0, topOf(el)); return; }
    if (jumping) return;
    var from = window.scrollY, to = topOf(el);
    jumping = {
      start: performance.now(), last: 0, el: el, from: from, dir: to >= from ? 1 : -1,
      ms: JUMP_MS * (short ? JUMP_SHORT.ms : 1), speed: JUMP_SPEED * (short ? JUMP_SHORT.speed : 1),
      run: Math.min(JUMP_RUN * window.innerHeight, Math.abs(to - from) / 2),
      era0: skyEra, era1: eraOf((sheets.filter(function (s) { return s.el === el; })[0] || {}).node || { year: 0 }), p: 0,
    };
    requestAnimationFrame(jumpFrame);
  }

  function jumpFrame(now) {
    var j = jumping;
    if (!j) return;
    /* время кадра бывает чуть раньше начала прыжка */
    var p = Math.min(1, Math.max(0, (now - j.start) / j.ms));
    var dt = j.last ? Math.min(0.1, (now - j.last) / 1000) : 0;
    j.last = now;
    j.p = p;
    var a = clamp01(p / JUMP_IN), b = clamp01((1 - p) / JUMP_OUT), y;
    var sa = a * a * (3 - 2 * a), sb = b * b * (3 - 2 * b);
    /* скорость звёзд: быстро набирается и долго, с длинным хвостом, затухает */
    jumpK = Math.min(sa, Math.pow(sb, 1.7));
    /* содержимое проявляется раньше, чем затихают линии, — к концу оно уже на виду и доезжает */
    var hidden = Math.min(sa, clamp01(sb * 1.6));
    if (p < 0.35) {
      /* разгон: содержимое уезжает в сторону цели */
      y = j.from + j.dir * j.run * a * a * a;
    } else {
      /* торможение у цели: остаток пути тает плавно, без обрыва в конце; место цели меряется
         на каждом кадре — лента могла чуть сдвинуться */
      y = topOf(j.el) - j.dir * j.run * Math.pow(b, 4);
    }
    jumpVel = j.dir * j.speed * jumpK;
    skyShift += jumpVel * dt;
    reader.style.opacity = intro.style.opacity = (1 - hidden).toFixed(3);
    window.scrollTo(0, y);
    if (p >= 1) {
      jumping = null;
      jumpK = 0; jumpVel = 0;
      /* близкий прыжок мог оставить большую кнопку на экране — после переезда угловой это проверится */
      setTimeout(cornerSync, 50);
      reader.style.opacity = intro.style.opacity = "";
      window.scrollTo(0, topOf(j.el));
    }
    frame();
    if (jumping) requestAnimationFrame(jumpFrame);
  }

  /* В конце первой истории — две картинки в две колонки, под каждой вопрос-ссылка на свою историю */
  var STORY_LINKS = data.links || {};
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

  /* ---------- Разрывы между историями ----------
     Разрыв — ровно один экран. Сверху маленькая карта историй, под ней — самодостаточные объекты только
     что прочитанной истории (data.gaps, собирает narrative-v1.11tydata.js): событие, технология или
     продукт, человек, эволюция логотипа; под каждым подпись. Историй они не открывают.
     Композиции простые: один объект — по центру; два — рядом; три — рядом, средний крупнее; четыре —
     рядом; пять — рядом, средний крупнее. Крупным в середину встаёт первый объект списка (события идут
     раньше технологий). Люди — ровной сеткой по шесть в строке, размеры чуть разные (PEOPLE_SIZE).
     Размеры и расстановка — в narrative.css (.scene_*). Если объектов нет, в разрыве только карта. */
  var GAPS = data.gaps || {};
  var PEOPLE_SIZE = [0.88, 1.08];

  function makeObject(o) {
    var el = h("figure", "obj obj_" + o.kind);
    var screen = el.appendChild(h("span", "obj__screen"));
    var ratio = LOGO_RATIO, title = o.title;
    if (o.kind === "logo") {
      screen.appendChild(logoCanvas);
      title = "Эволюция логотипа";
    } else {
      var t = { w: o.w, h: o.h, plain: o.plain }, area = screenOf(t);
      if (o.plain) el.classList.add("obj_plain");
      var img = screen.appendChild(h("img", "obj__image"));
      img.alt = "";
      img.loading = "lazy";
      place(img, t, area);
      img.src = o.src;
      ratio = area.w / area.h;
    }
    el.style.setProperty("--ratio", ratio.toFixed(4));
    var cap = el.appendChild(h("figcaption", "obj__caption"));
    if (title) cap.appendChild(h("b", null, title));
    if (o.text) cap.appendChild(h("span", null, o.text));
    return el;
  }

  function scene(list, seed) {
    var n = list.length, people = list[0].kind === "person";
    var box = h("div", people ? "scene scene_people" : "scene scene_row scene_" + Math.min(n, 5));
    var rnd = random(47 + seed);
    /* нечётное число: первый объект — в середину, крупно */
    var mid = !people && n % 2 === 1 ? (Math.min(n, 5) - 1) / 2 : -1;
    var rest = mid >= 0 ? list.slice(1, 5) : list.slice(0, people ? list.length : 4);
    if (mid >= 0) rest.splice(mid, 0, list[0]);
    rest.forEach(function (o, i) {
      var el = box.appendChild(makeObject(o));
      if (i === mid) el.classList.add("obj_big");
      if (people) el.style.setProperty("--k", (PEOPLE_SIZE[0] + rnd() * (PEOPLE_SIZE[1] - PEOPLE_SIZE[0])).toFixed(3));
    });
    return box;
  }

  function gapAfter(node) {
    var el = h("div", "reader__gap");
    el.appendChild(buildMap(true, node));
    var list = GAPS[node.label];
    if (list && list.length) el.appendChild(scene(list, order.indexOf(node)));
    else el.classList.add("reader__gap_empty");
    return el;
  }

  /* Короткие истории (без полного текста) удлинены выдуманным для прототипа блоком: подзаголовок и
     текст из filler.json — абзацы, подзаголовки, списки и цитаты. Блок встаёт после описания истории, перед списком материалов.
     Истории с полным текстом не трогаются. */
  var FILLER = data.filler || {};
  var FILLER_TITLE = "А это выдуманный для прототипа блок текста";
  function addFiller(body, node) {
    var list = FILLER[node.label], root = body.shadowRoot;
    var article = root && root.querySelector("article.story");
    if (!list || !article || document.querySelector('template.story-text[data-story="' + node.label + '"]')) return;
    var section = h("section", "story__filler");
    section.appendChild(h("h2", null, FILLER_TITLE));
    /* элемент — абзац (строка), подзаголовок {h}, цитата {q} или список {list} */
    list.forEach(function (item) {
      if (typeof item === "string") section.appendChild(h("p", null, item));
      else if (item.h) section.appendChild(h("h3", null, item.h));
      else if (item.q) section.appendChild(h("blockquote")).appendChild(h("p", null, item.q));
      else if (item.list) {
        var ul = section.appendChild(h("ul"));
        item.list.forEach(function (li) { ul.appendChild(h("li", null, li)); });
      }
    });
    article.insertBefore(section, article.querySelector(".story__sources"));
  }

  /* Оформление текста истории в нарративе. Сам текст лежит в shadow DOM со стилями story.css, общими
     с плитками v1–v4; здесь к ним добавляется свой слой (STORY_CSS), а поля окна — в narrative.css:
     левое поле такое же, как верхнее; заголовок сильно крупнее и шире колонки, подпись над ним чуть
     крупнее; основной кегль 20/29 вместо 16/23; колонка 680 px вместо 520 — справа остаётся широкое поле;
     блок метаданных — во всю ширину окна, в две половины (addTop). */
  var STORY_CSS = [
    ":host { --size-m: 20px; --line-m: 29px; --size-l: 88px; --line-l: .96; --gap: 19px; --section: 52px; }",
    ".story > *:not(figure):not(.longread__pair):not(.longread__with-note) { max-width: 680px; }",
    ".story > .story__head:not(figure):not(.longread__pair):not(.longread__with-note) { max-width: 900px; }",
    ".story__title { letter-spacing: -.015em; text-wrap: balance; }",
    ".story__head .label { margin-bottom: 22px; font-size: 15px; line-height: 20px; }",
    ".story figcaption { max-width: 680px; }",
    "@container story (min-width: 701px) { .longread__with-note { grid-template-columns: minmax(0, 680px) 160px; } }",
    "@container story (max-width: 700px) { :host { --size-m: 18px; --line-m: 26px; --size-l: 48px; --line-l: 1; } }",
    /* верх истории: две равные половины во всю ширину окна — метаданные и колонка блоков (storyAside) */
    ".story > .story__top:not(figure):not(.longread__pair):not(.longread__with-note) { max-width: none; }",
    ".story__top { display: grid; grid-template-columns: 1fr 1fr; column-gap: 40px; align-items: start; }",
    ".story__top .story__meta { margin: 0; }",
    /* колонка блоков: без плашек, блоки разделены линейками */
    ".aside { display: block; border-top: 1px solid var(--rule, rgba(58, 58, 56, .18)); }",
    ".aside__block { box-sizing: border-box; display: block; width: 100%; margin: 0; padding: 9px 0 11px; border: 0; border-bottom: 1px solid var(--rule, rgba(58, 58, 56, .18)); border-radius: 0; background: none; color: inherit; font: var(--size-s)/var(--line-s) var(--sans); letter-spacing: .01em; text-align: left; }",
    ".aside__label { display: block; margin-bottom: 5px; font-size: 10px; line-height: 14px; letter-spacing: .075em; text-transform: uppercase; color: var(--muted); }",
    ".aside__text { display: block; font: 13px/18px var(--sans); }",
    ".aside__date { display: inline; margin-right: .5em; font: 500 13px/18px var(--sans); letter-spacing: 0; }",
    ".aside__date + .aside__text { display: inline; }",
    ".aside__people { display: flex; flex-wrap: wrap; gap: 6px 14px; }",
    ".aside__person { display: flex; align-items: center; gap: 7px; font: 13px/16px var(--sans); }",
    ".aside__face { position: relative; flex: none; width: 28px; height: 28px; overflow: hidden; border-radius: 50%; background: #000; }",
    ".aside__face img, .aside__thumb img { position: absolute; display: block; max-width: none; }",
    /* ссылка на историю: наведение включается сразу, возвращается плавно */
    "button.aside__block { display: flex; align-items: center; gap: 12px; cursor: pointer; }",
    ".aside__thumb { position: relative; flex: none; width: 52px; overflow: hidden; border-radius: 2px; background: #000; }",
    ".aside__link { flex: 1; min-width: 0; }",
    ".aside__link .aside__label { margin-bottom: 2px; }",
    ".aside__title { display: inline; font: 500 14px/18px var(--sans); text-decoration: underline; text-decoration-color: rgba(58, 58, 56, .3); text-underline-offset: 3px; transition: text-decoration-color .4s ease; }",
    "button.aside__block:hover .aside__title { text-decoration-color: currentColor; transition-duration: 0s; }",
    ".aside__year { display: inline; margin-left: .5em; color: var(--muted); font-size: 13px; }",
    "@container story (max-width: 700px) { .story__top { grid-template-columns: 1fr; row-gap: 28px; } }",
  ].join("\n");

  /* ---------- Верх истории: метаданные и колонка блоков ----------
     Блок метаданных стоит во всю ширину окна и делится на две равные половины: слева — год, юнит, герои
     и технологии, как раньше; справа — компактная колонка из двух–четырёх блоков через линейки, собранных из связей
     истории (storyAside):
       — люди истории, у которых есть портрет, — кружочками с именами;
       — событие, связанное с историей, — дата и текст;
       — ссылка на связанную историю — ту, с которой больше всего общих героев и технологий;
       — ссылка на следующую историю по годам (если блоков меньше четырёх и она не совпала со связанной);
       — если блоков меньше двух — место истории в ленте и ссылка на предыдущую.
     Ссылки ведут к истории в ленте (open). */
  var FACES = {};
  Object.keys(data.gaps || {}).forEach(function (k) {
    data.gaps[k].forEach(function (o) { if (o.kind === "person") FACES[o.title] = o; });
  });
  function bare(ref) { return String(ref).replace(/\?$/, ""); }

  function crop(box, t) {
    var img = box.appendChild(h("img"));
    img.alt = "";
    img.loading = "lazy";
    var area = screenOf(t);
    box.style.aspectRatio = (area.w / area.h).toFixed(4);
    place(img, t, area);
    img.src = t.src;
    return box;
  }

  function related(node) {
    var a = node.story, best = null, score = 0;
    order.forEach(function (n) {
      if (n === node) return;
      var b = n.story, v = 0;
      a.heroes.forEach(function (x) { if (b.heroes.map(bare).indexOf(bare(x)) >= 0) v += 2; });
      a.techs.forEach(function (x) { if (b.techs.indexOf(x) >= 0) v += 1; });
      /* при равном счёте — ближайшая по годам */
      if (v > score || (v === score && v > 0 && Math.abs(n.year - node.year) < Math.abs(best.year - node.year))) { score = v; best = n; }
    });
    return best;
  }

  function linkBlock(label, target) {
    var b = h("button", "aside__block");
    b.type = "button";
    var t = data.tiles["story:" + target.label];
    if (t) crop(b.appendChild(h("span", "aside__thumb")), t);
    var box = b.appendChild(h("span", "aside__link"));
    box.appendChild(h("span", "aside__label", label));
    box.appendChild(h("span", "aside__title", target.story.title || target.label));
    box.appendChild(h("span", "aside__year", String(target.year)));
    b.addEventListener("click", function () { open(target); });
    return b;
  }

  function storyAside(node) {
    var aside = h("aside", "aside"), s = node.story;
    var faces = s.heroes.map(bare).filter(function (name) { return FACES[name]; }).slice(0, 4);
    if (faces.length) {
      var people = aside.appendChild(h("div", "aside__block"));
      people.appendChild(h("span", "aside__label", faces.length > 1 ? "Люди этой истории" : "Человек этой истории"));
      var row = people.appendChild(h("div", "aside__people"));
      faces.forEach(function (name) {
        var one = row.appendChild(h("span", "aside__person"));
        crop(one.appendChild(h("span", "aside__face")), FACES[name]);
        one.appendChild(h("span", null, name));
      });
    }
    var event = (data.events || []).filter(function (e) { return e.stories.map(bare).indexOf(node.label) >= 0; })
      .sort(function (x, y) { return Math.abs(x.year - node.year) - Math.abs(y.year - node.year); })[0];
    if (event) {
      var ev = aside.appendChild(h("div", "aside__block"));
      ev.appendChild(h("span", "aside__label", "В это время"));
      ev.appendChild(h("span", "aside__date", event.date));
      ev.appendChild(h("span", "aside__text", event.text));
    }
    var rel = related(node), next = order[order.indexOf(node) + 1];
    if (rel) aside.appendChild(linkBlock("Связанная история", rel));
    if (next && next !== rel && aside.children.length < 4) aside.appendChild(linkBlock("Дальше по времени", next));
    /* у истории без связей блоков не хватает: добираем до двух местом в ленте и предыдущей историей */
    var at = order.indexOf(node), prev = order[at - 1];
    if (aside.children.length < 2) {
      var where = h("div", "aside__block");
      where.appendChild(h("span", "aside__label", "Место в ленте"));
      where.appendChild(h("span", "aside__date", (at + 1) + " из " + order.length));
      where.appendChild(h("span", "aside__text", at === order.length - 1 ? "Это последняя история по времени." : "Истории идут по годам, от 1990-х к 2020-м."));
      aside.insertBefore(where, aside.firstChild);
    }
    if (aside.children.length < 2 && prev && prev !== rel) aside.appendChild(linkBlock("Раньше по времени", prev));
    return aside;
  }

  function addTop(body, node) {
    var root = body.shadowRoot, meta = root && root.querySelector(".story__meta");
    if (!meta) return;
    var top = h("div", "story__top");
    meta.parentNode.insertBefore(top, meta);
    top.appendChild(meta);
    top.appendChild(storyAside(node));
  }

  function addSheet(node) {
    var el = h("article", "reader__sheet");
    el.dataset.story = node.label + ", " + node.year;
    el.appendChild(core.render(node));
    if (el.firstChild.shadowRoot) el.firstChild.shadowRoot.appendChild(h("style", null, STORY_CSS));
    addFiller(el.firstChild, node);
    addTop(el.firstChild, node);
    var links = storyLinks(node);
    if (links) el.appendChild(links);
    reader.appendChild(el);
    reader.appendChild(gapAfter(node));
    /* сколько секунд нужно на чтение: по числу слов в тексте (текст лежит в shadow DOM) */
    var body = el.firstChild, words = ((body.shadowRoot || body).textContent || "").trim().split(/\s+/).length;
    sheets.push({ node: node, el: el, need: Math.min(READ_MAX, Math.max(READ_MIN, words / READ_WPM * 60)), time: 0 });
  }

  /* Лента готова с самого начала и больше не меняется: карта, за ней все истории по годам */
  function startRibbon() {
    reader.textContent = "";
    sheets = [];
    mapEl = reader.appendChild(h("div", "reader__nav"));
    mapEl.appendChild(buildMap(false, null));
    fitTitle();
    order.forEach(addSheet);
    document.body.classList.add("is-reading");
  }

  /* Где мы сейчас в ленте: номер истории, которая занимает середину экрана или уже пройдена последней;
     −1 — начало страницы, до первой истории */
  function hereIndex() {
    var mid = window.innerHeight / 2, at = -1;
    sheets.forEach(function (s, i) { if (s.el.getBoundingClientRect().top <= mid) at = i; });
    return at;
  }

  /* Переход на steps историй от текущего места к элементу el. Гиперпрыжок нужен, только когда цель
     не соседняя: к соседней странице просто едет обычной прокруткой; через одну-две истории — короткий
     прыжок; дальше — полный. Лента при этом не меняется. */
  function travel(el, steps) {
    if (jumping) return;
    if (steps <= 1) window.scrollTo({ top: Math.max(0, topOf(el)), behavior: still.matches ? "auto" : "smooth" });
    else jump(el, steps <= 3);
  }

  function open(node) {
    var at = order.indexOf(node), s = sheets[at];
    if (s) travel(s.el, Math.abs(at - hereIndex()));
  }

  /* учёт чтения: время идёт у истории, которая занимает середину экрана */
  var READ_STEP = 0.5;
  setInterval(function () {
    if (document.hidden || jumping) return;
    var H = window.innerHeight;
    sheets.forEach(function (s) {
      if (read.has(s.node.label)) return;
      var r = s.el.getBoundingClientRect();
      if (r.top > H / 2 || r.bottom < H / 2) return;
      s.time += READ_STEP;
      if (s.time >= s.need) markRead(s.node);
    });
  }, READ_STEP * 1000);

  /* Escape: к разрыву сразу за открытой историей */
  function closeReader() {
    var s = reading.sheet, g = s && s.el.nextSibling;
    if (!g) return;
    window.scrollTo({ top: g.getBoundingClientRect().top + window.scrollY, behavior: still.matches ? "auto" : "smooth" });
  }

  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function lerp(a, b, t) { return a + (b - a) * t; }

  /* ---------- Прокрутка ----------
     Всё лежит в потоке и едет с настоящей прокруткой. Для звёзд считаются sy — прокрутка (при LAG > 0
     она догоняла бы настоящую с опозданием; сейчас опоздание выключено), speed — её скорость, px/с,
     и vel — скорость, сглаженная за VEL_EASE секунд: после остановки линии звёзд плавно укорачиваются. */
  var LAG = 0, VEL_EASE = 0.14;
  var sy = window.scrollY, lag = 0, speed = 0, vel = 0, lastTick = 0, ticking = false;

  function tick(now) {
    ticking = false;
    var target = window.scrollY;
    var dt = lastTick ? Math.min(0.1, (now - lastTick) / 1000) : 1 / 60;
    lastTick = now;
    var prev = sy;
    if (still.matches || LAG <= 0) sy = target;
    else sy += (target - sy) * (1 - Math.exp(-dt / LAG));
    if (Math.abs(target - sy) < 0.5) sy = target;
    /* перемещение страницы в прыжке скоростью прокрутки не считается: у прыжка своя (jumpVel) */
    speed = jumping ? 0 : (sy - prev) / dt;
    vel += (speed - vel) * (1 - Math.exp(-dt / VEL_EASE));
    lag = target - sy;
    frame();
    if (sy !== target || Math.abs(vel) > 8) schedule(); else { lastTick = 0; speed = 0; vel = 0; drawSky(); }
  }

  function schedule() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(tick);
  }

  var reading = { t: 0, sheet: null };

  /* ---------- Окно истории «дышит» ----------
     Въезжая снизу, окно чуть крупнее (ближе к зрителю) и встаёт в свой размер, пока поднимается.
     Дочитанное (низ выше 60% экрана) чуть отодвигается назад — уменьшается, и сверху на него наезжает
     чёрный туман. Только transform и прозрачность (narrative.css). */
  var SHEET_NEAR = 1.04, SHEET_FAR = 0.94, SHEET_FOG = 0.7;

  function breathe(s, real, H) {
    if (still.matches) return;
    var enter = clamp01((real.top - 0.25 * H) / (0.75 * H));
    var leave = clamp01((0.6 * H - real.bottom) / (0.6 * H));
    if (real.top > H || real.bottom < 0) { enter = 0; leave = 0; }
    var k = leave > 0 ? 1 + (SHEET_FAR - 1) * leave : 1 + (SHEET_NEAR - 1) * enter;
    var key = k.toFixed(4) + (leave > 0 ? "b" : "t") + fogK.toFixed(2);
    if (s.breath === key) return;
    s.breath = key;
    var st = s.el.style;
    st.setProperty("--k", k.toFixed(4));
    /* въезжает — растёт от верхнего края, уходит — сжимается к нижнему */
    st.setProperty("--oy", leave > 0 ? "100%" : "0%");
    st.setProperty("--fog", (SHEET_FOG * leave * fogK).toFixed(3));
  }

  /* ---------- Уход к настоящему ----------
     Стилизация нужна прошлому: чёрный космос, свечение, звёзды. Чем ближе к настоящему, тем дальше
     рассказчик отходит в сторону. Тем три: до 2009 года — чёрный космос со звёздами и свечением;
     2010-е — жёлтый фон, свечение окон гаснет, у линий на фоне своя графика (SKY); 2020-е — светло-серый фон и белое окно истории
     (серый, а не белый, чтобы окно на нём не терялось). На жёлтом и сером шапка — в обычной светлой теме,
     картинки объектов — без смешивания с фоном (класс is-light).
     Тема — по десятилетию истории, которая сейчас на экране: пока разрыв перед историей поднимается
     по экрану, оформление плавно переходит к её десятилетию (era: 0…2). Наверху страницы — всегда космос.
     Цвета — THEME_BG, окно истории — narrative.css. */
  var THEME_BG = [[0, 0, 0], [255, 204, 0], [226, 226, 223]];
  var themeKey = "", fogK = 1;
  var headerEl = document.querySelector(".header");
  var logoEl = document.querySelector(".header .logo");
  var menuEl = document.querySelector(".header .menu-services");

  /* светлая часть начинается не с 2020 года, а с истории LIGHT_FROM и идёт до конца ленты */
  var LIGHT_FROM = "Яндекс Еда";
  var lightAt = order.map(function (n) { return n.label; }).indexOf(LIGHT_FROM);
  function eraOf(node) {
    var at = order.indexOf(node);
    if (lightAt >= 0 && at >= lightAt) return 2;
    return node.year <= 2009 ? 0 : 1;
  }

  function theme(H) {
    var era = 0;
    sheets.forEach(function (s) {
      var before = s.el.previousSibling;
      var top = (before && before !== mapEl ? before : s.el).getBoundingClientRect().top + lag;
      if (top < 0.9 * H) era = lerp(era, eraOf(s.node), clamp01((0.9 * H - top) / (0.9 * H)));
    });
    /* в прыжке тема идёт от исходной к целевой, а не по месту страницы, которую переставили */
    if (jumping) era = lerp(jumping.era0, jumping.era1, jumping.p * jumping.p * (3 - 2 * jumping.p));
    skyEra = era;
    var e1 = clamp01(era), e2 = clamp01(era - 1);
    var key = e1.toFixed(3) + "," + e2.toFixed(3);
    if (key === themeKey) return;
    themeKey = key;
    var bg = THEME_BG[0].map(function (c, i) {
      return Math.round(lerp(lerp(c, THEME_BG[1][i], e1), THEME_BG[2][i], e2));
    });
    var color = "rgb(" + bg.join(",") + ")";
    document.body.style.backgroundColor = document.documentElement.style.backgroundColor = color;
    /* свечение окон, звёзды и чёрный туман гаснут к 2010-м; окно белеет к 2020-м */
    document.body.style.setProperty("--glow", (1 - e1).toFixed(3));
    document.body.style.setProperty("--light", e2.toFixed(3));
    fogK = 1 - e1;
    var light = e1 > 0.5;
    document.body.classList.toggle("is-light", light);
    if (headerEl) { headerEl.classList.toggle("header_theme_dark", !light); headerEl.classList.toggle("header_theme_black", light); }
    if (logoEl) { logoEl.classList.toggle("logo_theme_white", !light); logoEl.classList.toggle("logo_theme_black", light); }
    if (menuEl) { menuEl.classList.toggle("menu-services_theme_white", !light); menuEl.classList.toggle("menu-services_theme_black", light); }
  }

  /* ---------- Свой скроллбар ----------
     Тонкая полоса справа у края, по середине экрана; высота — чтобы в ячейку помещалась строка подписи. Показывает прогресс по историям:
     начало страницы — одна доля, каждая история вместе с разрывом после неё — ещё по одной, какой бы
     длины история ни была. При наведении полоса раскрывается до 1rem: она покрашена по зонам страницы
     (космос — чёрный, 2010-е — жёлтый, 2020-е — светло-серый) и расчерчена на ячейки — начало и по одной
     на историю; слева от каждой ячейки подпись — название истории; ячейка нажимается и ведёт к своему месту. Настоящая полоса браузера спрятана (narrative.css). */
  /* короткие названия для подписей ячеек */
  var BAR_NAMES = {
    "Директ: запуск": "Директ", "Директ: оплата за клик": "Оплата за клик", "Имя «Яндекс»": "Имя",
    "Яндекс.WiFi": "Вайфай", "Яндекс Браузер": "Браузер", "Толока — народное обучение ИИ": "Толока",
    "Погода и Метеум": "Погода", "Беспилотник к CES": "Беспилотник",
  };
  var bar = h("nav", "progress");
  bar.setAttribute("aria-label", "Прогресс по историям");
  var barTrack = bar.appendChild(h("div", "progress__track"));
  (function () {
    var units = order.length + 1, colors = ["#000", "#fc0", "#e2e2df"];
    /* границы зон — по числу историй каждого десятилетия */
    var n0 = 1 + order.filter(function (n) { return eraOf(n) === 0; }).length;
    var n1 = n0 + order.filter(function (n) { return eraOf(n) === 1; }).length;
    var a = (n0 / units * 100).toFixed(2) + "%", b = (n1 / units * 100).toFixed(2) + "%";
    barTrack.style.setProperty("--zones", "linear-gradient(" + colors[0] + " calc(" + a + " - .5rem), " + colors[1] +
      " calc(" + a + " + .5rem), " + colors[1] + " calc(" + b + " - .5rem), " + colors[2] + " calc(" + b + " + .5rem))");
    var top = barTrack.appendChild(h("button", "progress__cell"));
    top.type = "button";
    top.appendChild(h("span", "progress__label", "Начало"));
    top.addEventListener("click", function () { travel(intro, hereIndex() + 1); });
    order.forEach(function (node) {
      var c = barTrack.appendChild(h("button", "progress__cell"));
      c.type = "button";
      c.appendChild(h("span", "progress__label", BAR_NAMES[node.label] || node.label));
      c.addEventListener("click", function () { open(node); });
    });
  })();
  barTrack.appendChild(h("span", "progress__thumb"));
  document.body.appendChild(bar);
  var barKey = "";

  function progress(H) {
    if (!sheets.length) return;
    var units = order.length + 1, mid = H / 2, p;
    var tops = sheets.map(function (s) { return s.el.getBoundingClientRect().top; });
    var cur = -1;
    tops.forEach(function (top, i) { if (top <= mid) cur = i; });
    if (cur < 0) {
      /* начало страницы: до первой истории */
      var first = tops[0] + window.scrollY;
      p = clamp01(window.scrollY / Math.max(1, first - mid)) / units;
    } else {
      var gapEl = sheets[cur].el.nextSibling;
      var end = cur + 1 < tops.length ? tops[cur + 1] : (gapEl || sheets[cur].el).getBoundingClientRect().bottom;
      var frac = clamp01((mid - tops[cur]) / Math.max(1, end - tops[cur]));
      p = (1 + order.indexOf(sheets[cur].node) + frac) / units;
    }
    /* конец страницы */
    if (window.scrollY + H >= document.documentElement.scrollHeight - 2) p = 1;
    var key = p.toFixed(4) + "/" + units;
    if (key === barKey) return;
    barKey = key;
    bar.style.setProperty("--p", p.toFixed(4));
    bar.style.setProperty("--share", (1 / units).toFixed(4));
  }

  /* ---------- Кадр ---------- */
  var sheetKey = "";
  function frame() {
    var W = document.documentElement.clientWidth, H = window.innerHeight;
    theme(H);
    progress(H);
    var best = null, bt = 0;
    sheets.forEach(function (s) {
      var real = s.el.getBoundingClientRect();
      breathe(s, real, H);
      var enter = clamp01(1 - (real.top - 0.15 * H) / (0.85 * H));
      var leave = clamp01((0.6 * H - real.bottom) / (0.6 * H));
      var t = enter * (1 - leave);
      if (t > bt) { bt = t; best = s; }
    });
    reading.t = bt;
    reading.sheet = best;
    cornerSync();
    drawSky();
    var sw = sheetWidth(W);
    if (sheetKey !== String(sw)) {
      sheetKey = String(sw);
      document.body.style.setProperty("--sheet", sw + "px");
      document.body.style.setProperty("--text", Math.min(TEXT, sw - 48) + "px");
    }
  }

  window.addEventListener("scroll", schedule, { passive: true });

  var homeKey = "";
  function layout() {
    fitTitle();
    var W = document.documentElement.clientWidth, H = window.innerHeight;
    var key = W + "x" + H;
    if (key !== homeKey) {
      homeKey = key;
      buildSky(W, H);
    }
    holes.forEach(function (hole) { hole.size(); });
    frame();
  }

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
