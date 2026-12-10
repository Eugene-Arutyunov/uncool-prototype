/*
  Общая часть прототипов «сеть плитками»: /tilesv1/–/tilesv4/. Без библиотек.

  Здесь всё, что у версий одинаково: сеть связей между историями, сами плитки, выезжающая панель истории,
  подсветка связанного при наведении и выбор. Версии отличаются раскладкой: каждая вызывает TilesCore(),
  получает плитки и передаёт свою функцию раскладки в start().

  Точки и связи — те же, что на /network/: истории связаны общими героями, событиями и технологиями.

  hooks (все необязательны):
    onLight(count)  — сколько историй сейчас подсвечено; null — подсветки нет
    onFocus(node)   — плитка под курсором (или та, на которую указывает ссылка в тексте); null — курсор ушёл
    onSelect(id)    — выбрана плитка; null — выбор снят
*/
window.TilesCore = function (hooks) {
  "use strict";
  hooks = hooks || {};

  var data = JSON.parse(document.getElementById("net-data").textContent);
  var grid = document.getElementById("tiles-grid");
  var state = { selected: null };
  /* раскладка версии; задаётся в start() */
  var layout = function () {};

  var orgSet = {};
  data.orgs.forEach(function (name) { orgSet[name] = true; });

  var storyByShort = {};
  data.stories.forEach(function (s) { storyByShort[s.short] = s; });

  /* «Имя?» → имя и признак «под вопросом» */
  function parseRef(ref) {
    var unsure = ref.charAt(ref.length - 1) === "?";
    return { name: unsure ? ref.slice(0, -1) : ref, unsure: unsure };
  }

  /* ---------- Сеть: истории, герои, события, технологии ---------- */

  function buildGraph() {
    var nodes = [];
    var byId = {};

    function add(node) {
      node.links = [];
      nodes.push(node);
      byId[node.id] = node;
      return node;
    }

    function link(a, b, kind, unsure) {
      var edge = { a: a, b: b, kind: kind, unsure: !!unsure };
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
    data.events.forEach(function (e, i) {
      var ev = add({ id: "e" + i, type: "event", label: e.text, year: e.year, event: e });
      e.stories.forEach(function (ref) {
        var r = parseRef(ref);
        var s = storyByShort[r.name];
        if (s) link(byId[s.id], ev, "event", r.unsure);
      });
    });

    /* технологии */
    data.techs.forEach(function (t) {
      var list = data.stories.filter(function (s) { return s.techs.indexOf(t.name) !== -1; });
      if (!list.length) return;
      var tech = add({
        id: "t:" + t.name, type: "tech", label: t.name,
        year: mean(list.map(function (s) { return s.year; })), count: list.length,
      });
      list.forEach(function (s) { link(byId[s.id], tech, "tech", false); });
    });

    return { nodes: nodes };
  }

  function mean(list) {
    return list.reduce(function (a, b) { return a + b; }, 0) / list.length;
  }

  function h(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function hostOf(url) {
    try { return new URL(url).hostname.replace(/^www\./, ""); } catch (e) { return url; }
  }

  function plural(n, one, few, many) {
    var d = n % 10, dd = n % 100;
    if (d === 1 && dd !== 11) return one;
    if (d >= 2 && d <= 4 && (dd < 12 || dd > 14)) return few;
    return many;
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

  /* высота плитки при ширине колонки 1 */
  function unit(n) { return (n.type === "person" ? PERSON_WIDTH : 1) / n.ratio; }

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
    if (hooks.onLight) hooks.onLight(focus ? stories.filter(function (m) { return m.el.classList.contains("is-on"); }).length : null);
    if (hooks.onFocus) hooks.onFocus(n || null);
  }

  /* горит только одна плитка */
  function lightOnly(n) {
    grid.classList.add("is-dim");
    nodes.forEach(function (m) {
      m.el.classList.toggle("is-on", m === n);
      m.el.classList.toggle("is-focus", m === n);
    });
    /* горит одна история — счётчик 1; у человека (наведение на цитату) число не меняется */
    if (n.type === "story" && hooks.onLight) hooks.onLight(1);
    if (hooks.onFocus) hooks.onFocus(n);
  }

  function select(id) {
    var node = id && byId[id];
    state.selected = node ? id : null;
    history.replaceState(null, "", state.selected ? "#" + encodeURIComponent(state.selected) : location.pathname);
    nodes.forEach(function (m) { m.el.classList.toggle("is-selected", m.id === state.selected); });
    if (hooks.onSelect) hooks.onSelect(state.selected);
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
    /* Escape сначала закрывает ролик, если он открыт, и только потом панель */
    if (event.key === "Escape" && !theatre) select(null);
  }, true);

  return {
    grid: grid,
    nodes: nodes,
    stories: stories,
    narrow: narrow,
    h: h,
    plural: plural,
    unit: unit,
    panelOpen: function () { return document.body.classList.contains("has-panel"); },
    panelBody: panelBody,
    /* выбрать плитку по id (null — снять выбор), как нажатием */
    select: select,
    /* текст истории — тот же, что показывает панель; v4 ставит истории в панель одну за другой */
    render: function (node) { return texts[node.label] ? fullText(texts[node.label], node) : shortText(node); },
    /* запуск: первая раскладка, пересчёт при смене узкого и широкого экрана, история из адреса */
    start: function (fn) {
      layout = fn;
      layout();
      narrow.addEventListener("change", function () { layout(); });
      if (location.hash.length > 1) select(decodeURIComponent(location.hash.slice(1)));
    },
  };
};
