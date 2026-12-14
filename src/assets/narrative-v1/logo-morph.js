/*
  Эволюция логотипа Яндекса — анимированная плитка в облаке /narrativev1/.
  Логотипы перетекают друг в друга по кругу: сайт («Яндекс») → 1997 → 1999 → 2004 → 2008 → 2016 → 2021.
  Перенесено из ~/Projects/logo-morph (там — на белом фоне). Здесь без подложки: фон прозрачный,
  красные части красные, тёмные — белые, чтобы читались на чёрном.
  Маски — logo-morph/0..6.png: красный канал — красные части, зелёный — тёмные.
  Перетекание: поля расстояний со знаком двух форм смешиваются, в середине перехода формы «набухают»
  на g·K·4t(1−t) (K — глубина самой толстой формы, g тем больше, чем меньше формы совпадают).
  Считает кадры, только пока холст на экране.
*/
window.LogoMorph = function (canvas, base) {
  "use strict";
  var LOGOS = [
    { name: "Яндекс", red: [228, 40, 38] },
    { name: "1997", red: [254, 13, 13] },
    { name: "1999", red: [212, 93, 46] },
    { name: "2004", red: [238, 36, 43] },
    { name: "2008", red: [239, 38, 43] },
    { name: "2016", red: [255, 12, 12] },
    { name: "2021", red: [247, 71, 41] },
  ];
  var LIGHT = [255, 255, 255];
  var HOLD = 1500, MORPH = 2000;
  var W = canvas.width, H = canvas.height, N = W * H, INF = 1e20;
  var ctx = canvas.getContext("2d", { willReadFrequently: true });

  function edt1d(f, n, d, v, z) {
    var k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (var q = 1; q < n; q++) {
      var s;
      do { var p = v[k]; s = ((f[q] + q * q) - (f[p] + p * p)) / (2 * q - 2 * p); } while (s <= z[k] && --k >= 0);
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    k = 0;
    for (q = 0; q < n; q++) { while (z[k + 1] < q) k++; var pp = v[k]; d[q] = (q - pp) * (q - pp) + f[pp]; }
  }
  function edt(grid) {
    var m = Math.max(W, H), f = new Float64Array(m), d = new Float64Array(m), v = new Int32Array(m), z = new Float64Array(m + 1);
    var x, y;
    for (x = 0; x < W; x++) {
      for (y = 0; y < H; y++) f[y] = grid[y * W + x];
      edt1d(f, H, d, v, z);
      for (y = 0; y < H; y++) grid[y * W + x] = d[y];
    }
    for (y = 0; y < H; y++) {
      for (x = 0; x < W; x++) f[x] = grid[y * W + x];
      edt1d(f, W, d, v, z);
      for (x = 0; x < W; x++) grid[y * W + x] = d[x];
    }
  }
  function sdf(inside) {
    var out = new Float64Array(N), inn = new Float64Array(N), res = new Float32Array(N), any = false, i;
    for (i = 0; i < N; i++) { out[i] = inside[i] ? 0 : INF; inn[i] = inside[i] ? INF : 0; if (inside[i]) any = true; }
    if (!any) { res.fill(1e4); res.depth = 0; return res; }
    edt(out); edt(inn);
    var depth = 0;
    for (i = 0; i < N; i++) {
      res[i] = inside[i] ? -(Math.sqrt(inn[i]) - 0.5) : Math.sqrt(out[i]) - 0.5;
      if (-res[i] > depth) depth = -res[i];
    }
    res.depth = depth;
    return res;
  }
  function loadMask(i) {
    return new Promise(function (ok, fail) {
      var img = new Image();
      img.onload = function () {
        ctx.clearRect(0, 0, W, H);
        ctx.drawImage(img, 0, 0, W, H);
        var px = ctx.getImageData(0, 0, W, H).data;
        var red = new Uint8Array(N), dark = new Uint8Array(N);
        for (var j = 0; j < N; j++) { red[j] = px[j * 4] > 127 ? 1 : 0; dark[j] = px[j * 4 + 1] > 127 ? 1 : 0; }
        ctx.clearRect(0, 0, W, H);
        ok({ red: sdf(red), dark: sdf(dark) });
      };
      img.onerror = fail;
      img.src = base + i + ".png";
    });
  }

  var out = ctx.createImageData(W, H), buf = out.data;
  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  var BULGE_MIN = 0.3, BULGE_MAX = 0.95;
  function overlap(fa, fb) {
    var both = 0, any = 0;
    for (var i = 0; i < N; i += 3) { var a = fa[i] < 0, b = fb[i] < 0; if (a && b) both++; if (a || b) any++; }
    return any ? both / any : 1;
  }
  var bulge = new Map();
  function blend(fa, fb, t, res) {
    var key = fa, m = bulge.get(key), g = m && m.get(fb);
    if (g === undefined) {
      g = BULGE_MIN + (BULGE_MAX - BULGE_MIN) * (1 - overlap(fa, fb));
      if (!m) bulge.set(key, m = new Map());
      m.set(fb, g);
    }
    var K = Math.max(fa.depth, fb.depth), s = 1 - t, lift = g * K * 4 * t * s;
    for (var i = 0; i < N; i++) res[i] = fa[i] * s + fb[i] * t - lift;
  }
  var mixR = new Float32Array(N), mixK = new Float32Array(N);
  function draw(a, b, t, ca, cb) {
    var s = 1 - t;
    blend(a.red, b.red, t, mixR);
    blend(a.dark, b.dark, t, mixK);
    var rr = ca.red[0] * s + cb.red[0] * t, rg = ca.red[1] * s + cb.red[1] * t, rb = ca.red[2] * s + cb.red[2] * t;
    for (var i = 0, j = 0; i < N; i++, j += 4) {
      var r = clamp01(0.5 - mixR[i]), k = clamp01(0.5 - mixK[i]);
      /* тёмные части поверх красных, как в оригинале; цвет — красный или белый, прозрачность — покрытие */
      var R = rr, G = rg, B = rb;
      if (k > 0) { R += (LIGHT[0] - R) * k; G += (LIGHT[1] - G) * k; B += (LIGHT[2] - B) * k; }
      buf[j] = R; buf[j + 1] = G; buf[j + 2] = B; buf[j + 3] = 255 * Math.max(r, k);
    }
    ctx.putImageData(out, 0, 0);
  }

  var visible = true;
  if ("IntersectionObserver" in window) {
    new IntersectionObserver(function (entries) { visible = entries[0].isIntersecting; }).observe(canvas);
  }

  (async function () {
    var fields = [];
    for (var i = 0; i < LOGOS.length; i++) {
      fields.push(await loadMask(i));
      await new Promise(function (r) { setTimeout(r); });
    }
    var cycle = HOLD + MORPH, total = cycle * LOGOS.length, shown = "", start = performance.now();
    function tick(now) {
      requestAnimationFrame(tick);
      if (!visible) return;
      var p = (now - start) % total, n = Math.floor(p / cycle), into = p - n * cycle;
      var m = (n + 1) % LOGOS.length;
      var t = into < HOLD ? 0 : ease((into - HOLD) / MORPH);
      var key = n + ":" + t.toFixed(3);
      if (key !== shown) { draw(fields[n], fields[m], t, LOGOS[n], LOGOS[m]); shown = key; }
      canvas.dataset.logo = t < 0.5 ? LOGOS[n].name : LOGOS[m].name;
    }
    requestAnimationFrame(tick);
  })().catch(function () {});
};
