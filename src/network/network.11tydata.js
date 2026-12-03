/*
  Данные страницы /network/ — прототипа сети.
  Разметка (кто и что участвует в истории) — в markup.js, она ручная и черновая.
  Описания историй подтягиваются из зеркала базы Notion по названию.
*/
const markup = require("./markup.js");
const db = require("../database/data/database.json");

const byTitle = new Map(db.stories.map((s) => [s.title, s]));

const stories = markup.stories.map((s, i) => {
  const card = byTitle.get(s.title) || {};
  return {
    id: "s" + (i + 1),
    short: s.short,
    title: s.title,
    year: s.year,
    approx: !!s.approx,
    about: card.about || "",
    status: card.status || "",
    unit: card.unit || "",
    /* строки «имя — роль» из поля «Герой» базы, как есть */
    people: String(card.hero || "").split(";").map((x) => x.trim()).filter((x) => x && x !== "—"),
    sources: card.links || [],
    image: s.image ? "/assets/stories/" + s.image : "",
    video: s.video || "",
    heroes: s.heroes,
    techs: s.techs,
  };
}).filter((s, i) => !markup.stories[i].hidden);

const photos = {};
for (const name in markup.photos) photos[name] = "/assets/network/heroes/" + markup.photos[name];

const net = { stories, orgs: markup.orgs, techs: markup.techs, events: markup.events, photos };

module.exports = {
  /* «<» экранируется, чтобы JSON безопасно лежал внутри тега script */
  netJson: JSON.stringify(net).replace(/</g, "\\u003c"),
};
