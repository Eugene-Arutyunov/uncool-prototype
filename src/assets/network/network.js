/*
  Прототип сети. Без библиотек.

  Точки: истории, герои (люди, команды, организации), события.
  Технологии и продукты показываются одним из трёх способов (переключатель сверху):
    нитями — пунктир проходит через все истории с этой технологией по порядку лет;
    точками — технология становится такой же точкой, как герой;
    скрыть — технологий нет, видно, что держится только на героях.

  Место точки вдоль шкалы задаёт год. Поперёк шкалы точки раскладываются сами:
  связанные тянутся друг к другу, все остальные расталкиваются.
  На широком экране время идёт слева направо, на узком — сверху вниз.
*/
(function () {
  "use strict";

  var data = JSON.parse(document.getElementById("net-data").textContent);
  var canvas = document.getElementById("net-canvas");
  var SVG = "http://www.w3.org/2000/svg";

  var state = { tech: "threads", events: true, selected: null };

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

  /* ---------- Раскладка ---------- */

  function radius(node) {
    if (node.type === "story") return 7;
    if (node.type === "event") return 4;
    if (node.type === "tech") return 5 + 2.2 * Math.sqrt(node.count || 1);
    /* герой: в кружке портрет или инициалы, поэтому точка крупнее */
    return 8 + 3.4 * Math.sqrt(node.count || 1);
  }

  /* Место, которое точка занимает вместе с подписью: полуоси вдоль x и y. */
  function footprint(node, vertical) {
    var r = radius(node);
    if (node.type === "story") return vertical ? { rx: 66, ry: 15 } : { rx: 66, ry: 30 };
    if (node.type === "event") return vertical ? { rx: 60, ry: 16 } : { rx: 50, ry: 30 };
    if ((node.count || 1) > 1) return vertical ? { rx: r + 50, ry: r + 7 } : { rx: Math.max(46, r + 8), ry: r + 15 };
    return { rx: r + 5, ry: r + 5 };
  }

  function layout(graph, box) {
    var vertical = box.vertical;
    var years = data.stories.map(function (s) { return s.year; });
    var y0 = Math.floor(Math.min.apply(null, years)) - 1;
    var y1 = 2027;
    var main0 = vertical ? 46 : 70;
    var main1 = (vertical ? box.h : box.w) - (vertical ? 60 : 70);
    var cross0 = vertical ? 24 : 34;
    var cross1 = (vertical ? box.w : box.h) - (vertical ? 24 : 40);
    var crossMid = (cross0 + cross1) / 2;

    function scale(year) { return main0 + (year - y0) / (y1 - y0) * (main1 - main0); }

    /* детерминированный «случай», чтобы раскладка не прыгала между загрузками */
    var seed = 7;
    function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }

    graph.nodes.forEach(function (n) {
      n.r = radius(n);
      n.fp = footprint(n, vertical);
      n.target = scale(n.year);
      n.m = n.target;
      n.c = cross0 + rnd() * (cross1 - cross0);
      n.pull = n.type === "story" || n.type === "event" ? 0.3 : 0.05;
    });
    /* герои одной истории и события стартуют рядом со своей историей */
    graph.nodes.forEach(function (n) {
      if (n.type !== "story" && n.links.length === 1) {
        n.m = n.links[0].node.m + (rnd() - 0.5) * 30;
        n.c = n.links[0].node.c + (rnd() - 0.5) * 30;
      }
    });

    var restLength = { hero: 96, event: 64, tech: 100 };
    var steps = 420;
    for (var step = 0; step < steps; step++) {
      var alpha = 1 - step / steps;
      var i, j, a, b, dm, dc, d, f;

      for (i = 0; i < graph.nodes.length; i++) {
        a = graph.nodes[i];
        a.m += (a.target - a.m) * a.pull * alpha;
        a.c += (crossMid - a.c) * 0.0006 * alpha;
      }

      for (i = 0; i < graph.edges.length; i++) {
        a = graph.edges[i].a; b = graph.edges[i].b;
        dm = b.m - a.m; dc = b.c - a.c;
        d = Math.sqrt(dm * dm + dc * dc) || 1;
        var rest = restLength[graph.edges[i].kind];
        if (b.links.length === 1) rest = 26;
        f = (d - rest) / d * 0.09 * alpha;
        /* история почти не двигается вдоль времени, тянется в основном спутник */
        a.c += dc * f * 0.5; b.c -= dc * f * 0.5;
        a.m += dm * f * 0.15; b.m -= dm * f * 0.85;
      }

      for (i = 0; i < graph.nodes.length; i++) {
        for (j = i + 1; j < graph.nodes.length; j++) {
          a = graph.nodes[i]; b = graph.nodes[j];
          dm = b.m - a.m; dc = b.c - a.c;
          var x = vertical ? dc : dm;
          var y = vertical ? dm : dc;
          var sx = a.fp.rx + b.fp.rx;
          var sy = a.fp.ry + b.fp.ry;
          var k = Math.sqrt((x * x) / (sx * sx) + (y * y) / (sy * sy));
          if (k < 1) {
            if (k < 0.01) { x = rnd() - 0.5; y = rnd() - 0.5; k = 0.01; }
            /* расталкиваем в основном поперёк шкалы, чтобы год оставался на месте */
            var push = (1 - k) * 0.5;
            var px = x / k * push * (vertical ? 1 : 0.35);
            var py = y / k * push * (vertical ? 0.35 : 1);
            if (vertical) { a.c -= px; b.c += px; a.m -= py; b.m += py; }
            else { a.m -= px; b.m += px; a.c -= py; b.c += py; }
          } else if (k < 4) {
            d = Math.sqrt(dm * dm + dc * dc) || 1;
            f = 170 * alpha / (d * d);
            a.c -= dc * f; b.c += dc * f;
          }
        }
      }

      for (i = 0; i < graph.nodes.length; i++) {
        a = graph.nodes[i];
        var edge = vertical ? a.fp.rx * 0.5 : a.fp.ry;
        if (a.c < cross0 + edge * 0.3) a.c = cross0 + edge * 0.3;
        if (a.c > cross1 - edge) a.c = cross1 - edge;
        if (a.m < main0 - 20) a.m = main0 - 20;
        if (a.m > main1 + 30) a.m = main1 + 30;
      }
    }

    graph.nodes.forEach(function (n) {
      n.x = vertical ? n.c : n.m;
      n.y = vertical ? n.m : n.c;
    });

    return { scale: scale, y0: y0, y1: y1 };
  }

  /* ---------- Отрисовка ---------- */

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

  /* Разбивает подпись на строки не длиннее limit знаков, не больше трёх строк. */
  function wrap(text, limit) {
    var lines = [""];
    text.split(" ").forEach(function (word) {
      var last = lines[lines.length - 1];
      if (last && (last + " " + word).length > limit) lines.push(word);
      else lines[lines.length - 1] = last ? last + " " + word : word;
    });
    if (lines.length > 3) { lines = lines.slice(0, 3); lines[2] = lines[2].replace(/[\s,.:;]+$/, "") + "…"; }
    return lines;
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

  /* Портрет героя в кружке; если портрета нет — инициалы. */
  var clipCount = 0;
  function drawFace(n, parent) {
    if (n.photo) {
      var id = "net-clip-" + (clipCount++);
      var clip = el("clipPath", { id: id }, parent);
      el("circle", { r: n.r - 1 }, clip);
      el("image", {
        class: "net-node__photo", href: n.photo, x: -n.r, y: -n.r, width: n.r * 2, height: n.r * 2,
        preserveAspectRatio: "xMidYMin slice", "clip-path": "url(#" + id + ")",
      }, parent);
      el("circle", { class: "net-node__rim", r: n.r }, parent);
      return;
    }
    var initials = n.label.split(" ").map(function (word) { return word.charAt(0); }).join("").slice(0, 2);
    el("text", { class: "net-node__initials", y: n.r * 0.3, "text-anchor": "middle", "font-size": (n.r * 0.85).toFixed(1) }, parent).textContent = initials;
  }

  var graph = null;
  var svg = null;
  var cards = null;
  var mediaCard = null;
  var stage = null;
  var card = null;
  var view = { w: 0, h: 0, vertical: false };

  function render() {
    var vertical = window.innerWidth <= 760;
    var w = Math.max(canvas.clientWidth, 320);
    var h0 = vertical ? 3000 : Math.max(640, window.innerHeight - canvas.getBoundingClientRect().top - 4);
    /* Сеть раскладывается на поле больше окна: сначала оно видно целиком и издалека,
       а разглядывать его можно, приближая и перетаскивая. На узком экране сеть листается, как раньше. */
    var screenW = w, screenH = h0;
    if (!vertical) { w = Math.round(screenW * WORLD); h0 = Math.round(screenH * WORLD); }
    view = { w: screenW, h: screenH, W: w, H: h0, vertical: vertical };

    graph = buildGraph();
    var axis = layout(graph, { w: w, h: h0, vertical: vertical });

    canvas.textContent = "";
    stage = h("div", "net__stage");
    stage.style.height = screenH + "px";
    canvas.appendChild(stage);
    svg = el("svg", { viewBox: "0 0 " + w + " " + h0, width: screenW, height: screenH, role: "img", "aria-label": "Сеть историй, героев и событий" }, stage);
    if (!vertical) addNavigation();
    /* карточка текста у угла окна и карточка с фото или видео, которая выглядывает из-за неё */
    cards = h("div", "net-cards");
    cards.hidden = true;
    mediaCard = h("figure", "net-media");
    card = h("article", "net-card");
    mediaCard.addEventListener("click", onMediaClick);
    card.addEventListener("click", onCardClick);
    cards.appendChild(mediaCard);
    cards.appendChild(card);
    stage.appendChild(cards);

    /* шкала лет */
    var gAxis = el("g", {}, svg);
    for (var year = Math.ceil(axis.y0 / 5) * 5; year <= axis.y1; year += 5) {
      var p = axis.scale(year);
      if (vertical) {
        el("line", { class: "net-axis__line", x1: 0, x2: w, y1: p, y2: p }, gAxis);
        el("text", { class: "net-axis__label", x: 6, y: p - 4 }, gAxis).textContent = year;
      } else {
        el("line", { class: "net-axis__line", x1: p, x2: p, y1: 0, y2: h0 }, gAxis);
        el("text", { class: "net-axis__label", x: p + 5, y: 16 }, gAxis).textContent = year;
      }
    }

    /* нити технологий: пунктир через все истории одной технологии по порядку лет */
    var gThreads = el("g", {}, svg);
    graph.threads.forEach(function (t) {
      if (t.stories.length < 2) return;
      var d = "";
      var longest = null;
      for (var i = 0; i < t.stories.length - 1; i++) {
        var a = t.stories[i], b = t.stories[i + 1];
        var mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
        var bend = 0.16;
        var cx = mx - (b.y - a.y) * bend, cy = my + (b.x - a.x) * bend;
        d += "M" + a.x.toFixed(1) + " " + a.y.toFixed(1) + "Q" + cx.toFixed(1) + " " + cy.toFixed(1) + " " + b.x.toFixed(1) + " " + b.y.toFixed(1);
        var length = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
        /* середина кривой — место для названия нити */
        if (!longest || length > longest.length) longest = { length: length, x: (mx + cx) / 2, y: (my + cy) / 2 };
      }
      var g = el("g", { class: "net-thread-group" }, gThreads);
      t.el = g;
      t.weight = tieWeight(t.stories.length);
      el("path", { class: "net-thread", d: d }, g).style.strokeWidth = (1.1 + 1.5 * t.weight).toFixed(2);
      el("path", { class: "net-thread__hit", d: d }, g);
      el("text", { class: "net-label net-thread__label", x: longest.x.toFixed(1), y: longest.y.toFixed(1), "text-anchor": "middle" }, g).textContent = t.name;
      g.addEventListener("click", function (event) { event.stopPropagation(); select(t.id); });
    });

    /* линии */
    var gEdges = el("g", {}, svg);
    graph.edges.forEach(function (e) {
      e.el = el("line", {
        class: "net-edge" + (e.unsure ? " net-edge_unsure" : "") + (e.kind === "tech" ? " net-edge_tech" : "") + (e.kind === "event" ? " net-edge_event" : ""),
        x1: e.a.x.toFixed(1), y1: e.a.y.toFixed(1), x2: e.b.x.toFixed(1), y2: e.b.y.toFixed(1),
      }, gEdges);
      /* толщина линии — по весу связи: чем в большем числе историй участвует сущность, тем тоньше её линии */
      e.weight = tieWeight(e.b.links.length);
      e.el.style.strokeWidth = (0.7 + 1.3 * e.weight).toFixed(2);
    });

    /* точки: сначала мелкие, истории сверху */
    var gNodes = el("g", {}, svg);
    var order = { event: 0, person: 1, org: 1, tech: 2, story: 3 };
    graph.nodes.slice().sort(function (a, b) { return order[a.type] - order[b.type]; }).forEach(function (n) {
      var g = el("g", { class: "net-node net-node_" + n.type, transform: "translate(" + n.x.toFixed(1) + " " + n.y.toFixed(1) + ")", tabindex: 0 }, gNodes);
      n.el = g;
      el("circle", { class: "net-node__hit", r: Math.max(n.r + 7, 13) }, g);
      drawShape(n.type, n.r, g, n.type === "tech" ? n.count : 0);
      if (n.type === "person") drawFace(n, g);

      var major = n.type === "story" || n.type === "tech" || ((n.type === "person" || n.type === "org") && n.count > 1);
      /* год в подписи события не нужен: его показывает шкала. Длинный текст переносится по строкам. */
      var lines = n.type === "event" ? wrap(n.label, 18) : [n.label];
      var label;
      if (vertical) {
        var left = n.x > w - 130;
        label = el("text", { x: left ? -(n.r + 6) : n.r + 6, y: 4, "text-anchor": left ? "end" : "start" }, g);
      } else {
        label = el("text", { class: "net-label__text", x: 0, y: n.r + 5, dy: "1em", "text-anchor": "middle" }, g);
      }
      label.setAttribute("class", "net-label" + (n.type === "story" ? " net-label_story" : "") + (major ? "" : " net-label_minor"));
      if (n.type === "event") label.setAttribute("class", label.getAttribute("class") + " net-label_event");
      if (lines.length === 1) label.textContent = lines[0];
      else lines.forEach(function (line, k) {
        var span = el("tspan", { x: label.getAttribute("x") }, label);
        if (k) span.setAttribute("dy", "1.15em");
        else if (vertical) span.setAttribute("dy", (-(lines.length - 1) * 0.575).toFixed(2) + "em");
        span.textContent = line;
      });

      g.addEventListener("click", function (event) { event.stopPropagation(); select(n.id); });
      g.addEventListener("keydown", function (event) {
        if (event.key === "Enter" || event.key === " ") { event.preventDefault(); select(n.id); }
      });
    });

    svg.addEventListener("click", function () { select(null); });

    if (state.selected && !graph.byId[state.selected] && !findThread(state.selected)) state.selected = null;
    setBox({ x: 0, y: 0, w: w, h: h0 });
    applySelection(true);
  }

  function findThread(id) {
    for (var i = 0; i < graph.threads.length; i++) if (graph.threads[i].id === id) return graph.threads[i];
    return null;
  }

  /* ---------- Выбор точки ---------- */

  function select(id) {
    state.selected = id;
    /* выбранная точка попадает в адрес, чтобы на неё можно было дать ссылку */
    history.replaceState(null, "", id ? "#" + encodeURIComponent(id) : location.pathname);
    applySelection();
  }

  /* Вес связи по модели соавторства Ньюмана (M. E. J. Newman, arXiv:cond-mat/0011144, уравнение для w_ij):
     w_ij = сумма по общим k от 1 / (n_k − 1).
     У Ньюмана i и j — учёные, k — их общая статья, n_k — число её авторов.
     Здесь i и j — истории, k — общая сущность (герой, событие, технология), n_k — число историй с ней.
     Сущность из двух историй связывает их с весом 1, сущность из двенадцати — с весом 1/11. */
  function tieWeight(n) {
    return n > 1 ? 1 / (n - 1) : 0;
  }

  /* связь под вопросом считается за половину — этого у Ньюмана нет, это наше допущение */
  var UNSURE = 0.5;
  /* с какого веса связанная история попадает в кадр при приближении */
  var FOCUS_WEIGHT = 0.3;

  function dimming(weight) {
    return Math.min(1, 0.15 + 1.7 * weight);
  }

  function applySelection(instant) {
    var id = state.selected;
    var node = id ? graph.byId[id] : null;
    var thread = id && !node ? findThread(id) : null;

    graph.nodes.forEach(function (n) { n.el.classList.remove("is-on", "is-selected"); n.el.style.opacity = ""; n.focus = false; });
    graph.edges.forEach(function (e) { e.el.classList.remove("is-on"); e.el.style.opacity = ""; });
    graph.threads.forEach(function (t) { if (t.el) { t.el.classList.remove("is-on", "is-selected"); t.el.style.opacity = ""; } });
    svg.classList.toggle("has-selection", !!(node || thread));

    if (thread) {
      if (thread.el) thread.el.classList.add("is-on", "is-selected");
      thread.stories.forEach(function (s) { s.el.classList.add("is-on"); s.focus = true; });
      showCard(cardTech(thread.name, thread.stories.length));
      focusSelection(instant);
      return;
    }
    if (!node) { cards.hidden = true; focusSelection(instant); return; }

    node.el.classList.add("is-on", "is-selected");
    node.focus = true;
    node.links.forEach(function (l) {
      l.node.el.classList.add("is-on");
      l.node.focus = true;
      l.edge.el.classList.add("is-on");
    });

    if (node.type === "story") {
      /* Один шаг: истории, у которых с выбранной есть общий герой, событие или технология.
         Вес каждой такой связи складывается по Ньюману, и чем он меньше, тем бледнее история. */
      var weights = {};
      function add(story, amount) {
        if (story === node) return;
        weights[story.id] = (weights[story.id] || 0) + amount;
      }
      node.links.forEach(function (l) {
        var base = tieWeight(l.node.links.length) * (l.edge.unsure ? UNSURE : 1);
        l.node.links.forEach(function (l2) {
          if (l2.node === node) return;
          add(l2.node, base * (l2.edge.unsure ? UNSURE : 1));
          l2.edge.el.classList.add("is-on");
          l2.edge.el.style.opacity = dimming(base * (l2.edge.unsure ? UNSURE : 1));
        });
      });
      graph.threads.forEach(function (t) {
        if (t.stories.indexOf(node) === -1) return;
        if (t.el) { t.el.classList.add("is-on"); t.el.style.opacity = dimming(t.weight); }
        t.stories.forEach(function (s) { add(s, t.weight); });
      });
      Object.keys(weights).forEach(function (key) {
        var story = graph.byId[key];
        story.el.classList.add("is-on");
        story.el.style.opacity = dimming(weights[key]);
        if (weights[key] >= FOCUS_WEIGHT) story.focus = true;
      });
    }

    var content =
      node.type === "story" ? cardStory(node) :
      node.type === "event" ? cardEvent(node) :
      node.type === "tech" ? cardTech(node.label, node.count) :
      cardHero(node);
    showCard(content);
    focusSelection(instant);
  }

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

  /* ---------- Приближение и перемещение ----------
     Сначала сеть видна целиком и издалека. Колесо мыши или щипок приближают к месту под курсором,
     перетаскивание двигает сеть, при перетаскивании она слегка наклоняется вслед за движением.
     Издалека видны истории, герои и линии; события проявляются при приближении, их подписи — ещё ближе.
     Когда точка выбрана, сеть сама приближается к ней и её сильным связям. */

  var WORLD = 1.7;        /* во сколько раз поле сети больше окна */
  var MAX_ZOOM = 4;       /* предел приближения руками */
  var FOCUS_ZOOM = 2.2;   /* предел приближения к выбранной точке */
  var EVENTS_FROM = 0.95; /* с какого масштаба видны события */
  var NAMES_FROM = 1.7;   /* с какого масштаба видны подписи событий */

  var box = { x: 0, y: 0, w: 1, h: 1 };
  var zoomFrame = null;

  function zoomOf(b) { return view.w / b.w; }

  function setBox(next) {
    box = next;
    svg.setAttribute("viewBox", box.x.toFixed(1) + " " + box.y.toFixed(1) + " " + box.w.toFixed(1) + " " + box.h.toFixed(1));
    var zoom = view.vertical ? 2 : zoomOf(box);
    svg.classList.toggle("z-events", zoom >= EVENTS_FROM);
    svg.classList.toggle("z-names", zoom >= NAMES_FROM);
    /* издалека подписи увеличиваются, чтобы оставаться читаемыми */
    svg.style.setProperty("--ls", Math.max(1, 0.82 / zoom).toFixed(3));
  }

  function clampBox(b) {
    var minW = view.w / MAX_ZOOM, maxW = view.W * 1.15;
    var w = Math.max(minW, Math.min(maxW, b.w));
    var h = w * view.h / view.w;
    var cx = Math.max(0, Math.min(view.W, b.x + b.w / 2 + (w - b.w) * 0));
    var cy = Math.max(0, Math.min(view.H, b.y + b.h / 2));
    return { x: cx - w / 2, y: cy - h / 2, w: w, h: h };
  }

  function zoomTo(target, instant) {
    cancelAnimationFrame(zoomFrame);
    if (instant) { setBox(target); return; }
    var from = box;
    var start = null;
    var duration = 620;
    function tick(now) {
      if (start === null) start = now;
      var k = Math.min(1, (now - start) / duration);
      var e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      setBox({
        x: from.x + (target.x - from.x) * e,
        y: from.y + (target.y - from.y) * e,
        w: from.w + (target.w - from.w) * e,
        h: from.h + (target.h - from.h) * e,
      });
      if (k < 1) zoomFrame = requestAnimationFrame(tick);
    }
    zoomFrame = requestAnimationFrame(tick);
  }

  function fullBox() { return { x: 0, y: 0, w: view.W, h: view.H }; }

  /* приблизить или отдалить вокруг точки окна (px, py) */
  function zoomAround(factor, px, py, animate) {
    var w = Math.max(view.w / MAX_ZOOM, Math.min(view.W * 1.15, box.w / factor));
    var k = w / box.w;
    var wx = box.x + px / view.w * box.w;
    var wy = box.y + py / view.h * box.h;
    var next = clampBox({ x: wx - (wx - box.x) * k, y: wy - (wy - box.y) * k, w: w, h: box.h * k });
    zoomTo(next, !animate);
  }

  function addNavigation() {
    svg.addEventListener("wheel", function (event) {
      event.preventDefault();
      var rect = svg.getBoundingClientRect();
      var speed = event.ctrlKey ? 0.012 : 0.0022;
      zoomAround(Math.exp(-event.deltaY * speed), event.clientX - rect.left, event.clientY - rect.top, false);
    }, { passive: false });

    var drag = null;
    var moved = false;

    svg.addEventListener("pointerdown", function (event) {
      if (event.button !== 0) return;
      drag = { x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY };
      moved = false;
    });

    window.addEventListener("pointermove", function (event) {
      if (!drag || !svg.isConnected) return;
      var dx = event.clientX - drag.x, dy = event.clientY - drag.y;
      if (!moved && Math.abs(event.clientX - drag.startX) + Math.abs(event.clientY - drag.startY) < 5) return;
      if (!moved) { moved = true; cancelAnimationFrame(zoomFrame); svg.classList.add("is-dragging"); }
      drag.x = event.clientX; drag.y = event.clientY;
      var scale = box.w / view.w;
      setBox(clampBox({ x: box.x - dx * scale, y: box.y - dy * scale, w: box.w, h: box.h }));
    });

    window.addEventListener("pointerup", function () {
      if (!drag) return;
      drag = null;
      if (svg.isConnected) svg.classList.remove("is-dragging");
    });

    /* после перетаскивания нажатие не должно выбирать точку или снимать выбор */
    svg.addEventListener("click", function (event) {
      if (moved) { moved = false; event.stopPropagation(); event.preventDefault(); }
    }, true);

    var bar = h("div", "net-zoom");
    [["+", "Приблизить", function () { zoomAround(1.5, view.w / 2, view.h / 2, true); }],
     ["−", "Отдалить", function () { zoomAround(1 / 1.5, view.w / 2, view.h / 2, true); }],
     ["вся сеть", "Показать всю сеть", function () { select(null); zoomTo(fullBox()); }]].forEach(function (item) {
      var button = h("button", "net-zoom__item", item[0]);
      button.type = "button";
      button.setAttribute("aria-label", item[1]);
      button.addEventListener("click", item[2]);
      bar.appendChild(button);
    });
    stage.appendChild(bar);
  }

  function focusSelection(instant) {
    var lit = graph.nodes.filter(function (n) { return n.focus; });

    if (view.vertical) {
      /* на узком экране сеть листается, поэтому вместо приближения — прокрутка к выбранной точке */
      var selected = state.selected && graph.byId[state.selected];
      if (selected && !instant) selected.el.scrollIntoView({ block: "start", behavior: "smooth" });
      return;
    }

    /* выбор снят — остаёмся там, где были: человек сам решает, отъезжать ли */
    if (!lit.length) return;

    var pad = 90;
    var x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    lit.forEach(function (n) {
      x0 = Math.min(x0, n.x); x1 = Math.max(x1, n.x);
      y0 = Math.min(y0, n.y); y1 = Math.max(y1, n.y);
    });
    x0 -= pad; x1 += pad; y0 -= pad * 0.6; y1 += pad * 0.8;

    /* справа внизу лежит карточка — подсвеченное вписывается в свободную часть окна слева от неё */
    var reserve = cards.hidden ? 0 : cards.offsetWidth + 44 + 90;
    var freeW = Math.max(view.w - reserve, 300);
    var zoom = Math.min(freeW / (x1 - x0), view.h / (y1 - y0), FOCUS_ZOOM);
    zoom = Math.max(zoom, view.w / (view.W * 1.15));

    var cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    zoomTo({
      x: cx - (freeW / 2) / zoom,
      y: cy - (view.h / 2) / zoom,
      w: view.w / zoom,
      h: view.h / zoom,
    }, instant);
  }

  /* ---------- Управление ---------- */

  document.querySelectorAll("[data-tech]").forEach(function (button) {
    button.addEventListener("click", function () {
      state.tech = button.dataset.tech;
      document.querySelectorAll("[data-tech]").forEach(function (b) {
        b.setAttribute("aria-pressed", b === button ? "true" : "false");
      });
      render();
    });
  });

  document.querySelectorAll("[data-opt]").forEach(function (input) {
    input.addEventListener("change", function () {
      state[input.dataset.opt] = input.checked;
      render();
    });
  });

  var lastWidth = window.innerWidth;
  var resizeTimer = null;
  window.addEventListener("resize", function () {
    if (window.innerWidth === lastWidth) return;
    lastWidth = window.innerWidth;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(render, 150);
  });

  if (location.hash.length > 1) state.selected = decodeURIComponent(location.hash.slice(1));
  render();
})();
