/*
  Прототип «сеть плитками», v1. Страница /tilesv1/.
  Общая часть (сеть, плитки, панель истории, подсветка связей) — core.js; здесь только раскладка.

  Сетка как на rekall.me: колонки одинаковой ширины, плитка по высоте — в пропорциях своей картинки,
  каждая следующая (по году) встаёт в самую короткую колонку, поэтому дыр между плитками нет.
  Колонок 7; пока открыта панель истории — 4; на узком экране — 3. Сетка прокручивается.
*/
(function () {
  "use strict";

  var COLUMNS = 7;
  var COLUMNS_PANEL = 4;
  var COLUMNS_NARROW = 3;

  var core = TilesCore();
  var grid = core.grid;

  var columnsNow = 0;
  function layout() {
    var count = core.narrow.matches ? COLUMNS_NARROW : core.panelOpen() ? COLUMNS_PANEL : COLUMNS;
    if (count === columnsNow) return;
    columnsNow = count;
    grid.textContent = "";
    var cols = [], heights = [];
    for (var i = 0; i < count; i++) {
      cols.push(grid.appendChild(core.h("div", "tiles-grid__column")));
      heights.push(0);
    }
    core.nodes.forEach(function (n) {
      var k = heights.indexOf(Math.min.apply(null, heights));
      cols[k].appendChild(n.el);
      heights[k] += core.unit(n);
    });
  }

  core.start(layout);
})();
