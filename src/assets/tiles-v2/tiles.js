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

  /* Сетка как на rekall.me: колонки одинаковой ширины, плитка по высоте — в пропорциях своей картинки,
     каждая следующая (по году) встаёт в самую короткую колонку, поэтому дыр между плитками нет.
     Колонок 7; пока открыта панель истории — 4; на узком экране — 3. */
  var COLUMNS = 7;
  var COLUMNS_PANEL = 4;
  var COLUMNS_NARROW = 3;
  var narrow = window.matchMedia("(max-width: 760px)");
  /* круглые плитки персоналий — меньше остальных, доля ширины колонки (то же число в tiles.css) */
  var PERSON_WIDTH = 0.6;

  var graph = buildGraph();

  /* ---------- Выезжающая панель истории ----------
     Выезжает слева по нажатию на плитку, справа вверху — крестик.
     Текст свёрстан по принципу карточки apossible.com: узкая колонка, мелкие подписи прописными,
     метаданные двумя колонками, врезка с пунктиром. Стили — story.css, внутри shadow DOM,
     чтобы не смешиваться со стилями страницы.
     Если для истории есть полный текст (template.story-text), показывается он; иначе — данные из базы. */

  var panel = h("aside", "story-panel");
  panel.setAttribute("aria-label", "История");
  panel.hidden = true;
  var close = panel.appendChild(h("button", "story-panel__close", "×"));
  close.type = "button";
  close.setAttribute("aria-label", "Закрыть");
  close.addEventListener("click", function () { select(null); });
  var panelBody = panel.appendChild(h("div", "story-panel__body"));
  document.body.appendChild(panel);

  var texts = {};
  document.querySelectorAll("template.story-text").forEach(function (t) { texts[t.dataset.story] = t; });
  var styleTemplate = document.getElementById("story-style");

  function shadowHost() {
    var host = h("div", "story-panel__text");
    var root = host.attachShadow({ mode: "open" });
    if (styleTemplate) root.appendChild(styleTemplate.content.cloneNode(true));
    /* ссылки на сноски ведут внутрь панели, а не в адрес страницы */
    root.addEventListener("click", function (event) {
      var a = event.target.closest("a[href^='#']");
      if (!a) return;
      event.preventDefault();
      var target = root.getElementById(decodeURIComponent(a.getAttribute("href").slice(1)));
      if (target) target.scrollIntoView({ behavior: "smooth", block: "center" });
    });
    return { host: host, root: root };
  }

  function storyHead(title) {
    var head = h("header", "story__head");
    head.appendChild(h("p", "label", "История"));
    head.appendChild(h("h1", "story__title", title));
    return head;
  }

  /* метаданные: подпись слева, значение справа */
  function storyMeta(node, withHeroes) {
    var s = node.story;
    var rows = [["Год", s.year + (s.approx ? ", примерно" : "")], ["Юнит", s.unit]];
    if (withHeroes) rows.push(["Герои", s.heroes.map(function (r) { return r.replace(/\?$/, ""); }).join(", ")]);
    rows.push(["Технологии", s.techs.join(", ")]);
    var dl = h("dl", "story__meta");
    rows.forEach(function (row) {
      if (!row[1]) return;
      var div = dl.appendChild(h("div"));
      div.appendChild(h("dt", null, row[0]));
      div.appendChild(h("dd", null, row[1]));
    });
    return dl;
  }

  /* полный текст: лонгрид, переложенный в эту вёрстку */
  function fullText(template, node) {
    var shadow = shadowHost();
    shadow.root.appendChild(template.content.cloneNode(true));
    var article = shadow.root.querySelector(".longread");
    article.classList.add("story");
    var h1 = article.querySelector(".longread__title");
    var head = storyHead(h1 ? h1.textContent : node.story.title);
    if (h1) h1.remove();
    var meta = storyMeta(node, false);
    var leadText = article.querySelector(".longread__lead");
    var figure = article.querySelector(":scope > figure");
    article.prepend(head);
    head.after(meta);
    var last = meta;
    if (leadText) {
      var lead = h("div", "story__lead");
      lead.appendChild(leadText);
      last.after(lead);
      last = lead;
    }
    if (figure) last.after(figure);

    linkNotes(shadow.root);

    shadow.root.querySelectorAll(".longread__spoiler-button").forEach(function (button) {
      var spoiler = button.closest(".longread__spoiler");
      var body = shadow.root.getElementById(button.getAttribute("aria-controls"));
      if (!spoiler || !body) return;
      button.addEventListener("click", function () {
        var open = button.getAttribute("aria-expanded") !== "true";
        button.setAttribute("aria-expanded", String(open));
        spoiler.classList.toggle("longread__spoiler_open", open);
        body.hidden = !open;
      });
    });
    return shadow.host;
  }

  /* Пока курсор на ссылке или цитате в тексте, на сетке горит только её плитка (история или человек),
     остальные гаснут; курсор ушёл — подсветка возвращается к выбранной истории и её группе. */
  function hoverOnly(el, target) {
    el.addEventListener("mouseenter", function () {
      lightOnly(target);
      target.el.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
    el.addEventListener("mouseleave", function () { light(null); });
  }

  /* Заметки на полях со ссылками на другие истории («Морфология и поиск»): история ищется по названию,
     по нажатию открывается. Если такой истории на сетке нет, ссылка остаётся простым текстом. */
  function storyByText(text) {
    var t = text.replace(/[«»„“"]/g, "").trim().toLowerCase();
    return stories.filter(function (s) {
      return s.label.toLowerCase() === t || s.story.title.toLowerCase().indexOf(t) >= 0;
    })[0] || null;
  }
  function linkNotes(root) {
    root.querySelectorAll(".longread__note a:not([href])").forEach(function (a) {
      var target = storyByText(a.textContent);
      if (!target) { a.classList.add("story-link_none"); return; }
      a.classList.add("story-link");
      a.href = "#" + encodeURIComponent(target.id);
      hoverOnly(a, target);
      a.addEventListener("click", function (event) {
        event.preventDefault();
        event.stopPropagation();
        select(target.id);
      });
    });
    /* цитаты: автор — человек с круглой плиткой на сетке */
    root.querySelectorAll("blockquote").forEach(function (q) {
      var author = q.querySelector("footer");
      var name = author ? author.textContent.replace(/^[\s—–-]+/, "").trim() : "";
      var target = byId["p:" + name];
      if (target) hoverOnly(q, target);
    });
  }

  /* полного текста нет: заголовок, метаданные, картинка или видео, описание и материалы из базы */
  function shortText(node) {
    var s = node.story;
    var shadow = shadowHost();
    var article = shadow.root.appendChild(h("article", "story"));
    article.appendChild(storyHead(s.title));
    article.appendChild(storyMeta(node, true));
    if (s.video || s.image) {
      var figure = article.appendChild(h("figure", "story__media"));
      if (s.video) {
        var frame = figure.appendChild(h("div", "net-media__video"));
        var still = frame.appendChild(h("img", "net-media__still"));
        still.src = "https://img.youtube.com/vi/" + s.video + "/hqdefault.jpg";
        still.alt = "";
        frame.appendChild(h("span", "net-media__play"));
        figure.addEventListener("click", function () { openVideo(s.video); });
      } else {
        var img = figure.appendChild(h("img"));
        img.src = s.image;
        img.alt = "";
      }
    }
    if (s.about) {
      var about = article.appendChild(h("section"));
      about.appendChild(h("h2", null, "О чём история"));
      about.appendChild(h("p", null, s.about));
    }
    if (s.sources.length) {
      var sources = article.appendChild(h("section", "story__sources"));
      sources.appendChild(h("h2", null, "Материалы"));
      var ul = sources.appendChild(h("ul"));
      s.sources.forEach(function (url) {
        var a = ul.appendChild(h("li")).appendChild(h("a", null, hostOf(url)));
        a.href = url;
        a.target = "_blank";
        a.rel = "noopener";
      });
    }
    return shadow.host;
  }

  function showPanel(node) {
    panelBody.textContent = "";
    panelBody.appendChild(texts[node.label] ? fullText(texts[node.label], node) : shortText(node));
    panelBody.scrollTop = 0;
    panel.hidden = false;
    /* сетка уезжает вправо и сжимается в оставшиеся 40% экрана, подсветка связей остаётся */
    document.body.classList.add("has-panel");
    layout();
    requestAnimationFrame(function () { panel.classList.add("is-open"); });
  }

  function hidePanel() {
    panel.classList.remove("is-open");
    document.body.classList.remove("has-panel");
    layout();
    setTimeout(function () { if (!panel.classList.contains("is-open")) panel.hidden = true; }, 350);
  }

  /* истории и персоналии вперемешку, по году; у человека год — средний по его историям */
  var stories = graph.nodes.filter(function (n) { return n.type === "story"; });
  var byId = {};
  stories.forEach(function (n) { byId[n.id] = n; });
  var persons = data.persons.map(function (p) {
    var mine = stories.filter(function (s) {
      return s.story.heroes.some(function (ref) { return ref.replace(/\?$/, "") === p.name; });
    });
    var n = {
      id: "p:" + p.name, type: "person", label: p.name, tile: p,
      stories: mine, year: mean(mine.map(function (s) { return s.year; })),
    };
    byId[n.id] = n;
    return n;
  });
  stories.forEach(function (s) {
    s.persons = persons.filter(function (p) { return p.stories.indexOf(s) >= 0; });
  });
  var nodes = stories.concat(persons).sort(function (a, b) { return a.year - b.year; });

  nodes.forEach(function (n) {
    var t = n.type === "person" ? n.tile : data.tiles["story:" + n.label];
    var tile = h("button", n.type === "person" ? "tile tile_person" : "tile");
    tile.type = "button";
    tile.setAttribute("aria-label", n.type === "person" ? n.label : n.label + ", " + n.year);
    /* «экран» — сама картинка без чёрного поля вокруг; поле со свечением выходит за его края
       и ложится на промежутки и соседние плитки (смешивание screen в tiles.css) */
    var screen = tile.appendChild(h("span", "tile__screen"));
    n.ratio = 4 / 3;
    if (t) {
      var pad = Math.min(t.w, t.h) * 0.15 / 1.3;
      var sw = t.w - 2 * pad, sh = t.h - 2 * pad;
      n.ratio = sw / sh;
      var img = h("img", "tile__image");
      img.src = t.src;
      img.alt = "";
      img.style.width = (t.w / sw * 100).toFixed(3) + "%";
      img.style.height = (t.h / sh * 100).toFixed(3) + "%";
      img.style.left = (-pad / sw * 100).toFixed(3) + "%";
      img.style.top = (-pad / sh * 100).toFixed(3) + "%";
      screen.appendChild(img);
    } else {
      tile.classList.add("tile_empty");
    }
    screen.style.aspectRatio = n.ratio.toFixed(4);
    screen.appendChild(h("span", "tile__label", n.label));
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

  /* ---------- Вступление и прогресс ----------
     Наверху средних колонок — свободное место высотой 2/5 экрана: заголовок, описание и прогресс-бар.
     Прогресс — доля плиток, которые уже открывали; повторные нажатия на ту же плитку его не двигают. */
  var intro = h("section", "tiles-intro");
  intro.setAttribute("aria-label", "О проекте");
  var introBox = intro.appendChild(h("div", "tiles-intro__box"));
  /* число в заголовке — сколько историй сейчас подсвечено (при наведении и у выбранной); без подсветки — 30 */
  var TITLE_COUNT = 30;
  var title = introBox.appendChild(h("h1", "tiles-intro__title"));
  var titleCount = title.appendChild(h("span", "tiles-intro__count"));
  var titleWord = title.appendChild(h("span", ""));
  function setCount(n) {
    if (n == null) n = TITLE_COUNT;
    titleCount.textContent = n;
    titleWord.textContent = " " + plural(n, "история", "истории", "историй") + " Яндекса";
  }
  setCount();
  /* описание свёрнуто под надписью «что это?» с уголком; нажатие на надпись или на сам текст
     разворачивает и сворачивает его, уголок поворачивается вниз.
     Место под текст занято всегда (свёрнутый текст просто невидим), поэтому ни заголовок, ни сетка не двигаются */
  var more = introBox.appendChild(h("button", "tiles-intro__more", "что это?"));
  more.type = "button";
  more.setAttribute("aria-expanded", "false");
  more.appendChild(h("span", "tiles-intro__chevron")).setAttribute("aria-hidden", "true");
  var text = introBox.appendChild(h("p", "tiles-intro__text",
    "Здесь будет короткое описание проекта и его механики. Открывайте карточки, знакомьтесь с историей"));
  text.id = "tiles-intro-text";
  text.setAttribute("aria-hidden", "true");
  text.classList.add("is-closed");
  more.setAttribute("aria-controls", text.id);
  function toggleText(event) {
    event.stopPropagation();
    var open = text.classList.toggle("is-closed") === false;
    more.setAttribute("aria-expanded", String(open));
    text.setAttribute("aria-hidden", String(!open));
  }
  more.addEventListener("click", toggleText);
  text.addEventListener("click", toggleText);
  var bar = introBox.appendChild(h("div", "tiles-intro__progress"));
  bar.setAttribute("role", "progressbar");
  bar.setAttribute("aria-label", "Открыто карточек");
  var barFill = bar.appendChild(h("span", "tiles-intro__fill"));
  var visited = {};
  var visitedCount = 0;
  function progress() {
    var total = nodes.length;
    bar.setAttribute("aria-valuemin", "0");
    bar.setAttribute("aria-valuemax", String(total));
    bar.setAttribute("aria-valuenow", String(visitedCount));
    barFill.style.width = (visitedCount / total * 100).toFixed(3) + "%";
  }
  function visit(id) {
    if (!id || !byId[id] || visited[id]) return;
    visited[id] = true;
    visitedCount++;
    progress();
  }
  progress();

  /* Вступление занимает три средние колонки (на узком экране — все три).
     Плитки обтекают его и мельчают ровно настолько, чтобы вся сетка помещалась в экран без прокрутки:
     перебираются варианты числа колонок, для каждого подбирается наибольшая ширина колонки,
     при которой самая высокая колонка не выше экрана; берётся вариант с самыми крупными плитками.
     Если ширины не хватает на весь экран, сетка стоит по центру. На узком экране — 3 колонки с прокруткой. */
  var INTRO_HEIGHT = 0.4;
  var INTRO_SPAN = 3;
  var COUNTS = [7, 9, 11];
  var COUNTS_PANEL = [4, 5, 7];

  function unit(n) { return (n.type === "person" ? PERSON_WIDTH : 1) / n.ratio; }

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
    var panelOpen = document.body.classList.contains("has-panel");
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
    var panelOpen = document.body.classList.contains("has-panel");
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
  layout();
  narrow.addEventListener("change", layout);
  /* высота вступления зависит от высоты экрана, а его доля в раскладке — от ширины колонок */
  var resizeTimer;
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () { layout(true); }, 150);
  });

  /* Что связано с плиткой.
     История: истории с общим героем, событием или технологией и люди из этой истории.
     Человек: его истории. */
  function related(n) {
    var set = {};
    if (n.type === "person") {
      n.stories.forEach(function (s) { set[s.id] = true; });
      return set;
    }
    n.links.forEach(function (l) {
      l.node.links.forEach(function (l2) {
        if (l2.node !== n && l2.node.type === "story") set[l2.node.id] = true;
      });
    });
    n.persons.forEach(function (p) { set[p.id] = true; });
    return set;
  }

  /* ---------- Связи: наведение и выбор ---------- */

  function light(n) {
    var focus = n || (state.selected && byId[state.selected]) || null;
    grid.classList.toggle("is-dim", !!focus);
    var on = focus ? related(focus) : {};
    nodes.forEach(function (m) {
      m.el.classList.toggle("is-on", !!focus && (m === focus || !!on[m.id]));
      m.el.classList.toggle("is-focus", m === focus);
    });
    setCount(focus ? stories.filter(function (m) { return m.el.classList.contains("is-on"); }).length : null);
  }

  /* горит только одна плитка */
  function lightOnly(n) {
    grid.classList.add("is-dim");
    nodes.forEach(function (m) {
      m.el.classList.toggle("is-on", m === n);
      m.el.classList.toggle("is-focus", m === n);
    });
    /* горит одна история — в заголовке 1; у человека (наведение на цитату) число не меняется */
    if (n.type === "story") setCount(1);
  }

  function select(id) {
    var node = id && byId[id];
    state.selected = node ? id : null;
    history.replaceState(null, "", state.selected ? "#" + encodeURIComponent(state.selected) : location.pathname);
    nodes.forEach(function (m) { m.el.classList.toggle("is-selected", m.id === state.selected); });
    visit(state.selected);
    light(null);
    /* у человека своей панели нет: его истории просто остаются подсвеченными */
    if (!node || node.type === "person") { hidePanel(); return; }
    showPanel(node);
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
