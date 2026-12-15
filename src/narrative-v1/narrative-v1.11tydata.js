/* Данные /narrativev1/ — те же, что у /tilesv4/, но без плитки-вступления в центре облака:
   текст «30 историй Яндекса» стоит на первом экране.

   Сверх этого — разрывы между историями (net.gaps). Облако на первом экране — промоблоки историй,
   а между историями показываются самодостаточные объекты, связанные с только что прочитанной:
     event  — событие (картинка, дата и текст),
     tech   — технология или продукт (картинка и название),
     person — человек с портретом (имя).
   Событие и технология показываются один раз — после самой ранней истории, с которой связаны и где для них
   ещё есть место (не больше max объектов в разрыве; события важнее технологий).
   Люди по разрывам не рассыпаны: все собраны в одном разрыве — после истории people из scenes.json.
   Если у истории всё уже показано раньше, один-два её объекта повторяются, чтобы разрыв не был пустым.
   Ручные добавки и ссылки в конце истории — scenes.json.

   Людей с портретами у v4 нет, поэтому они собираются здесь из persons.json и sizes.json.
   Сам tiles.11tydata.js отсюда не подключается: он уже приходит через v4. */
const v4 = require("../tiles-v4/tiles-v4.11tydata.js");
const persons = require("../tiles/persons.json");
const sizes = require("../tiles/sizes.json");
const fs = require("fs");
const path = require("path");

/* Данные собираются заново при каждой сборке (экспорт — функция), а scenes.json читается с диска, а не через
   require: так правки в нём подхватываются на лету. Через require нельзя — на изменении файла, от которого
   по цепочке зависит network.11tydata.js, слежение Eleventy падает с «Dependency Cycle». По той же причине
   после правки самого этого файла дев-сервер надо перезапустить. */
function build() {
const { max, add, links, people, nocrop } = JSON.parse(fs.readFileSync(path.join(__dirname, "scenes.json"), "utf8"));

const net = JSON.parse(v4.tilesJson.replace(/\\u003c/g, "<"));
delete net.intro;

/* На светлых страницах (разрывы после историй с 2010 года: жёлтая 2010-х и серая 2020-х) картинки без
   свечения и скруглений: вместо картинки со свечением (поле 15% и скруглённый «экран») — сама картинка
   из narrative-v1/plain/ (размеры — plain.json), с пометкой plain. На чёрной странице и в карте — со свечением. */
const plain = JSON.parse(fs.readFileSync(path.join(__dirname, "plain.json"), "utf8"));
const toPlain = (t) => {
  const slug = t && t.src && t.src.split("/").pop().replace(/\.jpg$/, "");
  const size = slug && plain[slug];
  return size ? { ...t, src: "/assets/narrative-v1/plain/" + slug + ".jpg", w: size[0], h: size[1], plain: true } : t;
};

/* Картинки, заменённые по просьбе: ключ плитки → файл. narodnye-sayty — narod.ru на экране старого
   компьютера (со свечением, как было); остальные — из plain/ (без свечения). */
const swap = (file, glow) => glow
  ? { src: "/assets/tiles/" + file + ".jpg", w: sizes[file][0], h: sizes[file][1] }
  : { src: "/assets/narrative-v1/plain/" + file + ".jpg", w: plain[file][0], h: plain[file][1], plain: true };
Object.assign(net.tiles, {
  "story:Народные сайты": swap("narodnye-sayty", true),
  "event:Такси купило Foodfox": swap("foodfox-bag"),
  "tech:Такси": swap("taksi-dark"),
  "event:Водители Такси повезли заказы Лавки и Еды": swap("taksi-dostavka-trunk"),
});

const bare = (ref) => ref.replace(/\?$/, "");
const portrait = (name) => {
  const file = persons[name];
  if (!file || name === "_" || !sizes[file]) return null;
  return { src: "/assets/tiles/" + file + ".jpg", w: sizes[file][0], h: sizes[file][1] };
};
const used = new Set();
const gaps = {};
const chrono = net.stories.slice().sort((a, b) => a.year - b.year || a.short.localeCompare(b.short, "ru"));
chrono.forEach((story) => {
  const list = [];
  const push = (key, obj) => {
    if (used.has(key) || list.length >= max || !obj.src) return;
    used.add(key);
    list.push(obj);
  };
  net.events
    .filter((e) => e.stories.map(bare).includes(story.short))
    .sort((a, b) => a.year - b.year)
    .forEach((e) => push("event:" + e.text, { kind: "event", title: e.date, text: e.text, ...net.tiles["event:" + e.text] }));
  story.techs.forEach((name) => push("tech:" + name, { kind: "tech", title: name, text: "", ...net.tiles["tech:" + name] }));
  /* у истории всё уже показано раньше — чтобы разрыв не был пустым, один-два её объекта повторяются */
  if (!list.length) {
    const again = [];
    story.techs.forEach((name) => {
      if (net.tiles["tech:" + name]) again.push({ kind: "tech", title: name, text: "", ...net.tiles["tech:" + name] });
    });
    list.push(...again.slice(0, 2));
  }
  /* все люди с портретами — в одном разрыве, вместо его собственных объектов */
  if (story.short === people) {
    list.forEach((o) => used.delete(o.kind + ":" + (o.kind === "event" ? o.text : o.title)));
    list.length = 0;
    const seen = new Set();
    chrono.forEach((s) => s.heroes.map(bare).forEach((name) => {
      const p = portrait(name);
      if (p && !seen.has(name)) { seen.add(name); list.push({ kind: "person", title: name, text: "", ...p }); }
    }));
  }
  (add[story.short] || []).forEach((what) => list.push({ kind: what }));
  if (list.length) gaps[story.short] = list;
});

/* «Собственное железо» в разрыве после «Станции» (жёлтая страница 2010-х) — плоская иллюстрация */
(gaps["Станция"] || []).forEach((o, i, list) => {
  if (o.kind === "tech" && o.title === "Собственное железо") list[i] = { ...o, ...swap("t-zhelezo-flat") };
});

chrono.forEach((story) => {
  if (story.year >= 2010 && gaps[story.short]) gaps[story.short] = gaps[story.short].map(toPlain);
});

net.gaps = gaps;
net.links = links;
net.nocrop = nocrop || [];
/* выдуманные для прототипа блоки текста, которыми удлинены короткие истории */
net.filler = JSON.parse(fs.readFileSync(path.join(__dirname, "filler.json"), "utf8"));
delete net.filler._;

return { tilesJson: JSON.stringify(net).replace(/</g, "\\u003c") };
}

module.exports = build;
