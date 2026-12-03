/*
  Прототип «сеть плитками». Без библиотек.

  Те же точки, что на /network/ (истории, герои, события, технологии — в режиме «точками»),
  только каждая точка — плитка-картинка, а раскладка — сетка, как на rekall.me.
  Плитки идут по году. Сетка двух размеров (переключатель слева вверху):
    крупно — колонки как у rekall.me: 3, на экране до 1400px — 2, до 576px — 1;
    мелко — 8 в ряд, на узком экране 4.
  Наведение на плитку гасит всё, что с ней не связано. Нажатие открывает ту же карточку, что на /network/.

  Построение сети и карточки скопированы из /assets/network/network.js без изменений.
*/
(function () {
  "use strict";

  var data = JSON.parse(document.getElementById("net-data").textContent);
  var grid = document.getElementById("tiles-grid");
  var SVG = "http://www.w3.org/2000/svg";

  /* технологии — отдельными точками, события показаны */
  var state = { tech: "nodes", events: true, selected: null, size: "large" };

  /* ---------- Из network.js: сеть ---------- */

  var orgSet = {};
  data.orgs.forEach(function (name) { orgSet[name] = true; });

  var storyByShort = {};
  data.stories.forEach(function (s) { storyByShort[s.short] = s; });

  /* «Имя?» → имя и признак «под вопросом» */
  function parseRef(ref) {
    var unsure = ref.charAt(ref.length - 1) === "?";
    return { name: unsure ? ref.slice(0, -1) : ref, unsure: unsure };
  }

  /* ---------- Граф по текущим настройкам ---------- */

  function buildGraph() {
    var nodes = [];
    var byId = {};
    var edges = [];
    var threads = [];

    function add(node) {
      node.links = [];
      nodes.push(node);
      byId[node.id] = node;
      return node;
    }

    function link(a, b, kind, unsure) {
      var edge = { a: a, b: b, kind: kind, unsure: !!unsure };
      edges.push(edge);
      a.links.push({ node: b, edge: edge });
      b.links.push({ node: a, edge: edge });
    }

    data.stories.forEach(function (s) {
      add({ id: s.id, type: "story", label: s.short, year: s.year, story: s });
    });

    /* герои */
    var heroStories = {};
    data.stories.forEach(function (s) {
      s.heroes.forEach(function (ref) {
        var r = parseRef(ref);
        (heroStories[r.name] = heroStories[r.name] || []).push({ story: s, unsure: r.unsure });
      });
    });
    Object.keys(heroStories).forEach(function (name) {
      var list = heroStories[name];
      /* герой одной истории ничего не связывает — в сети его нет, он остаётся в карточке истории */
      if (list.length < 2) return;
      var hero = add({
        id: "h:" + name,
        type: orgSet[name] ? "org" : "person",
        label: name,
        photo: data.photos[name] || "",
        year: mean(list.map(function (l) { return l.story.year; })),
        count: list.length,
      });
      list.forEach(function (l) { link(byId[l.story.id], hero, "hero", l.unsure); });
    });

    /* события */
    if (state.events) {
      data.events.forEach(function (e, i) {
        var ev = add({ id: "e" + i, type: "event", label: e.text, year: e.year, event: e });
        e.stories.forEach(function (ref) {
          var r = parseRef(ref);
          var s = storyByShort[r.name];
          if (s) link(byId[s.id], ev, "event", r.unsure);
        });
      });
    }

    /* технологии */
    if (state.tech !== "off") {
      data.techs.forEach(function (t) {
        var list = data.stories
          .filter(function (s) { return s.techs.indexOf(t.name) !== -1; })
          .sort(function (a, b) { return a.year - b.year; });
        if (!list.length) return;
        if (state.tech === "nodes") {
          var tech = add({
            id: "t:" + t.name, type: "tech", label: t.name,
            year: mean(list.map(function (s) { return s.year; })), count: list.length,
          });
          list.forEach(function (s) { link(byId[s.id], tech, "tech", false); });
        } else {
          threads.push({
            id: "t:" + t.name, name: t.name,
            stories: list.map(function (s) { return byId[s.id]; }),
          });
        }
      });
    }

    return { nodes: nodes, byId: byId, edges: edges, threads: threads };
  }

  function mean(list) {
    return list.reduce(function (a, b) { return a + b; }, 0) / list.length;
  }


  /* ---------- Из network.js: отрисовка значка в карточке ---------- */

  function el(name, attrs, parent) {
    var node = document.createElementNS(SVG, name);
    for (var key in attrs) node.setAttribute(key, attrs[key]);
    if (parent) parent.appendChild(node);
    return node;
  }

  function h(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function hexagon(r) {
    var points = [];
    for (var i = 0; i < 6; i++) {
      var angle = Math.PI / 3 * i;
      points.push((r * Math.cos(angle)).toFixed(1) + "," + (r * Math.sin(angle)).toFixed(1));
    }
    return points.join(" ");
  }

  /* Фигура точки. Тип читается по форме, а не по цвету. */
  function drawShape(type, r, parent, count) {
    if (type === "story") return el("circle", { class: "net-node__shape_story", r: r }, parent);
    if (type === "person") return el("circle", { class: "net-node__shape_person", r: r }, parent);
    if (type === "org") return el("rect", { class: "net-node__shape_org", x: -r, y: -r, width: r * 2, height: r * 2 }, parent);
    if (type === "event") return el("rect", { class: "net-node__shape_event", x: -r, y: -r, width: r * 2, height: r * 2, transform: "rotate(45)" }, parent);
    var shape = el("polygon", { class: "net-node__shape_tech", points: hexagon(r + 2) }, parent);
    if (count) el("text", { class: "net-node__count", y: 3.5, "text-anchor": "middle" }, parent).textContent = count;
    return shape;
  }


  /* ---------- Из network.js: карточки ---------- */

  /* ---------- Карточка рядом с точкой ----------
     Устройство взято с andrewtrousdale.com: шапка с типом, заголовок и подзаголовок,
     материал (картинка, видео, текст), ниже — разделы, которые раскрываются по нажатию.
     Связанные истории в карточке не перечисляются: они подсвечены в самой сети. */

  var KIND = { story: "История", person: "Человек", org: "Команда или организация", event: "Событие", tech: "Технология или продукт" };

  function cardBase(type, title, subtitle) {
    var box = document.createDocumentFragment();
    var head = h("header", "net-card__head");
    var icon = el("svg", { class: "net-card__icon", width: 16, height: 16, viewBox: "-8 -8 16 16" });
    drawShape(type, type === "event" ? 4 : type === "tech" ? 4.5 : 5.5, icon, 0);
    head.appendChild(icon);
    head.appendChild(h("span", "net-card__kind", KIND[type]));
    var close = h("button", "net-card__close", "×");
    close.type = "button";
    close.setAttribute("aria-label", "Закрыть");
    close.addEventListener("click", function () { select(null); });
    head.appendChild(close);
    box.appendChild(head);
    box.appendChild(h("h2", "net-card__title", title));
    if (subtitle) box.appendChild(h("p", "net-card__subtitle", subtitle));
    return box;
  }

  /* Раздел, который раскрывается по нажатию. */
  function section(title, rows, open) {
    var details = h("details", "net-card__section");
    details.open = !!open;
    details.appendChild(h("summary", "net-card__summary", title));
    var ul = h("ul", "net-card__list");
    rows.forEach(function (row) {
      var li = h("li");
      if (row.href) {
        var a = h("a", "net-card__link", row.main);
        a.href = row.href;
        a.target = "_blank";
        a.rel = "noopener";
        li.appendChild(a);
      } else {
        li.appendChild(h("span", "net-card__main", row.main));
      }
      if (row.note) li.appendChild(h("span", "net-card__note", row.note));
      ul.appendChild(li);
    });
    details.appendChild(ul);
    return details;
  }

  /* «Илья Красильщик — руководитель Яндекс.Лавки» → имя и роль */
  function splitRole(line) {
    var match = line.match(/^(.+?)\s+—\s+(.+)$/) || line.match(/^([^,]+),\s+(.+)$/);
    return match ? { main: match[1], note: match[2] } : { main: line, note: "" };
  }

  function hostOf(url) {
    try { return new URL(url).hostname.replace(/^www\./, ""); } catch (e) { return url; }
  }

  function cardStory(node) {
    var s = node.story;
    var box = cardBase("story", s.title, [s.year + (s.approx ? " (год примерный)" : ""), s.unit].filter(Boolean).join(" · "));

    if (s.video) {
      /* в карточке — кадр ролика с кнопкой; сам ролик открывается крупно по второму нажатию */
      var frame = h("div", "net-media__video");
      var still = h("img", "net-media__still");
      still.src = "https://img.youtube.com/vi/" + s.video + "/hqdefault.jpg";
      still.alt = "";
      frame.appendChild(still);
      frame.appendChild(h("span", "net-media__play"));
      frame.dataset.video = s.video;
      box.media = frame;
    } else if (s.image) {
      box.media = picture(s.image);
    }

    if (s.about) box.appendChild(h("p", "net-card__text", s.about));
    if (s.people.length) box.appendChild(section("Герои", s.people.map(splitRole), false));
    if (s.sources.length) {
      box.appendChild(section("Материалы", s.sources.map(function (url) {
        return { main: hostOf(url), href: url };
      }), false));
    }
    return box;
  }

  function cardHero(node) {
    var count = node.count;
    var box = cardBase(node.type, node.label, count + " " + plural(count, "история", "истории", "историй"));
    if (node.photo) box.media = picture(node.photo);
    /* роль героя в каждой истории — из поля «Герой» базы */
    var key = node.label.replace(/[«»]/g, "").split(" ").pop();
    var rows = [];
    node.links.slice().sort(function (a, b) { return a.node.year - b.node.year; }).forEach(function (l) {
      var s = l.node.story;
      var line = s.people.filter(function (p) { return p.indexOf(key) !== -1; })[0];
      var role = line ? splitRole(line).note : "";
      if (l.edge.unsure) role = role ? role + " (участие под вопросом)" : "участие под вопросом";
      if (role) rows.push({ main: role, note: s.short + ", " + s.year });
    });
    if (rows.length) box.appendChild(section("Роли", rows, true));
    return box;
  }

  function picture(src) {
    var img = h("img", "net-media__image");
    img.src = src;
    img.alt = "";
    return img;
  }

  function cardEvent(node) {
    return cardBase("event", node.label, node.event.date);
  }

  function cardTech(name, count) {
    return cardBase("tech", name, count + " " + plural(count, "история", "истории", "историй"));
  }

  function plural(n, one, few, many) {
    var d = n % 10, dd = n % 100;
    if (d === 1 && dd !== 11) return one;
    if (d >= 2 && d <= 4 && (dd < 12 || dd > 14)) return few;
    return many;
  }

  /* Карточка всплывает в правом нижнем углу окна (место задано в стилях). */
  function showCard(content) {
    var media = content.media;
    card.textContent = "";
    card.appendChild(content);
    card.scrollTop = 0;
    mediaCard.textContent = "";
    mediaCard.hidden = !media;
    mediaCard.classList.toggle("net-media_wide", !!media && media.classList.contains("net-media__video"));
    if (media) mediaCard.appendChild(media);
    cards.classList.remove("is-media-front");
    cards.hidden = false;
  }

  /* Карточка, которая лежит сзади, по первому нажатию выходит вперёд.
     Видео, уже вышедшее вперёд, по второму нажатию открывается крупно. Фото крупно не открывается. */
  function onMediaClick() {
    if (!cards.classList.contains("is-media-front")) { cards.classList.add("is-media-front"); return; }
    var video = mediaCard.querySelector("[data-video]");
    if (video) openVideo(video.dataset.video);
  }

  function onCardClick() {
    cards.classList.remove("is-media-front");
  }

  var theatre = null;

  function openVideo(id) {
    closeVideo();
    theatre = h("div", "net-theatre");
    var frame = h("div", "net-theatre__frame");
    var iframe = document.createElement("iframe");
    iframe.src = "https://www.youtube-nocookie.com/embed/" + id + "?autoplay=1&rel=0";
    iframe.title = "Видео к истории";
    iframe.allow = "autoplay; fullscreen; picture-in-picture";
    iframe.allowFullscreen = true;
    frame.appendChild(iframe);
    var close = h("button", "net-theatre__close", "×");
    close.type = "button";
    close.setAttribute("aria-label", "Закрыть видео");
    theatre.appendChild(frame);
    theatre.appendChild(close);
    /* нажатие мимо ролика закрывает его */
    theatre.addEventListener("click", function (event) { if (event.target !== iframe) closeVideo(); });
    document.body.appendChild(theatre);
  }

  function closeVideo() {
    if (theatre) theatre.remove();
    theatre = null;
  }

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape") closeVideo();
  });

  /* ---------- Плитки ---------- */

  var graph = buildGraph();
  var cards = h("div", "net-cards");
  var mediaCard = h("figure", "net-media");
  var card = h("article", "net-card");
  cards.hidden = true;
  mediaCard.addEventListener("click", onMediaClick);
  card.addEventListener("click", onCardClick);
  cards.appendChild(mediaCard);
  cards.appendChild(card);
  document.body.appendChild(cards);

  function tileOf(n) {
    var key = (n.type === "person" || n.type === "org" ? "hero" : n.type) + ":" + n.label;
    return data.tiles[key] || null;
  }

  /* плитки по году, внутри года — истории первыми */
  var order = { story: 0, person: 1, org: 1, tech: 2, event: 3 };
  var nodes = graph.nodes.slice().sort(function (a, b) {
    return a.year - b.year || order[a.type] - order[b.type];
  });

  nodes.forEach(function (n) {
    var t = tileOf(n);
    var tile = h("button", "tile tile_" + n.type);
    tile.type = "button";
    tile.setAttribute("aria-label", KIND[n.type] + ": " + n.label);
    if (t) {
      var img = h("img", "tile__image");
      img.src = t.src;
      img.alt = "";
      img.loading = "lazy";
      img.width = t.w;
      img.height = t.h;
      tile.appendChild(img);
      n.ratio = t.h / t.w;
    } else {
      /* картинки нет — пустая плитка с подписью, чтобы точка не пропала */
      tile.classList.add("tile_empty");
      n.ratio = 0.75;
    }
    tile.appendChild(h("span", "tile__label", n.label));
    tile.addEventListener("mouseenter", function () { light(n); });
    tile.addEventListener("mouseleave", function () { light(null); });
    tile.addEventListener("focus", function () { light(n); });
    tile.addEventListener("blur", function () { light(null); });
    tile.addEventListener("click", function (event) {
      event.stopPropagation();
      select(state.selected === n.id ? null : n.id);
    });
    n.el = tile;
  });

  /* Сетка как у rekall.me (Masonry): колонки одной ширины, без зазоров,
     каждая следующая плитка встаёт в самую короткую колонку — так порядок по годам читается слева направо. */
  function columnCount() {
    var w = window.innerWidth;
    if (state.size === "small") return w <= 760 ? 4 : 8;
    return w <= 576 ? 1 : w <= 1400 ? 2 : 3;
  }

  var columns = 0;
  function layout() {
    var count = columnCount();
    if (count === columns) return;
    columns = count;
    grid.textContent = "";
    grid.style.setProperty("--columns", count);
    var cols = [], heights = [];
    for (var i = 0; i < count; i++) {
      cols.push(grid.appendChild(h("div", "tiles-grid__column")));
      heights.push(0);
    }
    nodes.forEach(function (n) {
      var k = heights.indexOf(Math.min.apply(null, heights));
      cols[k].appendChild(n.el);
      heights[k] += n.ratio;
    });
  }

  /* ---------- Миниатюра ----------
     Слева внизу — все плитки квадратиками в том же порядке, что в сетке (по годам, слева направо, сверху вниз).
     При наведении видно, какие и сколько плиток остались гореть. */

  var MINI_ROW = 16;
  var mini = h("aside", "tiles-mini");
  mini.setAttribute("aria-hidden", "true");
  var miniGrid = h("div", "tiles-mini__grid");
  miniGrid.style.setProperty("--row", MINI_ROW);
  var miniCount = h("div", "tiles-mini__count");
  nodes.forEach(function (n) {
    n.mini = miniGrid.appendChild(h("span", "tiles-mini__cell"));
  });
  mini.appendChild(miniGrid);
  mini.appendChild(miniCount);
  document.body.appendChild(mini);

  function updateMini(focus, lit) {
    mini.classList.toggle("is-dim", !!focus);
    nodes.forEach(function (m) {
      m.mini.classList.toggle("is-on", !!focus && m.el.classList.contains("is-on"));
      m.mini.classList.toggle("is-focus", m === focus);
    });
    miniCount.textContent = focus
      ? "горят " + lit + " из " + nodes.length
      : nodes.length + " " + plural(nodes.length, "плитка", "плитки", "плиток");
  }

  /* ---------- Связи: наведение и выбор ---------- */

  /* подсвечены сама плитка и всё, что с ней связано напрямую; остальное гаснет */
  function light(n) {
    var focus = n || (state.selected && graph.byId[state.selected]) || null;
    grid.classList.toggle("is-dim", !!focus);
    nodes.forEach(function (m) { m.el.classList.remove("is-on", "is-focus"); });
    if (focus) {
      focus.el.classList.add("is-on", "is-focus");
      focus.links.forEach(function (l) { l.node.el.classList.add("is-on"); });
    }
    updateMini(focus, nodes.filter(function (m) { return m.el.classList.contains("is-on"); }).length);
  }

  function select(id) {
    state.selected = id && graph.byId[id] ? id : null;
    history.replaceState(null, "", state.selected ? "#" + encodeURIComponent(state.selected) : location.pathname);
    nodes.forEach(function (m) { m.el.classList.toggle("is-selected", m.id === state.selected); });
    light(null);
    var node = state.selected && graph.byId[state.selected];
    if (!node) { cards.hidden = true; return; }
    showCard(
      node.type === "story" ? cardStory(node) :
      node.type === "event" ? cardEvent(node) :
      node.type === "tech" ? cardTech(node.label, node.count) :
      cardHero(node)
    );
  }

  /* нажатие мимо плиток и карточки снимает выбор */
  document.addEventListener("click", function (event) {
    if (cards.contains(event.target) || event.target.closest(".tiles-switch, .net-theatre")) return;
    select(null);
  });
  document.addEventListener("keydown", function (event) {
    /* Escape сначала закрывает ролик, если он открыт, и только потом карточку */
    if (event.key === "Escape" && !theatre) select(null);
  }, true);

  /* ---------- Переключатель размера ---------- */

  var buttons = document.querySelectorAll("[data-size]");
  function setSize(size) {
    state.size = size === "small" ? "small" : "large";
    try { localStorage.setItem("tiles-size", state.size); } catch (e) {}
    document.body.classList.toggle("tiles_small", state.size === "small");
    buttons.forEach(function (b) { b.setAttribute("aria-pressed", b.dataset.size === state.size ? "true" : "false"); });
    layout();
  }
  buttons.forEach(function (b) { b.addEventListener("click", function () { setSize(b.dataset.size); }); });

  var resizeTimer = null;
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(layout, 100);
  });

  var saved = null;
  try { saved = localStorage.getItem("tiles-size"); } catch (e) {}
  setSize(saved || "large");
  light(null);
  if (location.hash.length > 1) select(decodeURIComponent(location.hash.slice(1)));
})();
