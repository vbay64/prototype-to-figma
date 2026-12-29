/* Claude Design to Figma: main thread.
 * Receives measured layer trees from ui.html and builds native Figma nodes.
 * Plain ES2017 on purpose: no build step, no object spread / optional chaining. */

figma.showUI(__html__, { width: 380, height: 640, themeColors: true });

var fontIndex = null;   // family (lower case) -> { family, styles: [{style, weight, italic}] }
var loadedFonts = {};
var fontChoice = {};
var S = null;           // state of the running import

var GENERIC = {
  'system-ui': 'Inter', '-apple-system': 'Inter', 'blinkmacsystemfont': 'Inter', 'ui-sans-serif': 'Inter',
  'sans-serif': 'Inter', 'segoe ui': 'Inter', 'sf pro text': 'Inter', 'sf pro display': 'Inter',
  'helvetica neue': 'Inter', 'helvetica': 'Inter', 'arial': 'Inter',
  'serif': 'Source Serif 4', 'ui-serif': 'Source Serif 4', 'georgia': 'Source Serif 4', 'times new roman': 'Source Serif 4',
  'monospace': 'Roboto Mono', 'ui-monospace': 'Roboto Mono', 'sfmono-regular': 'Roboto Mono',
  'menlo': 'Roboto Mono', 'monaco': 'Roboto Mono', 'consolas': 'Roboto Mono', 'courier new': 'Roboto Mono',
  'cursive': 'Caveat'
};

function warn(msg) { if (S && S.warnings.indexOf(msg) < 0) S.warnings.push(msg); }

function set(node, prop, value) {
  try { node[prop] = value; return true; }
  catch (e) { warn('Could not set ' + prop + ' on "' + node.name + '": ' + (e && e.message || e)); return false; }
}

/* ---------- fonts ---------- */

function styleWeight(style) {
  var s = style.toLowerCase().replace(/[\s_-]/g, '');
  if (/hairline|thin/.test(s)) return 100;
  if (/(extra|ultra)light/.test(s)) return 200;
  if (/light/.test(s)) return 300;
  if (/medium/.test(s)) return 500;
  if (/(semi|demi)bold/.test(s)) return 600;
  if (/(extra|ultra)bold/.test(s)) return 800;
  if (/black|heavy/.test(s)) return 900;
  if (/bold/.test(s)) return 700;
  return 400;
}

async function indexFonts() {
  if (fontIndex) return;
  fontIndex = {};
  var all = await figma.listAvailableFontsAsync();
  all.forEach(function (f) {
    var n = f.fontName, k = n.family.toLowerCase();
    if (!fontIndex[k]) fontIndex[k] = { family: n.family, styles: [] };
    fontIndex[k].styles.push({
      style: n.style, weight: styleWeight(n.style),
      italic: /italic|oblique/i.test(n.style), odd: /condensed|narrow|expanded|wide|caption|display/i.test(n.style)
    });
  });
}

async function fontFor(families, weight, italic) {
  var key = families.join('|') + weight + italic;
  if (fontChoice[key]) return fontChoice[key];
  var entry = null, i, f, wanted = families[0] || 'sans-serif';
  for (i = 0; i < families.length && !entry; i++) {
    f = families[i].toLowerCase();
    entry = fontIndex[f] || fontIndex[(GENERIC[f] || '').toLowerCase()] || null;
  }
  if (!entry) entry = fontIndex['inter'] || fontIndex[Object.keys(fontIndex)[0]];
  if (entry.family.toLowerCase() !== wanted.toLowerCase() && !/^(ui-|-apple|system-ui$|blinkmac|sans-serif$|serif$|monospace$|cursive$)/i.test(wanted)) S.fonts[wanted] = entry.family;
  var best = entry.styles.slice().sort(function (a, b) {
    function score(s) { return Math.abs(s.weight - weight) + (s.italic === italic ? 0 : 1000) + (s.odd ? 50 : 0); }
    return score(a) - score(b);
  })[0];
  var name = { family: entry.family, style: best.style };
  var lk = name.family + '/' + name.style;
  if (!loadedFonts[lk]) { await figma.loadFontAsync(name); loadedFonts[lk] = true; }
  fontChoice[key] = name;
  return name;
}

/* ---------- paints ---------- */

function paints(list) {
  var out = [];
  (list || []).forEach(function (p) {
    if (p.type !== 'IMAGE') { out.push(p); return; }
    var hash = S.images[p.id];
    if (!hash) { out.push({ type: 'SOLID', color: { r: 0.85, g: 0.85, b: 0.87 } }); return; }
    var q = { type: 'IMAGE', scaleMode: p.scaleMode, imageHash: hash };
    if (p.scaleMode === 'CROP') q.imageTransform = [[1, 0, 0], [0, 1, 0]];
    out.push(q);
  });
  return out;
}

function addImages(images) {
  Object.keys(images || {}).forEach(function (id) {
    if (S.images[id]) return;
    try { S.images[id] = figma.createImage(images[id]).hash; }
    catch (e) { warn('An image could not be imported (' + (e && e.message || e) + ').'); }
  });
}

/* ---------- nodes ---------- */

function decorate(node, d) {
  if (d.opacity != null && d.opacity < 1) set(node, 'opacity', d.opacity);
  if (d.blend) set(node, 'blendMode', d.blend);
  if (d.effects && d.effects.length) set(node, 'effects', d.effects);
}

function paintBox(node, d) {
  set(node, 'fills', paints(d.fills));
  if (d.stroke) {
    set(node, 'strokes', [d.stroke.paint]);
    set(node, 'strokeAlign', 'INSIDE');
    var w = d.stroke.w;
    if (w[0] === w[1] && w[1] === w[2] && w[2] === w[3]) set(node, 'strokeWeight', w[0]);
    else {
      set(node, 'strokeTopWeight', w[0]); set(node, 'strokeRightWeight', w[1]);
      set(node, 'strokeBottomWeight', w[2]); set(node, 'strokeLeftWeight', w[3]);
    }
    if (d.stroke.dash) set(node, 'dashPattern', d.stroke.dash);
  }
  if (d.radii) {
    set(node, 'topLeftRadius', d.radii[0]); set(node, 'topRightRadius', d.radii[1]);
    set(node, 'bottomRightRadius', d.radii[2]); set(node, 'bottomLeftRadius', d.radii[3]);
  }
  decorate(node, d);
}

function size(node, w, h) { node.resize(Math.max(0.01, w), Math.max(0.01, h)); }

async function makeText(d) {
  var t = figma.createText(), i, s, at = 0, font;
  font = await fontFor(d.segs[0].families, d.segs[0].weight, d.segs[0].italic);
  t.fontName = font;
  t.characters = d.segs.map(function (x) { return x.text; }).join('');
  for (i = 0; i < d.segs.length; i++) {
    s = d.segs[i];
    var a = at, b = at + s.text.length;
    at = b;
    if (a === b) continue;
    font = await fontFor(s.families, s.weight, s.italic);
    t.setRangeFontName(a, b, font);
    t.setRangeFontSize(a, b, Math.max(1, s.size));
    t.setRangeFills(a, b, s.fills);
    t.setRangeLetterSpacing(a, b, { unit: 'PIXELS', value: s.tracking });
    t.setRangeLineHeight(a, b, s.leading == null ? { unit: 'AUTO' } : { unit: 'PIXELS', value: s.leading });
    if (s.tcase) t.setRangeTextCase(a, b, s.tcase);
    if (s.deco) t.setRangeTextDecoration(a, b, s.deco);
    if (s.href) { try { t.setRangeHyperlink(a, b, { type: 'URL', value: s.href }); } catch (e) { /* not a valid link */ } }
  }
  set(t, 'textAlignHorizontal', d.align);
  if (d.hug) t.textAutoResize = 'WIDTH_AND_HEIGHT';
  else {
    t.textAutoResize = 'HEIGHT';
    t.resize(Math.max(1, d.w), Math.max(1, t.height));
    if (d.maxLines) { set(t, 'textTruncation', 'ENDING'); set(t, 'maxLines', d.maxLines); }
  }
  decorate(t, d);
  S.counts.text++;
  return t;
}

async function make(d) {
  var n, i, c;
  if (d.k === 'text') n = await makeText(d);
  else if (d.k === 'svg') {
    try { n = figma.createNodeFromSvg(d.svg); S.counts.vector++; }
    catch (e) {
      warn('An SVG could not be read and was replaced by a grey box.');
      n = figma.createRectangle(); n.fills = [{ type: 'SOLID', color: { r: 0.85, g: 0.85, b: 0.87 } }];
      size(n, d.w, d.h);
    }
    decorate(n, d);
  } else if (d.k === 'rect') {
    n = figma.createRectangle(); size(n, d.w, d.h); paintBox(n, d); S.counts.shape++;
  } else {
    n = figma.createFrame(); size(n, d.w, d.h); paintBox(n, d);
    n.clipsContent = !!d.clip;
    S.counts.frame++;
    var L = S.options.autoLayout ? d.layout : null;
    if (L) {
      n.layoutMode = L.mode;
      n.primaryAxisSizingMode = 'FIXED'; n.counterAxisSizingMode = 'FIXED';
      n.primaryAxisAlignItems = L.primary; n.counterAxisAlignItems = L.counter;
      n.itemSpacing = L.gap;
      n.paddingTop = L.pad[0]; n.paddingRight = L.pad[1]; n.paddingBottom = L.pad[2]; n.paddingLeft = L.pad[3];
      size(n, d.w, d.h);
    }
    for (i = 0; i < d.children.length; i++) {
      c = d.children[i];
      var cn = await make(c);
      n.appendChild(cn);
      place(cn, c, !!L);
    }
    if (L) {
      // Hug is set last, once every child has its final size.
      if (L.hugH) set(n, 'layoutSizingHorizontal', 'HUG');
      if (L.hugV) set(n, 'layoutSizingVertical', 'HUG');
    }
  }
  n.name = d.name || n.name;
  if (d.locked) n.locked = true;
  return n;
}

function place(n, d, inAuto) {
  if (inAuto && !d.abs) {
    if (d.fillH) set(n, 'layoutSizingHorizontal', 'FILL');
    if (d.fillV && d.k !== 'text') set(n, 'layoutSizingVertical', 'FILL');
    return;
  }
  if (inAuto) set(n, 'layoutPositioning', 'ABSOLUTE');
  if (d.rot) {
    var w = n.width, h = n.height, c = Math.cos(d.rot), s = Math.sin(d.rot);
    var cx = d.x + d.w / 2, cy = d.y + d.h / 2;
    n.relativeTransform = [[c, -s, cx - (w / 2 * c - h / 2 * s)], [s, c, cy - (w / 2 * s + h / 2 * c)]];
    return;
  }
  var x = d.x;
  // Figma's text metrics differ slightly from the browser's: keep the aligned edge fixed.
  if (d.k === 'text' && d.hug) {
    if (d.align === 'CENTER') x += (d.w - n.width) / 2;
    if (d.align === 'RIGHT') x += d.w - n.width;
  }
  n.x = x; n.y = d.y;
}

/* ---------- import session ---------- */

async function begin(m) {
  S = {
    options: m.options, warnings: [], fonts: {}, images: {}, made: [], pages: {}, firstPage: null, offset: {},
    counts: { frame: 0, text: 0, shape: 0, vector: 0 }
  };
  await indexFonts();
  var wanted = m.pages && m.pages.length ? m.pages : [{ id: '', name: m.name }];
  for (var i = 0; i < wanted.length; i++) {
    var page = figma.currentPage;
    if (S.options.newPage || wanted.length > 1) {
      try { page = figma.createPage(); page.name = wanted[i].name || 'Imported design'; }
      catch (e) { page = figma.currentPage; warn('Your Figma plan does not allow more pages, so everything went on the current page.'); }
    }
    S.pages[wanted[i].id] = page;
    if (!S.firstPage) S.firstPage = page;
  }
}

/** x where new work can start on a page without covering what is already there. */
function offsetFor(page) {
  if (S.offset[page.id] == null) {
    var right = null;
    page.children.forEach(function (n) { var r = n.x + n.width; if (right == null || r > right) right = r; });
    S.offset[page.id] = right == null ? 0 : Math.ceil(right) + 200;
  }
  return S.offset[page.id];
}

async function addBoard(b) {
  addImages(b.images);
  var page = S.pages[b.page] || S.firstPage;
  await page.loadAsync();
  var dx = offsetFor(page);
  var n = await make(b.root);
  page.appendChild(n);
  n.name = b.title;
  n.x = b.x + dx; n.y = b.y;
  if (b.radius) set(n, 'cornerRadius', b.radius);
  S.made.push({ node: n, page: page });
}

async function finish() {
  await figma.setCurrentPageAsync(S.firstPage);
  var mine = S.made.filter(function (m) { return m.page === S.firstPage; }).map(function (m) { return m.node; });
  figma.currentPage.selection = mine;
  if (mine.length) figma.viewport.scrollAndZoomIntoView(mine);
  figma.notify('Imported ' + S.made.length + (S.made.length === 1 ? ' artboard' : ' artboards'));
  return { counts: S.counts, warnings: S.warnings, fonts: S.fonts };
}

figma.ui.onmessage = async function (m) {
  var result = null, error = null;
  try {
    if (m.type === 'begin') await begin(m);
    else if (m.type === 'board') await addBoard(m.board);
    else if (m.type === 'finish') result = await finish();
  } catch (e) { error = String(e && e.message || e); }
  figma.ui.postMessage({ re: m.seq, result: result, error: error });
};
