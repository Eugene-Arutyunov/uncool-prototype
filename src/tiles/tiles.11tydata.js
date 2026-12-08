/*
  Данные страниц /tilesv1/ и /tilesv2/ — та же сеть, что на /network/, только точки показаны плитками-картинками.
  Сеть берётся из network.11tydata.js без изменений, сюда добавляется картинка для каждой точки.

  Картинки: src/assets/tiles/<имя>.jpg — фото, обработанные скриптом glow_screen.py (эффект светящегося экрана).
  Какая картинка у какой точки:
    история с картинкой в markup.js и герой с портретом — имя файла их картинки;
    остальные — по таблице queries.json (тип, название точки, имя файла, запрос в Яндекс.Картинках).
  Откуда взят каждый исходник — sources.json и «Плитки — источники картинок.md».
*/
const network = require("../network/network.11tydata.js");
const markup = require("../network/markup.js");
const queries = require("./queries.json");
const sizes = require("./sizes.json");

const stem = (file) => file.replace(/\.[^.]+$/, "");

/* ключ — тип и название точки, как их называет network.js: story:Лавка, hero:Аркадий Волож, tech:Карты, event:… */
const names = {};
markup.stories.forEach((s) => { if (s.image) names["story:" + s.short] = stem(s.image); });
for (const name in markup.photos) names["hero:" + name] = stem(markup.photos[name]);
queries.forEach(([kind, label, file]) => { names[kind + ":" + label] = file; });

const tiles = {};
for (const key in names) {
  const size = sizes[names[key]];
  if (size) tiles[key] = { src: "/assets/tiles/" + names[key] + ".jpg", w: size[0], h: size[1] };
}

/* Истории на странице — только те, что есть в базе «Истории» в Notion, кроме статуса «Под вопросом».
   Статусы — из экспорта базы (notion-statuses.json), сравнение по названию истории. */
const { statuses } = require("./notion-statuses.json");
const net = JSON.parse(network.netJson);
net.stories = net.stories.filter((s) => statuses[s.title] && statuses[s.title] !== "Под вопросом");
net.tiles = tiles;

/* Персоналии: люди из этих историй, у которых есть фото, — круглые плитки (persons.json) */
const persons = require("./persons.json");
const inStories = new Set();
net.stories.forEach((s) => s.heroes.forEach((ref) => inStories.add(ref.replace(/\?$/, ""))));
net.persons = Object.keys(persons)
  .filter((name) => name !== "_" && inStories.has(name) && sizes[persons[name]])
  .map((name) => {
    const [w, h] = sizes[persons[name]];
    return { name, src: "/assets/tiles/" + persons[name] + ".jpg", w, h };
  });

module.exports = {
  tilesJson: JSON.stringify(net).replace(/</g, "\\u003c"),
};
