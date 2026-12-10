/* Данные /tilesv4/ — те же, что у /tilesv1/–/tilesv3/, но без персоналий (круглых плиток нет)
   и с одним окошком без истории — старым логотипом «Яndex» */
const base = require("../tiles/tiles.11tydata.js");
const sizes = require("../tiles/sizes.json");

const net = JSON.parse(base.tilesJson);
net.persons = [];
const [w, h] = sizes["yandex-rndex"];
net.logo = { label: "Яндекс", src: "/assets/tiles/yandex-rndex.jpg", w, h };

module.exports = {
  tilesJson: JSON.stringify(net).replace(/</g, "\\u003c"),
};
