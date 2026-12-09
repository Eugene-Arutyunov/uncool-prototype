/*
  Вступление и прогресс для прототипов «сеть плитками» (/tilesv2/, /tilesv3/). Стили — intro.css.
  Заголовок, свёрнутое описание и прогресс-бар. Куда вступление встаёт в сетке, решает раскладка версии.
  Прогресс — доля плиток, которые уже открывали; повторные нажатия на ту же плитку его не двигают.

  TilesIntro(core) возвращает:
    el, box, bar    — само вступление, его текстовый блок и прогресс-бар
    setCount(n)     — число в заголовке; null — число по умолчанию
    visit(id)       — плитку открыли
*/
window.TilesIntro = function (core) {
  "use strict";

  var h = core.h, plural = core.plural, nodes = core.nodes;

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
    if (!id || visited[id]) return;
    visited[id] = true;
    visitedCount++;
    progress();
  }
  progress();

  return { el: intro, box: introBox, bar: bar, setCount: setCount, visit: visit };
};
