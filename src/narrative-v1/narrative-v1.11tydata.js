/* Данные /narrativev1/ — те же, что у /tilesv4/, но без плитки-вступления в центре облака:
   текст «30 историй Яндекса» стоит на первом экране */
const v4 = require("../tiles-v4/tiles-v4.11tydata.js");

const net = JSON.parse(v4.tilesJson.replace(/\\u003c/g, "<"));
delete net.intro;

module.exports = {
  tilesJson: JSON.stringify(net).replace(/</g, "\\u003c"),
};
