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
  var state = { tech: "nodes", events: true, selected: null };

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

  /* Карточки «у угла окна» из network.js здесь не нужны: история открывается в выезжающей панели. */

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

  var COLUMNS = 7;
  var ROWS = 4;

  var graph = buildGraph();

  /* ---------- Выезжающая панель истории ----------
     Выезжает слева по нажатию на плитку. Справа вверху — крестик, под ним — миниатюры всех подсвеченных историй
     (выбранная и связанные с ней), ниже — текст истории.
     Если для истории есть полный текст (template.story-text), он показывается в shadow DOM со своими стилями лонгрида.
     Иначе — то же содержимое, что было в карточке на /network/. */

  var panel = h("aside", "story-panel");
  panel.setAttribute("aria-label", "История");
  panel.hidden = true;
  var panelHead = panel.appendChild(h("div", "story-panel__head"));
  var thumbs = panelHead.appendChild(h("div", "story-panel__thumbs"));
  var close = panelHead.appendChild(h("button", "story-panel__close", "×"));
  close.type = "button";
  close.setAttribute("aria-label", "Закрыть");
  close.addEventListener("click", function () { select(null); });
  var panelBody = panel.appendChild(h("div", "story-panel__body"));
  document.body.appendChild(panel);

  var texts = {};
  document.querySelectorAll("template.story-text").forEach(function (t) { texts[t.dataset.story] = t; });

  /* полный текст истории — в shadow DOM, чтобы стили лонгрида не смешивались со стилями страницы */
  function fullText(template) {
    var host = h("div", "story-panel__longread");
    var root = host.attachShadow({ mode: "open" });
    root.appendChild(template.content.cloneNode(true));
    root.querySelectorAll(".longread__spoiler-button").forEach(function (button) {
      var spoiler = button.closest(".longread__spoiler");
      var body = root.getElementById(button.getAttribute("aria-controls"));
      if (!spoiler || !body) return;
      button.addEventListener("click", function () {
        var open = button.getAttribute("aria-expanded") !== "true";
        button.setAttribute("aria-expanded", String(open));
        spoiler.classList.toggle("longread__spoiler_open", open);
        body.hidden = !open;
      });
    });
    /* ссылки на сноски ведут внутрь панели, а не в адрес страницы */
    root.addEventListener("click", function (event) {
      var a = event.target.closest("a[href^='#']");
      if (!a) return;
      event.preventDefault();
      var target = root.getElementById(decodeURIComponent(a.getAttribute("href").slice(1)));
      if (target) target.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    return host;
  }

  /* то же, что в карточке на /network/: картинка или видео, заголовок, описание, герои, материалы */
  function shortText(node) {
    var box = h("article", "story-panel__card net-card");
    var content = cardStory(node);
    if (content.media) {
      var media = h("figure", "story-panel__media");
      media.appendChild(content.media);
      if (content.media.dataset.video) media.addEventListener("click", function () { openVideo(content.media.dataset.video); });
      box.appendChild(media);
    }
    box.appendChild(content);
    var head = box.querySelector(".net-card__head");
    if (head) head.remove();
    return box;
  }

  function showPanel(node, lit) {
    thumbs.textContent = "";
    lit.forEach(function (m) {
      var t = data.tiles["story:" + m.label];
      var b = h("button", "story-panel__thumb" + (m === node ? " is-current" : ""));
      b.type = "button";
      b.title = m.label;
      b.setAttribute("aria-label", m.label);
      if (t) { var img = h("img"); img.src = t.src; img.alt = ""; b.appendChild(img); }
      b.addEventListener("click", function () { select(m.id); });
      thumbs.appendChild(b);
    });
    panelBody.textContent = "";
    panelBody.appendChild(texts[node.label] ? fullText(texts[node.label]) : shortText(node));
    panelBody.scrollTop = 0;
    panel.hidden = false;
    requestAnimationFrame(function () { panel.classList.add("is-open"); });
  }

  function hidePanel() {
    panel.classList.remove("is-open");
    setTimeout(function () { if (!panel.classList.contains("is-open")) panel.hidden = true; }, 350);
  }

  /* только истории, по году */
  var nodes = graph.nodes
    .filter(function (n) { return n.type === "story"; })
    .sort(function (a, b) { return a.year - b.year; });

  grid.style.setProperty("--columns", COLUMNS);
  grid.style.setProperty("--rows", ROWS);

  nodes.forEach(function (n) {
    var t = data.tiles["story:" + n.label];
    var tile = h("button", "tile");
    tile.type = "button";
    tile.setAttribute("aria-label", n.label + ", " + n.year);
    if (t) {
      var img = h("img", "tile__image");
      img.src = t.src;
      img.alt = "";
      tile.appendChild(img);
    } else {
      tile.classList.add("tile_empty");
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
    grid.appendChild(tile);
    n.el = tile;
  });

  /* истории, связанные с данной: общий герой, событие или технология */
  function related(n) {
    var set = {};
    n.links.forEach(function (l) {
      l.node.links.forEach(function (l2) {
        if (l2.node !== n && l2.node.type === "story") set[l2.node.id] = true;
      });
    });
    return set;
  }

  /* ---------- Связи: наведение и выбор ---------- */

  function light(n) {
    var focus = n || (state.selected && graph.byId[state.selected]) || null;
    grid.classList.toggle("is-dim", !!focus);
    var on = focus ? related(focus) : {};
    nodes.forEach(function (m) {
      m.el.classList.toggle("is-on", !!focus && (m === focus || !!on[m.id]));
      m.el.classList.toggle("is-focus", m === focus);
    });
  }

  function select(id) {
    var node = id && graph.byId[id];
    state.selected = node && node.type === "story" ? id : null;
    history.replaceState(null, "", state.selected ? "#" + encodeURIComponent(state.selected) : location.pathname);
    nodes.forEach(function (m) { m.el.classList.toggle("is-selected", m.id === state.selected); });
    light(null);
    if (!state.selected) { hidePanel(); return; }
    var selected = graph.byId[state.selected];
    var on = related(selected);
    showPanel(selected, nodes.filter(function (m) { return m === selected || on[m.id]; }));
  }

  /* нажатие мимо плиток и карточки снимает выбор */
  document.addEventListener("click", function (event) {
    if (panel.contains(event.target) || event.target.closest(".net-theatre")) return;
    select(null);
  });
  document.addEventListener("keydown", function (event) {
    /* Escape сначала закрывает ролик, если он открыт, и только потом карточку */
    if (event.key === "Escape" && !theatre) select(null);
  }, true);

  if (location.hash.length > 1) select(decodeURIComponent(location.hash.slice(1)));
})();
