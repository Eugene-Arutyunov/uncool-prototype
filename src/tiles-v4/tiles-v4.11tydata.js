/* Данные /tilesv4/ — те же, что у /tilesv1/–/tilesv3/, но без персоналий (круглых плиток нет)
   и с одним окошком без истории — старым логотипом «Яndex», а также с плиткой-вступлением в центре */
const base = require("../tiles/tiles.11tydata.js");
const sizes = require("../tiles/sizes.json");

const net = JSON.parse(base.tilesJson);
net.persons = [];
const [w, h] = sizes["yandex-rndex"];
net.logo = { label: "Яндекс", src: "/assets/tiles/yandex-rndex.jpg", w, h };
/* плитка-вступление в центре облака: значок Яндекса (Википедия), открывает текст о проекте */
const [iw, ih] = sizes["yandex-icon"];
net.intro = { label: "30 историй Яндекса", src: "/assets/tiles/yandex-icon.jpg", w: iw, h: ih };

module.exports = {
  tilesJson: JSON.stringify(net).replace(/</g, "\\u003c"),
};
