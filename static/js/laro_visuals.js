(function (global) {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var PHASE_STARTS = [0.0, 2.8, 7.2, 11.8];
  var TOTAL_DURATION = 15.6;

  var SCENE_COLORS = {
    recon: '#047857',
    scand: '#1e40af',
    sacson: '#6d28d9',
    tartan_drive: '#b45309'
  };

  var PHASE_META = [
    {
      id: 0,
      short: '1. Encode',
      color: '#0f766e',
      caption: 'Phase 1 \u2014 Spatiotemporal Encoding & VGGT 3D Sup.: E_{st} extracts windowed h_t, relative g_t, and frozen single-frame bypass z_g.'
    },
    {
      id: 1,
      short: '2. Look-Ahead (LA)',
      color: '#4f46e5',
      caption: 'Phase 2 \u2014 Mode 1 (Look-Ahead): Goal mask OPEN. Shared W_\u03b8 predicts future 4\u00d74 states \u2192 I_\u03c6 decodes a_{LA}, fused 50:50 with diffusion candidates.'
    },
    {
      id: 2,
      short: '3. Roll-Out (RO)',
      color: '#dc2626',
      caption: 'Phase 3 \u2014 Mode 2 (Goal-Masked Roll-Out): Goal MASKED (G_t = \u2205). Shared W_\u03b8 unrolls K=16 candidates \u2192 Latent Bridge S\u2192Z scores vs. z_g.'
    },
    {
      id: 3,
      short: '4. Selected Plan',
      color: '#9f1239',
      caption: 'Phase 4 \u2014 Latent Matching & Ranking: LARO ranks candidates by goal similarity and averages the highest-scoring trajectories.'
    }
  ];

  function el(tag, attrs, parent) {
    var node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        node.setAttribute(k, String(attrs[k]));
      });
    }
    if (parent) parent.appendChild(node);
    return node;
  }

  // Cross-browser SVG math sub/superscript renderer using <tspan> (cached for 60fps updates)
  function setMathText(textEl, str) {
    var s = String(str);
    if (textEl._lastMathStr === s) return;
    textEl._lastMathStr = s;
    while (textEl.firstChild) textEl.removeChild(textEl.firstChild);

    var re = /_\{([^}]+)\}|\^\{([^}]+)\}|_([A-Za-z0-9\u03b8\u03c6\u03c0*]+)|\^([A-Za-z0-9*]+)/g;
    var lastIdx = 0;
    var currentOffset = 0;
    var match;

    function pushPlain(chunk) {
      if (!chunk) return;
      if (currentOffset !== 0) {
        var delta = -currentOffset;
        el('tspan', { dy: delta.toFixed(1) }, textEl).textContent = chunk;
        currentOffset = 0;
      } else {
        textEl.appendChild(document.createTextNode(chunk));
      }
    }

    while ((match = re.exec(s)) !== null) {
      if (match.index > lastIdx) {
        pushPlain(s.slice(lastIdx, match.index));
      }
      var isSub = match[1] !== undefined || match[3] !== undefined;
      var content = match[1] || match[2] || match[3] || match[4];
      var targetOffset = isSub ? 2.4 : -3.0;
      var delta = targetOffset - currentOffset;
      var attrs = { 'font-size': '73%' };
      if (Math.abs(delta) > 0.05) attrs.dy = delta.toFixed(1);
      el('tspan', attrs, textEl).textContent = content;
      currentOffset = targetOffset;
      lastIdx = re.lastIndex;
    }

    if (lastIdx < s.length) {
      pushPlain(s.slice(lastIdx));
    }
  }

  function addMathText(parent, attrs, str) {
    var t = el('text', attrs, parent);
    setMathText(t, str);
    return t;
  }

  function lerpColor(t) {
    var c = Math.max(0, Math.min(1, t));
    var r, g, b;
    if (c < 0.5) {
      var u = c * 2;
      r = Math.round(75 + (180 - 75) * u);
      g = Math.round(123 + (190 - 123) * u);
      b = Math.round(236 + (205 - 236) * u);
    } else {
      var v = (c - 0.5) * 2;
      r = Math.round(180 + (220 - 180) * v);
      g = Math.round(190 + (38 - 190) * v);
      b = Math.round(205 + (38 - 205) * v);
    }
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  }

  function clamp01(x) {
    return x < 0 ? 0 : x > 1 ? 1 : x;
  }

  function smoothstep(edge0, edge1, x) {
    var t = clamp01((x - edge0) / (edge1 - edge0));
    return t * t * (3 - 2 * t);
  }

  function cubicPt(p0, p1, p2, p3, t) {
    var u = 1 - t;
    var tt = t * t;
    var uu = u * u;
    var uuu = uu * u;
    var ttt = tt * t;
    return [
      uuu * p0[0] + 3 * uu * t * p1[0] + 3 * u * tt * p2[0] + ttt * p3[0],
      uuu * p0[1] + 3 * uu * t * p1[1] + 3 * u * tt * p2[1] + ttt * p3[1]
    ];
  }

  function starPoints(cx, cy, outerR, innerR) {
    var pts = [];
    for (var i = 0; i < 10; i++) {
      var ang = -Math.PI * 0.5 + (i * Math.PI) / 5;
      var rad = i % 2 === 0 ? outerR : innerR;
      pts.push((cx + Math.cos(ang) * rad).toFixed(1) + ',' + (cy + Math.sin(ang) * rad).toFixed(1));
    }
    return pts.join(' ');
  }

  function computeCandidateWeights(scores) {
    var n = scores.length;
    var indexed = [];
    var sMin = Infinity;
    var sMax = -Infinity;
    for (var i = 0; i < n; i++) {
      if (scores[i] < sMin) sMin = scores[i];
      if (scores[i] > sMax) sMax = scores[i];
      indexed.push({ idx: i, val: scores[i] });
    }
    indexed.sort(function (a, b) {
      return a.val !== b.val ? a.val - b.val : a.idx - b.idx;
    });
    var span = Math.max(sMax - sMin, 1e-6);
    var weights = new Array(n);
    var order = new Array(n);
    for (var r = 0; r < n; r++) {
      var k = indexed[r].idx;
      order[r] = k;
      var linNorm = (scores[k] - sMin) / span;
      var rankNorm = n > 1 ? r / (n - 1) : 0.5;
      weights[k] = 0.5 * linNorm + 0.5 * rankNorm;
    }
    return { order: order, weights: weights };
  }

  function bestBaselineAte(demo) {
    var vals = [];
    if (demo.opennwm && typeof demo.opennwm.ate === 'number') vals.push(demo.opennwm.ate);
    if (demo.raenwm && typeof demo.raenwm.ate === 'number') vals.push(demo.raenwm.ate);
    if (demo.litenwm && typeof demo.litenwm.ate === 'number') vals.push(demo.litenwm.ate);
    return vals.length ? Math.min.apply(null, vals) : demo.ate_full;
  }

  function computeTransform(demo, box) {
    var allPts = [[0, 0]];
    function pushPath(arr) {
      if (!arr) return;
      for (var i = 0; i < arr.length; i++) allPts.push(arr[i]);
    }
    pushPath(demo.gt);
    pushPath(demo.pred_full);
    demo.cand_xy.forEach(pushPath);
    if (demo.opennwm) pushPath(demo.opennwm.pred);
    if (demo.raenwm) pushPath(demo.raenwm.pred);
    if (demo.litenwm) pushPath(demo.litenwm.pred);

    var minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (var i = 0; i < allPts.length; i++) {
      var lat = -allPts[i][1];
      var fwd = allPts[i][0];
      if (lat < minX) minX = lat;
      if (lat > maxX) maxX = lat;
      if (fwd < minY) minY = fwd;
      if (fwd > maxY) maxY = fwd;
    }
    var spanX = Math.max(maxX - minX, 0.8);
    var spanY = Math.max(maxY - minY, 1.0);
    var padX = spanX * 0.14;
    var padY = spanY * 0.12;
    minX -= padX; maxX += padX;
    minY -= padY * 0.6; maxY += padY * 1.15;

    var scale = Math.min(box.w / (maxX - minX), box.h / (maxY - minY));
    var cx = (minX + maxX) * 0.5;
    var cy = (minY + maxY) * 0.5;
    var bx = box.x + box.w * 0.5;
    var by = box.y + box.h * 0.5;

    function toScreen(pt) {
      var lat = -pt[1];
      var fwd = pt[0];
      return [bx + (lat - cx) * scale, by - (fwd - cy) * scale];
    }
    toScreen.scale = scale;
    toScreen.cx = cx;
    toScreen.cy = cy;
    toScreen.bx = bx;
    toScreen.by = by;
    return toScreen;
  }

  function pathD(pts, toScreen) {
    var origin = toScreen([0, 0]);
    var d = 'M ' + origin[0].toFixed(1) + ' ' + origin[1].toFixed(1);
    for (var i = 0; i < pts.length; i++) {
      var p = toScreen(pts[i]);
      d += ' L ' + p[0].toFixed(1) + ' ' + p[1].toFixed(1);
    }
    return d;
  }

  function trianglePoints(cx, cy, r, up) {
    if (up) {
      return cx.toFixed(1) + ',' + (cy - r).toFixed(1) + ' ' +
        (cx - r * 0.88).toFixed(1) + ',' + (cy + r * 0.75).toFixed(1) + ' ' +
        (cx + r * 0.88).toFixed(1) + ',' + (cy + r * 0.75).toFixed(1);
    }
    return cx.toFixed(1) + ',' + (cy + r).toFixed(1) + ' ' +
      (cx - r * 0.88).toFixed(1) + ',' + (cy - r * 0.75).toFixed(1) + ' ' +
      (cx + r * 0.88).toFixed(1) + ',' + (cy - r * 0.75).toFixed(1);
  }

  function diamondPoints(cx, cy, r) {
    return cx.toFixed(1) + ',' + (cy - r).toFixed(1) + ' ' +
      (cx + r).toFixed(1) + ',' + cy.toFixed(1) + ' ' +
      cx.toFixed(1) + ',' + (cy + r).toFixed(1) + ' ' +
      (cx - r).toFixed(1) + ',' + cy.toFixed(1);
  }

  function drawCanvasMarker(ctx, x, y, kind, color, r) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    if (kind === 'tri-up') {
      ctx.moveTo(x, y - r);
      ctx.lineTo(x - r * 0.88, y + r * 0.75);
      ctx.lineTo(x + r * 0.88, y + r * 0.75);
      ctx.closePath();
    } else if (kind === 'tri-down') {
      ctx.moveTo(x, y + r);
      ctx.lineTo(x - r * 0.88, y - r * 0.75);
      ctx.lineTo(x + r * 0.88, y - r * 0.75);
      ctx.closePath();
    } else if (kind === 'diamond') {
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r, y);
      ctx.lineTo(x, y + r);
      ctx.lineTo(x - r, y);
      ctx.closePath();
    } else if (kind === 'square') {
      ctx.rect(x - r * 0.78, y - r * 0.78, r * 1.56, r * 1.56);
    } else {
      ctx.arc(x, y, r, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.restore();
  }

  function initDualModeExplainer(mountEl, demos) {
    if (!mountEl || !demos) return;
    var sceneKeys = Object.keys(demos);
    if (sceneKeys.length === 0) return;

    var activeKey = demos.recon ? 'recon' : sceneKeys[0];
    var isPlaying = true;
    var simTime = 0.2;
    var lastTs = null;

    mountEl.innerHTML = '';

    var wrap = document.createElement('div');
    wrap.className = 'laro-explainer-wrap';
    mountEl.appendChild(wrap);

    var svg = el('svg', {
      viewBox: '0 0 1120 502',
      class: 'laro-explainer-svg',
      role: 'img',
      'aria-label': 'Interactive LARO dual-mode inference and trajectory selection'
    }, wrap);

    // Strictly laro-/arr-/clip- prefixed <defs>
    var defs = el('defs', {}, svg);
    var filter = el('filter', { id: 'laro-shadow', x: '-6%', y: '-6%', width: '112%', height: '116%' }, defs);
    el('feDropShadow', { dx: '0', dy: '2', stdDeviation: '3', 'flood-color': '#0f172a', 'flood-opacity': '0.06' }, filter);

    var wmGrad = el('linearGradient', { id: 'laro-wm-grad', x1: '0%', y1: '0%', x2: '100%', y2: '0%' }, defs);
    el('stop', { offset: '0%', 'stop-color': '#4f46e5' }, wmGrad);
    el('stop', { offset: '50%', 'stop-color': '#7c3aed' }, wmGrad);
    el('stop', { offset: '100%', 'stop-color': '#dc2626' }, wmGrad);

    var wmHdrClip = el('clipPath', { id: 'laro-wm-hdr-clip' }, defs);
    el('rect', { x: 368, y: 46, width: 224, height: 150, rx: 12 }, wmHdrClip);

    var maskClip = el('clipPath', { id: 'laro-mask-clip' }, defs);
    el('rect', { x: 311, y: 81, width: 38, height: 26, rx: 6 }, maskClip);

    var candGrad = el('linearGradient', { id: 'ro-cand-grad', x1: '0%', y1: '0%', x2: '100%', y2: '0%' }, defs);
    el('stop', { offset: '0%', 'stop-color': '#4b7bec' }, candGrad);
    el('stop', { offset: '50%', 'stop-color': '#b4becd' }, candGrad);
    el('stop', { offset: '100%', 'stop-color': '#dc2626' }, candGrad);

    var bevBgGrad = el('linearGradient', { id: 'laro-bev-bg', x1: '0%', y1: '0%', x2: '0%', y2: '100%' }, defs);
    el('stop', { offset: '0%', 'stop-color': '#f8fafc' }, bevBgGrad);
    el('stop', { offset: '100%', 'stop-color': '#ffffff' }, bevBgGrad);

    var bevHdrClip = el('clipPath', { id: 'laro-bev-hdr-clip' }, defs);
    el('rect', { x: 904, y: 46, width: 196, height: 350, rx: 10 }, bevHdrClip);

    var bevClip = el('clipPath', { id: 'laro-bev-clip' }, defs);
    el('rect', { x: 912, y: 94, width: 180, height: 238, rx: 7 }, bevClip);

    function addMarker(id, color) {
      var m = el('marker', {
        id: id, viewBox: '0 0 10 10', refX: '8', refY: '5',
        markerWidth: '6', markerHeight: '6', orient: 'auto-start-reverse'
      }, defs);
      el('path', { d: 'M 0 1.5 L 8.5 5 L 0 8.5 z', fill: color }, m);
    }
    addMarker('arr-slate', '#64748b');
    addMarker('arr-indigo', '#4f46e5');
    addMarker('arr-teal', '#0d9488');
    addMarker('arr-crimson', '#dc2626');
    addMarker('arr-emerald', '#059669');
    addMarker('arr-blue', '#2563eb');
    addMarker('arr-amber', '#d97706');

    [
      ['clip-h0', 20, 56, 80, 58, 6],
      ['clip-h1', 26, 63, 80, 58, 6],
      ['clip-curr', 32, 70, 80, 58, 6],
      ['clip-goal', 24, 212, 88, 64, 6]
    ].forEach(function (c) {
      var cp = el('clipPath', { id: c[0] }, defs);
      el('rect', { x: c[1], y: c[2], width: c[3], height: c[4], rx: c[5] }, cp);
    });

    // Subtle 3-Zone Framing (y=10..412, 402px tall for generous bottom padding)
    el('rect', { x: 10, y: 10, width: 284, height: 402, rx: 12, fill: '#fafbfc', stroke: '#e5e7eb', 'stroke-width': 1 }, svg);
    el('rect', { x: 304, y: 10, width: 452, height: 402, rx: 12, fill: '#ffffff', stroke: '#e5e7eb', 'stroke-width': 1 }, svg);
    el('rect', { x: 766, y: 10, width: 344, height: 402, rx: 12, fill: '#fafbfc', stroke: '#e5e7eb', 'stroke-width': 1 }, svg);

    // Inference diagram titles
    el('text', { x: 152, y: 30, 'text-anchor': 'middle', 'font-size': 13.5, 'font-weight': 700, fill: '#047857' }, svg).textContent = 'Spatiotemporal Fusion & VGGT Sup.';

    var z2Title = el('text', { x: 530, y: 30, 'text-anchor': 'middle', 'font-size': 13.5, 'font-weight': 700 }, svg);
    el('tspan', { fill: '#4338ca' }, z2Title).textContent = 'Dual-Mode World-Action Model (';
    el('tspan', { fill: '#dc2626' }, z2Title).textContent = 'LA-RO';
    el('tspan', { fill: '#334155' }, z2Title).textContent = ') & ';
    el('tspan', { fill: '#7c3aed' }, z2Title).textContent = 'Nav. Spatiotemp. Latents';

    var z3Title = el('text', { x: 938, y: 30, 'text-anchor': 'middle', 'font-size': 13.5, 'font-weight': 700, fill: '#b91c1c' }, svg);
    z3Title.textContent = 'Latent Matching & Ranking';

    // =========================================================================
    // ZONE 1: Spatiotemporal Fusion & VGGT Sup.
    // =========================================================================
    var imgH0 = el('image', { x: 20, y: 56, width: 80, height: 58, preserveAspectRatio: 'xMidYMid slice', 'clip-path': 'url(#clip-h0)' }, svg);
    el('rect', { x: 20, y: 56, width: 80, height: 58, rx: 6, fill: 'none', stroke: '#cbd5e1', 'stroke-width': 1 }, svg);
    var imgH1 = el('image', { x: 26, y: 63, width: 80, height: 58, preserveAspectRatio: 'xMidYMid slice', 'clip-path': 'url(#clip-h1)' }, svg);
    el('rect', { x: 26, y: 63, width: 80, height: 58, rx: 6, fill: 'none', stroke: '#cbd5e1', 'stroke-width': 1 }, svg);
    var imgCurr = el('image', { x: 32, y: 70, width: 80, height: 58, preserveAspectRatio: 'xMidYMid slice', 'clip-path': 'url(#clip-curr)' }, svg);
    el('rect', { x: 32, y: 70, width: 80, height: 58, rx: 6, fill: 'none', stroke: '#2563eb', 'stroke-width': 1.8 }, svg);
    el('text', { x: 68, y: 146, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 600, fill: '#1e293b' }, svg).textContent = 'History Image';

    var imgGoal = el('image', { x: 24, y: 212, width: 88, height: 64, preserveAspectRatio: 'xMidYMid slice', 'clip-path': 'url(#clip-goal)' }, svg);
    el('rect', { x: 24, y: 212, width: 88, height: 64, rx: 6, fill: 'none', stroke: '#059669', 'stroke-width': 1.8 }, svg);
    el('text', { x: 68, y: 294, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 600, fill: '#1e293b' }, svg).textContent = 'Goal Image';
    var tauBadge = el('text', { x: 68, y: 309, 'text-anchor': 'middle', 'font-size': 12, fill: '#64748b' }, svg);

    // Spatiotemp. Encoder Card
    el('rect', { x: 144, y: 46, width: 140, height: 298, rx: 10, fill: '#ffffff', stroke: '#94a3b8', 'stroke-width': 1.4, filter: 'url(#laro-shadow)' }, svg);
    el('text', { x: 214, y: 67, 'text-anchor': 'middle', 'font-size': 13, 'font-weight': 700, fill: '#0f172a' }, svg).textContent = 'Spatiotemp. Encoder';

    // Top inner card: Spatiotemp. Context
    el('rect', { x: 154, y: 78, width: 120, height: 138, rx: 8, fill: '#f0fdfa', stroke: '#0d9488', 'stroke-width': 1.3 }, svg);
    el('text', { x: 214, y: 95, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 700, fill: '#0f766e' }, svg).textContent = 'Spatiotemp. Context';

    var histBars = [];
    var barFills = ['#0f766e', '#0d9488', '#14b8a6', '#2dd4bf', '#5eead4'];
    for (var hb = 0; hb < 5; hb++) {
      histBars.push(el('rect', {
        x: 163, y: 110 + hb * 13, width: 36, height: 8.5, rx: 4.25,
        fill: barFills[hb], stroke: '#0f766e', 'stroke-width': 0.55
      }, svg));
    }
    addMathText(svg, { x: 181, y: 198, 'text-anchor': 'middle', 'font-size': 10.5, 'font-weight': 600, fill: '#0f766e' }, 'History h_t');

    var goalGridCells = [];
    for (var gr = 0; gr < 4; gr++) {
      for (var gc = 0; gc < 4; gc++) {
        goalGridCells.push(el('rect', {
          x: 218 + gc * 10.8, y: 111 + gr * 10.8, width: 8.8, height: 8.8, rx: 2.0,
          fill: '#2dd4bf', stroke: '#0f766e', 'stroke-width': 0.65
        }, svg));
      }
    }
    addMathText(svg, { x: 239, y: 198, 'text-anchor': 'middle', 'font-size': 10.5, 'font-weight': 600, fill: '#0f766e' }, 'Goal g_t');

    // Bottom inner card: VGGT 3D Sup. (Train-Only)
    var vggtGroup = el('g', {}, svg);
    el('rect', { x: 154, y: 226, width: 120, height: 106, rx: 8, fill: '#fffbeb', stroke: '#d97706', 'stroke-width': 1.4, 'stroke-dasharray': '5 3' }, vggtGroup);
    el('text', { x: 214, y: 243, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, fill: '#b45309' }, vggtGroup).textContent = 'VGGT 3D Sup.';

    el('polygon', { points: '171,261 182,267 182,279 171,285 160,279 160,267', fill: '#fde68a', 'fill-opacity': '0.55', stroke: '#d97706', 'stroke-width': 1.3, 'stroke-linejoin': 'round' }, vggtGroup);
    el('path', { d: 'M 160 267 L 171 273 L 182 267 M 171 273 L 171 285', fill: 'none', stroke: '#d97706', 'stroke-width': 1.2 }, vggtGroup);

    el('rect', { x: 187, y: 256, width: 82, height: 34, rx: 5, fill: '#ffffff', stroke: '#fcd34d', 'stroke-width': 1 }, vggtGroup);
    el('text', { x: 228, y: 270, 'text-anchor': 'middle', 'font-size': 10, 'font-weight': 700, fill: '#92400e' }, vggtGroup).textContent = 'Frozen Teacher';
    el('text', { x: 228, y: 283, 'text-anchor': 'middle', 'font-size': 9.5, 'font-weight': 600, fill: '#b45309' }, vggtGroup).textContent = '3D Geo. Distill.';
    el('text', { x: 214, y: 318, 'text-anchor': 'middle', 'font-size': 11.5, 'font-weight': 700, fill: '#92400e' }, vggtGroup).textContent = '(Train-Only)';

    // Connectors from Images -> Encoder
    el('path', { d: 'M 112 96 C 128 96, 128 118, 144 118', fill: 'none', stroke: '#64748b', 'stroke-width': 1.7, 'marker-end': 'url(#arr-slate)' }, svg);
    el('path', { d: 'M 112 238 C 128 238, 128 184, 144 184', fill: 'none', stroke: '#64748b', 'stroke-width': 1.7, 'marker-end': 'url(#arr-slate)' }, svg);

    // Bottom emerald dashed z_g bypass (y=392, 10px margin above y=412 zone bottom)
    var pipeZgBypass = el('path', {
      d: 'M 68 315 L 68 386 C 68 392, 73 392, 80 392 L 826 392 C 835 392, 835 387, 835 380',
      fill: 'none', stroke: '#10b981', 'stroke-width': 2.0, 'stroke-dasharray': '6 4', 'marker-end': 'url(#arr-emerald)'
    }, svg);
    el('rect', { x: 422, y: 381, width: 258, height: 21, rx: 10.5, fill: '#ecfdf5', stroke: '#a7f3d0' }, svg);
    addMathText(svg, { x: 551, y: 395, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 600, fill: '#065f46' }, 'Single-Frame z_g Bypass (0 Pixel Decoder)');

    // =========================================================================
    // ZONE 2: Dual-Mode World-Action Model (LA-RO) & Nav. Spatiotemp. Latents
    // =========================================================================
    var pipeEncToMask = el('path', { d: 'M 284 94 L 311 94', fill: 'none', stroke: '#dc2626', 'stroke-width': 2.0 }, svg);
    var pipeMaskToWm = el('path', { d: 'M 349 94 L 368 94', fill: 'none', stroke: '#dc2626', 'stroke-width': 2.0, 'marker-end': 'url(#arr-crimson)' }, svg);
    var pipeEncToWmLa = el('path', { d: 'M 284 148 L 368 148', fill: 'none', stroke: '#4f46e5', 'stroke-width': 2.0, 'marker-end': 'url(#arr-indigo)' }, svg);
    var pipeEncToDiff = el('path', { d: 'M 284 196 C 318 196, 316 303, 368 303', fill: 'none', stroke: '#2563eb', 'stroke-width': 2.0, 'marker-end': 'url(#arr-blue)' }, svg);

    // Mechanical Goal-Mask Shutter (x=311..349, y=81..107)
    var maskGroup = el('g', {}, svg);
    var maskRect = el('rect', { x: 311, y: 81, width: 38, height: 26, rx: 6, fill: '#eef2ff', stroke: '#a5b4fc', 'stroke-width': 1.5 }, maskGroup);
    el('path', { d: 'M 318 94 Q 330 85, 342 94 Q 330 103, 318 94 Z', fill: 'none', stroke: '#4338ca', 'stroke-width': 1.4 }, maskGroup);
    el('circle', { cx: 330, cy: 94, r: 3.1, fill: '#4338ca' }, maskGroup);
    var maskShutterClipGrp = el('g', { 'clip-path': 'url(#laro-mask-clip)' }, maskGroup);
    var maskShutter = el('rect', { x: 311, y: 81, width: 38, height: 0, fill: '#dc2626', opacity: 0.9 }, maskShutterClipGrp);
    var maskSlash = el('line', { x1: 319, y1: 102, x2: 341, y2: 86, stroke: '#ffffff', 'stroke-width': 2.2, 'stroke-linecap': 'round', opacity: 0 }, maskGroup);
    var maskTxt = addMathText(maskGroup, { x: 330, y: 118, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 700, fill: '#4f46e5' }, 'G_t Open');

    // SHARED WEIGHTS World Model W_theta (x=368..592, y=46..196)
    var wmHalo = el('rect', { x: 364, y: 42, width: 232, height: 158, rx: 15, fill: 'none', stroke: '#4f46e5', 'stroke-width': 4, opacity: 0.16 }, svg);
    var wmBox = el('rect', { x: 368, y: 46, width: 224, height: 150, rx: 12, fill: '#ffffff', stroke: '#4f46e5', 'stroke-width': 2.3, filter: 'url(#laro-shadow)' }, svg);
    var wmHdrClipGrp = el('g', { 'clip-path': 'url(#laro-wm-hdr-clip)' }, svg);
    var wmHeader = el('rect', { x: 368, y: 46, width: 224, height: 28, fill: '#eef2ff' }, wmHdrClipGrp);
    var wmHeaderLine = el('line', { x1: 368, y1: 74, x2: 592, y2: 74, stroke: '#c7d2fe', 'stroke-width': 1 }, wmHdrClipGrp);
    var wmTitle = el('text', { x: 480, y: 64, 'text-anchor': 'middle', 'font-size': 12.5, 'font-weight': 700, fill: '#312e81' }, svg);
    wmTitle.textContent = 'SHARED WEIGHTS \u00b7 World Model';

    // Tight 3-layer stacked 4x4 rounded-square latent grid inside W_theta
    var wmStack0 = el('rect', { x: 378, y: 84, width: 62, height: 62, rx: 6, fill: '#f5f3ff', stroke: '#ddd6fe', 'stroke-width': 1 }, svg);
    var wmStack1 = el('rect', { x: 383, y: 89, width: 62, height: 62, rx: 6, fill: '#eef2ff', stroke: '#c7d2fe', 'stroke-width': 1 }, svg);
    var wmStack2 = el('rect', { x: 388, y: 94, width: 62, height: 62, rx: 6, fill: '#ffffff', stroke: '#818cf8', 'stroke-width': 1.2 }, svg);
    var tokenCells = [];
    for (var r = 0; r < 4; r++) {
      for (var c = 0; c < 4; c++) {
        tokenCells.push(el('rect', {
          x: 394 + c * 13, y: 100 + r * 13, width: 10.5, height: 10.5, rx: 2.2,
          fill: '#818cf8', stroke: '#4338ca', 'stroke-width': 0.65
        }, svg));
      }
    }
    var wmGridLbl = el('text', { x: 419, y: 181, 'text-anchor': 'middle', 'font-size': 10.5, 'font-weight': 700, fill: '#4338ca' }, svg);
    wmGridLbl.textContent = '4\u00d74 Latents';

    // Single crisp Roll-Out <-> Look-Ahead pills (no double borders)
    var roPillRect = el('rect', { x: 475, y: 84, width: 102, height: 25, rx: 6, fill: '#dc2626', stroke: '#b91c1c', 'stroke-width': 1.2 }, svg);
    var roPillTxt = el('text', { x: 526, y: 100.5, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, fill: '#ffffff' }, svg);
    roPillTxt.textContent = 'Roll-Out';

    el('text', { x: 526, y: 121, 'text-anchor': 'middle', 'font-size': 14.5, 'font-weight': 700, fill: '#475569' }, svg).textContent = '\u2195';

    var laPillRect = el('rect', { x: 475, y: 127, width: 102, height: 25, rx: 6, fill: '#4f46e5', stroke: '#4338ca', 'stroke-width': 1.2 }, svg);
    var laPillTxt = el('text', { x: 526, y: 143.5, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, fill: '#ffffff' }, svg);
    laPillTxt.textContent = 'Look-Ahead';

    var wmStatusTxt = addMathText(svg, { x: 527, y: 181, 'text-anchor': 'middle', 'font-size': 10.5, 'font-weight': 600, fill: '#334155' }, '[MASK_a] \u00b7 G_t Open');

    // Dashed conditioning W_theta -> Action Diffusion
    var pipeWmToDiff = el('path', { d: 'M 477 196 L 477 252', fill: 'none', stroke: '#4f46e5', 'stroke-width': 1.7, 'stroke-dasharray': '4 3', 'marker-end': 'url(#arr-indigo)' }, svg);
    addMathText(svg, { x: 514, y: 226, 'text-anchor': 'middle', 'font-size': 10.5, 'font-weight': 600, fill: '#64748b' }, 'sg(a_{LA})');

    // Action Diffusion (x=368..586, y=252..354) cleanly clear of Roll-Out loopback pill
    var diffHalo = el('rect', { x: 364, y: 248, width: 226, height: 110, rx: 14, fill: 'none', stroke: '#2563eb', 'stroke-width': 3.5, opacity: 0 }, svg);
    el('rect', { x: 368, y: 252, width: 218, height: 102, rx: 11, fill: '#ffffff', stroke: '#2563eb', 'stroke-width': 1.9, filter: 'url(#laro-shadow)' }, svg);
    el('text', { x: 477, y: 273, 'text-anchor': 'middle', 'font-size': 13.5, 'font-weight': 700, fill: '#1e3a8a' }, svg).textContent = 'Action Diffusion';
    var ddpmRing = el('circle', { cx: 414, cy: 310, r: 15, fill: '#eff6ff', stroke: '#2563eb', 'stroke-width': 1.8, 'stroke-dasharray': '18 6' }, svg);
    el('text', { x: 414, y: 314, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 800, fill: '#1d4ed8' }, svg).textContent = '10\u00d7';
    el('text', { x: 414, y: 342, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 600, fill: '#1d4ed8' }, svg).textContent = '10-Step DDPM';

    el('path', { d: 'M 437 310 L 460 310', fill: 'none', stroke: '#2563eb', 'stroke-width': 1.6, 'marker-end': 'url(#arr-blue)' }, svg);

    // K candidate fan curves inside Action Diffusion
    el('circle', { cx: 473, cy: 310, r: 3.4, fill: '#0f172a' }, svg);
    var fanOffsets = [-20, -10, 0, 10, 20];
    var diffFanPaths = [];
    for (var fi = 0; fi < fanOffsets.length; fi++) {
      diffFanPaths.push(el('path', {
        d: 'M 473 310 Q 520 ' + (310 + fanOffsets[fi] * 0.45) + ', 564 ' + (310 + fanOffsets[fi]),
        fill: 'none', stroke: '#2563eb', 'stroke-width': fi === 2 ? 2.1 : 1.3,
        'stroke-dasharray': fi % 2 === 1 ? '3 2' : 'none', opacity: fi === 2 ? 0.95 : 0.72
      }, svg));
    }
    el('text', { x: 520, y: 342, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 600, fill: '#1e40af' }, svg).textContent = 'K Candidates';

    // Top-Right Stack: Latent Bridge (S -> Z) (x=622..746, y=46..126)
    el('rect', { x: 622, y: 46, width: 124, height: 80, rx: 9, fill: '#ffffff', stroke: '#dc2626', 'stroke-width': 1.7, filter: 'url(#laro-shadow)' }, svg);
    el('text', { x: 684, y: 65, 'text-anchor': 'middle', 'font-size': 12.5, 'font-weight': 700, fill: '#991b1b' }, svg).textContent = 'Latent Bridge';
    el('text', { x: 631, y: 100, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, 'font-style': 'italic', fill: '#b91c1c' }, svg).textContent = 'S';
    el('rect', { x: 638, y: 77, width: 27, height: 27, rx: 3.5, fill: '#fef2f2', stroke: '#fecaca', 'stroke-width': 0.9 }, svg);
    var bridgeRedCells = [];
    var bridgeTealCells = [];
    for (var br = 0; br < 4; br++) {
      for (var bc = 0; bc < 4; bc++) {
        bridgeRedCells.push(el('rect', {
          x: 642 + bc * 6.8, y: 81 + br * 6.8, width: 5.2, height: 5.2, rx: 1.2,
          fill: '#f87171', stroke: '#dc2626', 'stroke-width': 0.5
        }, svg));
        bridgeTealCells.push(el('rect', {
          x: 696 + bc * 6.8, y: 81 + br * 6.8, width: 5.2, height: 5.2, rx: 1.2,
          fill: '#2dd4bf', stroke: '#0d9488', 'stroke-width': 0.5
        }, svg));
      }
    }
    el('path', { d: 'M 672 94 L 690 94', fill: 'none', stroke: '#dc2626', 'stroke-width': 1.6, 'marker-end': 'url(#arr-crimson)' }, svg);
    el('text', { x: 733, y: 100, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, 'font-style': 'italic', fill: '#0f766e' }, svg).textContent = 'Z';

    // Middle-Right Stack: Inv. Dynamics (x=622..746, y=144..220)
    el('rect', { x: 622, y: 144, width: 124, height: 76, rx: 9, fill: '#ffffff', stroke: '#4f46e5', 'stroke-width': 1.7, filter: 'url(#laro-shadow)' }, svg);
    el('text', { x: 684, y: 163, 'text-anchor': 'middle', 'font-size': 12.5, 'font-weight': 700, fill: '#3730a3' }, svg).textContent = 'Inv. Dynamics';
    var idmP0 = [636, 196], idmP1 = [659, 176], idmP2 = [696, 206], idmP3 = [730, 184];
    el('path', {
      d: 'M ' + idmP0[0] + ' ' + idmP0[1] + ' C ' + idmP1[0] + ' ' + idmP1[1] + ', ' + idmP2[0] + ' ' + idmP2[1] + ', ' + idmP3[0] + ' ' + idmP3[1],
      fill: 'none', stroke: '#4f46e5', 'stroke-width': 2.0, 'marker-end': 'url(#arr-indigo)'
    }, svg);
    [0.0, 0.28, 0.56, 0.80].forEach(function (tv, idx) {
      var pt = cubicPt(idmP0, idmP1, idmP2, idmP3, tv);
      el('circle', {
        cx: pt[0].toFixed(1), cy: pt[1].toFixed(1), r: idx === 0 ? 3.4 : 2.7,
        fill: idx === 0 ? '#0f172a' : '#4f46e5', stroke: '#ffffff', 'stroke-width': 1.1
      }, svg);
    });
    addMathText(svg, { x: 684, y: 212, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 600, fill: '#4338ca' }, 'Draft a_{LA}');

    // Venn Fusion Node (cx=684, cy=303)
    var fuseHalo = el('circle', { cx: 684, cy: 303, r: 29, fill: 'none', stroke: '#4f46e5', 'stroke-width': 3.0, opacity: 0 }, svg);
    el('circle', { cx: 684, cy: 303, r: 24, fill: '#ffffff', stroke: '#4f46e5', 'stroke-width': 2.0, filter: 'url(#laro-shadow)' }, svg);
    var fuseC1 = el('circle', { cx: 678, cy: 301, r: 10.5, fill: '#60a5fa', 'fill-opacity': '0.45', stroke: '#2563eb', 'stroke-width': 1.1 }, svg);
    var fuseC2 = el('circle', { cx: 690, cy: 305, r: 10.5, fill: '#5eead4', 'fill-opacity': '0.45', stroke: '#0d9488', 'stroke-width': 1.1 }, svg);
    el('text', { x: 684, y: 342, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, fill: '#334155' }, svg).textContent = 'Fusion';

    // Center Pipes
    var pipeWmToBridge = el('path', { d: 'M 592 86 L 622 86', fill: 'none', stroke: '#dc2626', 'stroke-width': 2.1, 'marker-end': 'url(#arr-crimson)' }, svg);
    var pipeWmToIdm = el('path', { d: 'M 592 168 L 622 168', fill: 'none', stroke: '#4f46e5', 'stroke-width': 2.1, 'marker-end': 'url(#arr-indigo)' }, svg);
    var pipeIdmToFuse = el('path', { d: 'M 684 220 L 684 279', fill: 'none', stroke: '#4f46e5', 'stroke-width': 2.1, 'marker-end': 'url(#arr-indigo)' }, svg);
    var pipeDiffToFuse = el('path', { d: 'M 586 303 L 660 303', fill: 'none', stroke: '#2563eb', 'stroke-width': 2.1, 'marker-end': 'url(#arr-blue)' }, svg);

    // Clean Roll-Out loopback curve & non-overlapping Roll-Out pill centered at (626, 244)
    var pipeRolloutLoop = el('path', {
      d: 'M 665 286 C 636 254, 608 232, 558 196',
      fill: 'none', stroke: '#dc2626', 'stroke-width': 2.5, 'marker-end': 'url(#arr-crimson)'
    }, svg);
    var loopBadgeBg = el('rect', { x: 595, y: 235, width: 62, height: 18, rx: 9, fill: '#fef2f2', stroke: '#fecaca' }, svg);
    var loopBadgeTxt = el('text', { x: 626, y: 247, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 700, fill: '#b91c1c' }, svg);
    loopBadgeTxt.textContent = 'Roll-Out';

    // Calm focal pulse tracers (only 4 total, 1-2 active at a time)
    var dotLa = el('circle', { r: 4.3, fill: '#4f46e5', opacity: 0 }, svg);
    var dotDiff = el('circle', { r: 4.3, fill: '#2563eb', opacity: 0 }, svg);
    var dotRoLoop = el('circle', { r: 4.4, fill: '#dc2626', opacity: 0 }, svg);
    var dotRoOut = el('circle', { r: 4.4, fill: '#dc2626', opacity: 0 }, svg);

    // =========================================================================
    // ZONE 3: Latent Matching & Ranking
    // =========================================================================
    el('rect', { x: 776, y: 46, width: 118, height: 98, rx: 9, fill: '#ffffff', stroke: '#dc2626', 'stroke-width': 1.7, filter: 'url(#laro-shadow)' }, svg);
    el('text', { x: 835, y: 66, 'text-anchor': 'middle', 'font-size': 12.5, 'font-weight': 700, fill: '#991b1b' }, svg).textContent = 'Goal Similarity';
    el('path', { d: 'M 791 84 L 784 103 L 791 122', fill: 'none', stroke: '#0f766e', 'stroke-width': 2.0, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, svg);
    el('path', { d: 'M 879 84 L 886 103 L 879 122', fill: 'none', stroke: '#0f766e', 'stroke-width': 2.0, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, svg);
    var matchCells = [];
    for (var mr = 0; mr < 4; mr++) {
      for (var mc = 0; mc < 4; mc++) {
        matchCells.push(el('rect', {
          x: 796 + mc * 8.2, y: 87 + mr * 8.2, width: 6.4, height: 6.4, rx: 1.4,
          fill: '#5eead4', stroke: '#0d9488', 'stroke-width': 0.55
        }, svg));
        matchCells.push(el('rect', {
          x: 843 + mc * 8.2, y: 87 + mr * 8.2, width: 6.4, height: 6.4, rx: 1.4,
          fill: '#2dd4bf', stroke: '#0f766e', 'stroke-width': 0.55
        }, svg));
      }
    }
    el('text', { x: 835, y: 110, 'text-anchor': 'middle', 'font-size': 15.5, 'font-weight': 700, fill: '#0f766e' }, svg).textContent = ',';

    var pipeBridgeToMatcher = el('path', { d: 'M 746 86 L 776 86', fill: 'none', stroke: '#dc2626', 'stroke-width': 2.1, 'marker-end': 'url(#arr-crimson)' }, svg);
    var pipeBypassToMatcher = el('path', { d: 'M 835 166 L 835 144', fill: 'none', stroke: '#10b981', 'stroke-width': 1.9, 'stroke-dasharray': '4 3', 'marker-end': 'url(#arr-emerald)' }, svg);

    // K Roll-Out Scores Bar Card (x=776..894, y=166..380)
    el('rect', { x: 776, y: 166, width: 118, height: 214, rx: 8, fill: '#ffffff', stroke: '#e2e8f0', 'stroke-width': 1.2 }, svg);
    el('text', { x: 835, y: 185, 'text-anchor': 'middle', 'font-size': 12, 'font-weight': 700, fill: '#334155' }, svg).textContent = 'K Roll-Out Scores';
    el('rect', { x: 781, y: 198, width: 29, height: 156, rx: 3, fill: '#fef2f2', opacity: 0.72 }, svg);
    el('line', { x1: 781, y1: 250, x2: 889, y2: 250, stroke: '#f1f5f9', 'stroke-width': 0.9 }, svg);
    el('line', { x1: 781, y1: 302, x2: 889, y2: 302, stroke: '#f1f5f9', 'stroke-width': 0.9 }, svg);
    var scoreBarsGroup = el('g', {}, svg);
    el('line', { x1: 781, y1: 354, x2: 889, y2: 354, stroke: '#cbd5e1', 'stroke-width': 1.0 }, svg);
    el('line', { x1: 810, y1: 198, x2: 810, y2: 354, stroke: '#dc2626', 'stroke-width': 1.3, 'stroke-dasharray': '3 3' }, svg);
    el('text', { x: 835, y: 370, 'text-anchor': 'middle', 'font-size': 11, 'font-weight': 600, fill: '#475569' }, svg).textContent = 'LARO Selected Plan';

    // SE(2) Plan BEV Plot Card (x=904..1100, y=46..396)
    el('rect', { x: 904, y: 46, width: 196, height: 350, rx: 10, fill: '#ffffff', stroke: '#cbd5e1', 'stroke-width': 1.25, filter: 'url(#laro-shadow)' }, svg);
    var bevHdrGrp = el('g', { 'clip-path': 'url(#laro-bev-hdr-clip)' }, svg);
    el('rect', { x: 904, y: 46, width: 196, height: 44, fill: '#f8fafc' }, bevHdrGrp);
    el('line', { x1: 904, y1: 90, x2: 1100, y2: 90, stroke: '#e2e8f0', 'stroke-width': 1 }, bevHdrGrp);

    var bevTitle = el('text', { x: 1002, y: 62, 'text-anchor': 'middle', 'font-size': 12.5, 'font-weight': 700, fill: '#0f172a' }, svg);
    el('rect', { x: 915, y: 68, width: 74, height: 16, rx: 8, fill: '#fef2f2', stroke: '#fecaca', 'stroke-width': 0.9 }, svg);
    var bevLaroPillTxt = el('text', { x: 952, y: 79.2, 'text-anchor': 'middle', 'font-size': 10, 'font-weight': 700, fill: '#b91c1c' }, svg);
    el('rect', { x: 994, y: 68, width: 91, height: 16, rx: 8, fill: '#f1f5f9', stroke: '#e2e8f0', 'stroke-width': 0.9 }, svg);
    var bevBestPillTxt = el('text', { x: 1039.5, y: 79.2, 'text-anchor': 'middle', 'font-size': 10, 'font-weight': 600, fill: '#475569' }, svg);

    // Grounded Spatial BEV Map Viewport
    el('rect', { x: 912, y: 94, width: 180, height: 238, rx: 7, fill: 'url(#laro-bev-bg)', stroke: '#e2e8f0', 'stroke-width': 1.0 }, svg);
    var bevClipGrp = el('g', { 'clip-path': 'url(#laro-bev-clip)' }, svg);
    var bevPathsGroup = el('g', {}, bevClipGrp);
    el('text', { x: 918, y: 105, 'font-size': 9, 'font-weight': 600, fill: '#94a3b8' }, bevClipGrp).textContent = 'Fwd \u2191';

    // Crisp Two-Row Legend & Footer
    el('line', { x1: 912, y1: 339, x2: 1092, y2: 339, stroke: '#f1f5f9', 'stroke-width': 1 }, svg);
    el('line', { x1: 916, y1: 352, x2: 929, y2: 352, stroke: '#0f172a', 'stroke-width': 1.9, 'stroke-dasharray': '3 2' }, svg);
    el('rect', { x: 920.5, y: 350, width: 4, height: 4, rx: 0.6, fill: '#0f172a', stroke: '#ffffff', 'stroke-width': 0.5 }, svg);
    el('text', { x: 932, y: 355, 'font-size': 9.5, 'font-weight': 600, fill: '#0f172a' }, svg).textContent = 'GT';

    el('line', { x1: 954, y1: 352, x2: 968, y2: 352, stroke: '#dc2626', 'stroke-width': 2.4, 'stroke-linecap': 'round' }, svg);
    el('polygon', { points: starPoints(961, 352, 3.6, 1.6), fill: '#dc2626', stroke: '#0f172a', 'stroke-width': 0.45 }, svg);
    el('text', { x: 971, y: 355, 'font-size': 9.5, 'font-weight': 700, fill: '#b91c1c' }, svg).textContent = 'LARO';

    el('rect', { x: 1008, y: 350.5, width: 15, height: 3, rx: 1.5, fill: 'url(#ro-cand-grad)' }, svg);
    el('text', { x: 1026, y: 355, 'font-size': 9.5, fill: '#475569' }, svg).textContent = 'RO Cands';

    el('line', { x1: 914, y1: 368, x2: 923, y2: 368, stroke: '#d97706', 'stroke-width': 1.6 }, svg);
    el('polygon', { points: trianglePoints(918.5, 368, 2.7, true), fill: '#d97706', stroke: '#ffffff', 'stroke-width': 0.6 }, svg);
    el('text', { x: 926, y: 371, 'font-size': 9.5, fill: '#b45309' }, svg).textContent = 'OpenNWM';

    var raeLegendGrp = el('g', {}, svg);
    el('line', { x1: 974, y1: 368, x2: 983, y2: 368, stroke: '#0d9488', 'stroke-width': 1.6 }, raeLegendGrp);
    el('polygon', { points: diamondPoints(978.5, 368, 2.7), fill: '#0d9488', stroke: '#ffffff', 'stroke-width': 0.6 }, raeLegendGrp);
    el('text', { x: 986, y: 371, 'font-size': 9.5, fill: '#0f766e' }, raeLegendGrp).textContent = 'RAE-NWM';

    el('line', { x1: 1034, y1: 368, x2: 1043, y2: 368, stroke: '#7c3aed', 'stroke-width': 1.6 }, svg);
    el('polygon', { points: trianglePoints(1038.5, 368, 2.7, false), fill: '#7c3aed', stroke: '#ffffff', 'stroke-width': 0.6 }, svg);
    el('text', { x: 1046, y: 371, 'font-size': 9.5, fill: '#6d28d9' }, svg).textContent = 'LiteNWM';

    el('text', { x: 1002, y: 386, 'text-anchor': 'middle', 'font-size': 9.5, fill: '#94a3b8' }, svg).textContent = 'Local SE(2) BEV \u00b7 Fwd (m) \u2191';

    // --- BOTTOM NARRATOR & PROGRESS BAR ---
    el('line', { x1: 18, y1: 428, x2: 1102, y2: 428, stroke: '#e5e7eb', 'stroke-width': 1 }, svg);
    var narratorText = el('text', { x: 24, y: 452, 'font-size': 14.5, 'font-weight': 600, fill: '#1e293b' }, svg);

    var segBars = [];
    var segW = 262;
    for (var s = 0; s < 4; s++) {
      var sx = 24 + s * (segW + 8);
      el('rect', { x: sx, y: 466, width: segW, height: 6, rx: 3, fill: '#e2e8f0' }, svg);
      var fillBar = el('rect', { x: sx, y: 466, width: 0, height: 6, rx: 3, fill: PHASE_META[s].color }, svg);
      var lbl = el('text', { x: sx, y: 487, 'font-size': 12, 'font-weight': 600, fill: '#64748b' }, svg);
      lbl.textContent = PHASE_META[s].short;
      segBars.push({ fill: fillBar, label: lbl, maxW: segW });
    }

    var bevRefs = {};
    var scoreBars = [];

    function loadScene(key) {
      activeKey = key;
      var demo = demos[key];
      imgH0.setAttribute('href', demo.images.h0);
      imgH1.setAttribute('href', demo.images.h1);
      imgCurr.setAttribute('href', demo.images.curr);
      imgGoal.setAttribute('href', demo.images.goal);
      setMathText(tauBadge, 'Pred. \u03c4\u0302 = ' + demo.tau_hat.toFixed(1) + ' steps');
      bevTitle.textContent = demo.name + ' \u00b7 ' + demo.subtitle;
      bevTitle.setAttribute('fill', SCENE_COLORS[key] || '#0f172a');
      bevLaroPillTxt.textContent = 'LARO ' + demo.ate_full.toFixed(2);
      bevBestPillTxt.textContent = 'Best WM ' + bestBaselineAte(demo).toFixed(2);
      raeLegendGrp.setAttribute('opacity', demo.raenwm ? '1' : '0.3');

      scoreBarsGroup.innerHTML = '';
      scoreBars = [];
      var scores = demo.cand_cos;
      var sorted = scores.slice().sort(function (a, b) { return b - a; });
      var minS = Math.min.apply(null, sorted);
      var maxS = Math.max.apply(null, sorted);
      var spanS = Math.max(maxS - minS, 1e-6);
      var nBars = sorted.length;

      for (var i = 0; i < nBars; i++) {
        var linNorm = (sorted[i] - minS) / spanS;
        var rankNorm = nBars > 1 ? (nBars - 1 - i) / (nBars - 1) : 1.0;
        var u = 0.5 * linNorm + 0.5 * rankNorm;
        var hFull = 24 + u * 122;
        var bx = 783 + i * 6.5;
        var bar = el('rect', {
          x: bx, y: 354, width: 4.7, height: 0, rx: 1.5,
          fill: lerpColor(u),
          stroke: i < 4 ? '#991b1b' : 'none',
          'stroke-width': i < 4 ? 0.65 : 0
        }, scoreBarsGroup);
        scoreBars.push({ el: bar, hFull: hFull, isTop: i < 4 });
      }

      bevPathsGroup.innerHTML = '';
      var toScreen = computeTransform(demo, { x: 920, y: 108, w: 154, h: 212 });
      var origin = toScreen([0, 0]);

      // True-to-scale scientific Cartesian metric grid aligned with Paper Fig. 3
      var latMin = toScreen.cx + (912 - toScreen.bx) / toScreen.scale;
      var latMax = toScreen.cx + (1092 - toScreen.bx) / toScreen.scale;
      var fwdMin = toScreen.cy - (332 - toScreen.by) / toScreen.scale;
      var fwdMax = toScreen.cy - (94 - toScreen.by) / toScreen.scale;
      var maxSpan = Math.max(latMax - latMin, fwdMax - fwdMin);
      var gridStep = maxSpan > 12 ? 5.0 : maxSpan > 5 ? 2.0 : maxSpan > 2.6 ? 1.0 : 0.5;

      var latStart = Math.ceil(latMin / gridStep) * gridStep;
      for (var gx = latStart; gx <= latMax + 1e-6; gx += gridStep) {
        var isZeroX = Math.abs(gx) < 1e-5;
        var sx = toScreen.bx + (gx - toScreen.cx) * toScreen.scale;
        el('line', {
          x1: sx.toFixed(1), y1: 94, x2: sx.toFixed(1), y2: 332,
          stroke: isZeroX ? '#cbd5e1' : '#e2e8f0',
          'stroke-width': isZeroX ? 0.95 : 0.8,
          'stroke-dasharray': isZeroX ? 'none' : '2.5 3'
        }, bevPathsGroup);
      }

      var fwdStart = Math.ceil(fwdMin / gridStep) * gridStep;
      for (var gy = fwdStart; gy <= fwdMax + 1e-6; gy += gridStep) {
        var isZeroY = Math.abs(gy) < 1e-5;
        var sy = toScreen.by - (gy - toScreen.cy) * toScreen.scale;
        el('line', {
          x1: 912, y1: sy.toFixed(1), x2: 1092, y2: sy.toFixed(1),
          stroke: isZeroY ? '#cbd5e1' : '#e2e8f0',
          'stroke-width': isZeroY ? 0.95 : 0.8,
          'stroke-dasharray': isZeroY ? 'none' : '2.5 3'
        }, bevPathsGroup);
        if (sy >= 108 && sy <= 326) {
          var mVal = Math.abs(gy) < 1e-5 ? 0 : gy;
          var mLbl = (Math.abs(mVal - Math.round(mVal)) < 1e-4 ? Math.round(mVal).toString() : mVal.toFixed(1)) + 'm';
          el('text', {
            x: 1088, y: (sy - 2).toFixed(1), 'text-anchor': 'end',
            'font-size': 9, 'font-weight': 600, fill: '#94a3b8'
          }, bevPathsGroup).textContent = mLbl;
        }
      }

      var topSet = {};
      demo.top4_idx.forEach(function (idx) { topSet[idx] = true; });

      var cw = computeCandidateWeights(scores);
      var candEls = [];
      for (var rIdx = 0; rIdx < cw.order.length; rIdx++) {
        var k = cw.order[rIdx];
        var u = cw.weights[k];
        var p = el('path', {
          d: pathD(demo.cand_xy[k], toScreen),
          fill: 'none',
          stroke: '#64748b',
          'stroke-width': (1.05 + 0.75 * u).toFixed(2),
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
          opacity: 0
        }, bevPathsGroup);
        candEls.push({ el: p, norm: u, isTop: !!topSet[k] });
      }

      var baselineEls = [];
      function addBaselinePath(bData, color, markerKind) {
        if (!bData || !bData.pred || !bData.pred.length) return;
        var grp = el('g', { opacity: 0 }, bevPathsGroup);
        el('path', {
          d: pathD(bData.pred, toScreen),
          fill: 'none',
          stroke: color,
          'stroke-width': 1.6,
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round'
        }, grp);
        var endPt = toScreen(bData.pred[bData.pred.length - 1]);
        if (markerKind === 'tri-up' || markerKind === 'tri-down') {
          el('polygon', {
            points: trianglePoints(endPt[0], endPt[1], 3.4, markerKind === 'tri-up'),
            fill: color, stroke: '#ffffff', 'stroke-width': 0.85
          }, grp);
        } else if (markerKind === 'diamond') {
          el('polygon', {
            points: diamondPoints(endPt[0], endPt[1], 3.4),
            fill: color, stroke: '#ffffff', 'stroke-width': 0.85
          }, grp);
        }
        baselineEls.push(grp);
      }

      addBaselinePath(demo.opennwm, '#d97706', 'tri-up');
      addBaselinePath(demo.raenwm, '#0d9488', 'diamond');
      addBaselinePath(demo.litenwm, '#7c3aed', 'tri-down');

      var fullRawD = pathD(demo.pred_full, toScreen);
      var fullGlow = el('path', {
        d: fullRawD,
        fill: 'none', stroke: '#dc2626', 'stroke-width': 5.4, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity: 0
      }, bevPathsGroup);
      var fullEl = el('path', {
        d: fullRawD,
        fill: 'none', stroke: '#dc2626', 'stroke-width': 2.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity: 0
      }, bevPathsGroup);
      var fullLen = Math.max(1, fullEl.getTotalLength());
      fullGlow.setAttribute('stroke-dasharray', fullLen.toFixed(1));
      fullGlow.setAttribute('stroke-dashoffset', fullLen.toFixed(1));
      fullEl.setAttribute('stroke-dasharray', fullLen.toFixed(1));
      fullEl.setAttribute('stroke-dashoffset', fullLen.toFixed(1));

      var fullEnd = toScreen(demo.pred_full[demo.pred_full.length - 1]);
      var fullHalo = el('circle', {
        cx: fullEnd[0].toFixed(1), cy: fullEnd[1].toFixed(1), r: 8.2,
        fill: '#dc2626', 'fill-opacity': '0.14', opacity: 0
      }, bevPathsGroup);
      var fullStar = el('polygon', {
        points: starPoints(fullEnd[0], fullEnd[1], 5.6, 2.5),
        fill: '#dc2626', stroke: '#0f172a', 'stroke-width': 0.65, opacity: 0
      }, bevPathsGroup);

      var gtEl = el('path', {
        d: pathD(demo.gt, toScreen),
        fill: 'none', stroke: '#0f172a', 'stroke-width': 2.0, 'stroke-dasharray': '4 3',
        'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity: 0.90
      }, bevPathsGroup);
      var gtEnd = toScreen(demo.gt[demo.gt.length - 1]);
      el('rect', {
        x: (gtEnd[0] - 2.8).toFixed(1), y: (gtEnd[1] - 2.8).toFixed(1), width: 5.6, height: 5.6, rx: 0.8,
        fill: '#0f172a', stroke: '#ffffff', 'stroke-width': 0.85
      }, bevPathsGroup);
      el('circle', { cx: origin[0].toFixed(1), cy: origin[1].toFixed(1), r: 4.0, fill: '#0f172a', stroke: '#ffffff', 'stroke-width': 1.3 }, bevPathsGroup);

      bevRefs = {
        cands: candEls, baselines: baselineEls,
        fullGlow: fullGlow, full: fullEl, fullLen: fullLen,
        fullHalo: fullHalo, fullStar: fullStar, fullEnd: fullEnd,
        gt: gtEl
      };
    }

    function placeDotOnPath(dot, pathNode, u, visible) {
      if (!visible) {
        dot.setAttribute('opacity', '0');
        return;
      }
      var len = pathNode.getTotalLength();
      var pt = pathNode.getPointAtLength(clamp01(u) * len);
      dot.setAttribute('cx', pt.x.toFixed(1));
      dot.setAttribute('cy', pt.y.toFixed(1));
      dot.setAttribute('opacity', '0.90');
    }

    var ctrlBar = document.createElement('div');
    ctrlBar.className = 'laro-controls-bar';
    wrap.appendChild(ctrlBar);

    var phaseBtnsWrap = document.createElement('div');
    phaseBtnsWrap.className = 'laro-ctrl-group';
    ctrlBar.appendChild(phaseBtnsWrap);

    var phaseButtons = PHASE_META.map(function (pm, idx) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'laro-pill-btn';
      b.textContent = pm.short;
      b.style.setProperty('--laro-pill-color', pm.color);
      b.addEventListener('click', function () {
        simTime = PHASE_STARTS[idx] + 0.35;
        isPlaying = true;
        playBtn.textContent = 'Pause';
        updateVisuals(simTime);
      });
      phaseBtnsWrap.appendChild(b);
      return b;
    });

    var playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.className = 'laro-pill-btn';
    playBtn.textContent = 'Pause';
    playBtn.addEventListener('click', function () {
      isPlaying = !isPlaying;
      playBtn.textContent = isPlaying ? 'Pause' : 'Play';
    });
    phaseBtnsWrap.appendChild(playBtn);

    var sceneWrap = document.createElement('div');
    sceneWrap.className = 'laro-ctrl-group';
    ctrlBar.appendChild(sceneWrap);

    var sceneButtons = {};
    sceneKeys.forEach(function (k) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'laro-pill-btn' + (k === activeKey ? ' is-active' : '');
      b.textContent = demos[k].name;
      b.style.setProperty('--laro-pill-color', SCENE_COLORS[k] || '#0f172a');
      b.addEventListener('click', function () {
        Object.keys(sceneButtons).forEach(function (sk) {
          sceneButtons[sk].classList.toggle('is-active', sk === k);
        });
        loadScene(k);
        updateVisuals(simTime);
      });
      sceneWrap.appendChild(b);
      sceneButtons[k] = b;
    });

    function stylePill(rectEl, txtEl, active, bg, stroke, txtColor) {
      rectEl.setAttribute('fill', bg);
      rectEl.setAttribute('stroke', stroke);
      txtEl.setAttribute('fill', txtColor);
      rectEl.setAttribute('opacity', active ? '1' : '0.92');
    }

    function updateVisuals(t) {
      var phase = 0;
      if (t >= PHASE_STARTS[3]) phase = 3;
      else if (t >= PHASE_STARTS[2]) phase = 2;
      else if (t >= PHASE_STARTS[1]) phase = 1;

      phaseButtons.forEach(function (b, idx) {
        b.classList.toggle('is-active', idx === phase);
      });
      setMathText(narratorText, PHASE_META[phase].caption);

      for (var s = 0; s < 4; s++) {
        var s0 = PHASE_STARTS[s];
        var s1 = s < 3 ? PHASE_STARTS[s + 1] : TOTAL_DURATION;
        var frac = t <= s0 ? 0 : t >= s1 ? 1 : (t - s0) / (s1 - s0);
        segBars[s].fill.setAttribute('width', (frac * segBars[s].maxW).toFixed(1));
        segBars[s].label.setAttribute('fill', s === phase ? PHASE_META[s].color : '#64748b');
      }

      var isEncode = phase === 0;
      var isMode1 = phase === 1;
      var isMode2 = phase === 2;
      var isFinal = phase === 3;

      // Zone 1 Spatiotemporal Context ripple during Encode
      vggtGroup.setAttribute('opacity', isEncode ? '0.95' : '0.45');
      for (var hi = 0; hi < histBars.length; hi++) {
        var hWave = 0.5 + 0.5 * Math.sin(t * 6.0 - hi * 0.65);
        histBars[hi].setAttribute('opacity', isEncode ? (0.58 + 0.42 * hWave).toFixed(2) : '0.88');
      }
      for (var gi = 0; gi < goalGridCells.length; gi++) {
        var gWave = 0.5 + 0.5 * Math.sin(t * 5.8 - gi * 0.35);
        goalGridCells[gi].setAttribute('opacity', isEncode ? (0.52 + 0.48 * gWave).toFixed(2) : '0.88');
      }

      // Animated Mechanical Goal-Mask Shutter (slides closed smoothly at RO start)
      var shutterMix = isMode2 ? smoothstep(PHASE_STARTS[2], PHASE_STARTS[2] + 0.45, t) : isFinal ? 1 : 0;
      maskShutter.setAttribute('height', (26 * shutterMix).toFixed(1));
      maskSlash.setAttribute('opacity', shutterMix.toFixed(2));
      if (isMode2 || isFinal) {
        maskRect.setAttribute('fill', '#fee2e2');
        maskRect.setAttribute('stroke', '#dc2626');
        maskTxt.setAttribute('fill', '#dc2626');
        setMathText(maskTxt, 'G_t = \u2205');
        pipeEncToMask.setAttribute('stroke', '#dc2626');
        pipeMaskToWm.setAttribute('stroke', '#dc2626');
        pipeMaskToWm.setAttribute('stroke-dasharray', '4 3');
        pipeEncToWmLa.setAttribute('opacity', '0.24');
      } else {
        maskRect.setAttribute('fill', '#eef2ff');
        maskRect.setAttribute('stroke', '#818cf8');
        maskTxt.setAttribute('fill', '#4338ca');
        setMathText(maskTxt, 'G_t Open');
        pipeEncToMask.setAttribute('stroke', '#cbd5e1');
        pipeMaskToWm.setAttribute('stroke', '#cbd5e1');
        pipeMaskToWm.setAttribute('stroke-dasharray', 'none');
        pipeEncToWmLa.setAttribute('opacity', isMode1 ? '1' : '0.62');
      }

      // World Model cohesive LA-purple / RO-red theme
      if (isMode2) {
        wmBox.setAttribute('stroke', '#dc2626');
        wmHalo.setAttribute('stroke', '#dc2626');
        wmHalo.setAttribute('opacity', (0.24 + 0.16 * Math.sin(t * 6.0)).toFixed(2));
        wmHeader.setAttribute('fill', '#fef2f2');
        wmHeaderLine.setAttribute('stroke', '#fecaca');
        wmTitle.setAttribute('fill', '#991b1b');
        wmStack0.setAttribute('fill', '#fff1f2'); wmStack0.setAttribute('stroke', '#fecdd3');
        wmStack1.setAttribute('fill', '#fef2f2'); wmStack1.setAttribute('stroke', '#fecaca');
        wmStack2.setAttribute('fill', '#ffffff'); wmStack2.setAttribute('stroke', '#f87171');
        wmGridLbl.setAttribute('fill', '#b91c1c');
        stylePill(roPillRect, roPillTxt, true, '#dc2626', '#b91c1c', '#ffffff');
        stylePill(laPillRect, laPillTxt, false, '#f1f5f9', '#cbd5e1', '#94a3b8');
        wmStatusTxt.setAttribute('fill', '#b91c1c');
        setMathText(wmStatusTxt, 'K=16 {\u00e3} \u00b7 G_t = \u2205');
      } else if (isMode1) {
        wmBox.setAttribute('stroke', '#4f46e5');
        wmHalo.setAttribute('stroke', '#4f46e5');
        wmHalo.setAttribute('opacity', (0.24 + 0.16 * Math.sin(t * 6.0)).toFixed(2));
        wmHeader.setAttribute('fill', '#eef2ff');
        wmHeaderLine.setAttribute('stroke', '#c7d2fe');
        wmTitle.setAttribute('fill', '#312e81');
        wmStack0.setAttribute('fill', '#f5f3ff'); wmStack0.setAttribute('stroke', '#ddd6fe');
        wmStack1.setAttribute('fill', '#eef2ff'); wmStack1.setAttribute('stroke', '#c7d2fe');
        wmStack2.setAttribute('fill', '#ffffff'); wmStack2.setAttribute('stroke', '#818cf8');
        wmGridLbl.setAttribute('fill', '#4338ca');
        stylePill(laPillRect, laPillTxt, true, '#4f46e5', '#4338ca', '#ffffff');
        stylePill(roPillRect, roPillTxt, false, '#f1f5f9', '#cbd5e1', '#94a3b8');
        wmStatusTxt.setAttribute('fill', '#4338ca');
        setMathText(wmStatusTxt, '[MASK_a] \u00b7 G_t Open');
      } else if (isFinal) {
        wmBox.setAttribute('stroke', '#dc2626');
        wmHalo.setAttribute('stroke', '#dc2626');
        wmHalo.setAttribute('opacity', '0.12');
        wmHeader.setAttribute('fill', '#fef2f2');
        wmHeaderLine.setAttribute('stroke', '#fecaca');
        wmTitle.setAttribute('fill', '#991b1b');
        wmStack0.setAttribute('fill', '#fff1f2'); wmStack0.setAttribute('stroke', '#fecdd3');
        wmStack1.setAttribute('fill', '#fef2f2'); wmStack1.setAttribute('stroke', '#fecaca');
        wmStack2.setAttribute('fill', '#ffffff'); wmStack2.setAttribute('stroke', '#fca5a5');
        wmGridLbl.setAttribute('fill', '#b91c1c');
        stylePill(roPillRect, roPillTxt, true, '#dc2626', '#b91c1c', '#ffffff');
        stylePill(laPillRect, laPillTxt, false, '#f1f5f9', '#cbd5e1', '#94a3b8');
        wmStatusTxt.setAttribute('fill', '#991b1b');
        setMathText(wmStatusTxt, 'Ranked \u00b7 50.3 Hz');
      } else {
        wmBox.setAttribute('stroke', '#94a3b8');
        wmHalo.setAttribute('stroke', '#94a3b8');
        wmHalo.setAttribute('opacity', '0.06');
        wmHeader.setAttribute('fill', '#f1f5f9');
        wmHeaderLine.setAttribute('stroke', '#e2e8f0');
        wmTitle.setAttribute('fill', '#334155');
        wmStack0.setAttribute('fill', '#f8fafc'); wmStack0.setAttribute('stroke', '#e2e8f0');
        wmStack1.setAttribute('fill', '#f1f5f9'); wmStack1.setAttribute('stroke', '#cbd5e1');
        wmStack2.setAttribute('fill', '#ffffff'); wmStack2.setAttribute('stroke', '#94a3b8');
        wmGridLbl.setAttribute('fill', '#475569');
        stylePill(roPillRect, roPillTxt, false, '#f1f5f9', '#cbd5e1', '#64748b');
        stylePill(laPillRect, laPillTxt, false, '#f1f5f9', '#cbd5e1', '#64748b');
        wmStatusTxt.setAttribute('fill', '#475569');
        setMathText(wmStatusTxt, 'Cached h_t, g_t');
      }

      for (var i = 0; i < tokenCells.length; i++) {
        var cellWave = 0.5 + 0.5 * Math.sin(t * 5.2 - i * 0.35);
        if (isMode1) {
          tokenCells[i].setAttribute('fill', '#818cf8');
          tokenCells[i].setAttribute('stroke', '#4338ca');
          tokenCells[i].setAttribute('opacity', (0.45 + 0.55 * cellWave).toFixed(2));
        } else if (isMode2) {
          tokenCells[i].setAttribute('fill', '#f87171');
          tokenCells[i].setAttribute('stroke', '#b91c1c');
          tokenCells[i].setAttribute('opacity', (0.45 + 0.55 * cellWave).toFixed(2));
        } else if (isFinal) {
          tokenCells[i].setAttribute('fill', '#fca5a5');
          tokenCells[i].setAttribute('stroke', '#dc2626');
          tokenCells[i].setAttribute('opacity', '0.78');
        } else {
          tokenCells[i].setAttribute('fill', '#cbd5e1');
          tokenCells[i].setAttribute('stroke', '#64748b');
          tokenCells[i].setAttribute('opacity', '0.70');
        }
      }

      // Action Diffusion smooth 10x ring rotation & fan emphasis
      var spinDeg = isMode1 ? (t * 105) % 360 : (t * 20) % 360;
      ddpmRing.setAttribute('transform', 'rotate(' + spinDeg.toFixed(1) + ' 414 310)');
      diffHalo.setAttribute('opacity', isMode1 ? (0.18 + 0.14 * Math.sin(t * 6.0)).toFixed(2) : '0');
      for (var dIdx = 0; dIdx < diffFanPaths.length; dIdx++) {
        diffFanPaths[dIdx].setAttribute('opacity', isMode1 ? '0.92' : (dIdx === 2 ? '0.75' : '0.45'));
      }

      // Venn Fusion gentle breathing
      var fuseSpread = isMode1 ? 1.4 * Math.sin(t * 6.5) : 0;
      fuseC1.setAttribute('cx', (678 + fuseSpread).toFixed(2));
      fuseC2.setAttribute('cx', (690 - fuseSpread).toFixed(2));
      fuseHalo.setAttribute('opacity', isMode1 ? (0.20 + 0.16 * Math.sin(t * 6.5)).toFixed(2) : '0');

      // Latent Bridge & Matching shimmer
      for (var bi2 = 0; bi2 < bridgeRedCells.length; bi2++) {
        var bWave = 0.5 + 0.5 * Math.sin(t * 5.8 - bi2 * 0.35);
        bridgeRedCells[bi2].setAttribute('opacity', isMode2 ? (0.48 + 0.52 * bWave).toFixed(2) : isFinal ? '0.88' : '0.42');
        bridgeTealCells[bi2].setAttribute('opacity', isMode2 ? (0.48 + 0.52 * Math.sin(t * 5.8 - bi2 * 0.35 + 1.0)).toFixed(2) : isFinal ? '0.88' : '0.42');
      }
      for (var mi = 0; mi < matchCells.length; mi++) {
        var mWave = 0.5 + 0.5 * Math.sin(t * 5.8 - mi * 0.25);
        matchCells[mi].setAttribute('opacity', (isMode2 || isFinal) ? (0.48 + 0.52 * mWave).toFixed(2) : '0.42');
      }

      var uLa = ((t - PHASE_STARTS[1]) % 1.4) / 1.4;
      var uRo = ((t - PHASE_STARTS[2]) % 1.5) / 1.5;

      pipeWmToIdm.setAttribute('opacity', isMode1 ? '1' : '0.28');
      pipeIdmToFuse.setAttribute('opacity', isMode1 ? '1' : '0.28');
      pipeDiffToFuse.setAttribute('opacity', isMode1 ? '1' : '0.35');
      pipeWmToDiff.setAttribute('opacity', isMode1 || isMode2 ? '0.92' : '0.35');
      pipeEncToDiff.setAttribute('opacity', isEncode || isMode1 ? '1' : '0.4');
      pipeRolloutLoop.setAttribute('opacity', isMode2 ? '1' : '0.22');
      loopBadgeBg.setAttribute('opacity', isMode2 ? '1' : '0.3');
      loopBadgeTxt.setAttribute('opacity', isMode2 ? '1' : '0.3');
      pipeWmToBridge.setAttribute('opacity', isMode2 || isFinal ? '1' : '0.25');
      pipeBridgeToMatcher.setAttribute('opacity', isMode2 || isFinal ? '1' : '0.25');
      pipeZgBypass.setAttribute('opacity', isMode2 || isFinal || isEncode ? '1' : '0.45');
      pipeBypassToMatcher.setAttribute('opacity', isMode2 || isFinal || isEncode ? '1' : '0.45');

      // Calm 4-dot focus (0 in Encode, 2 in LA, 1 handoff in RO, 0 in Selected Plan)
      placeDotOnPath(dotLa, pipeIdmToFuse, uLa, isMode1);
      placeDotOnPath(dotDiff, pipeDiffToFuse, uLa, isMode1);
      placeDotOnPath(dotRoLoop, pipeRolloutLoop, uRo, isMode2 && uRo < 0.55);
      placeDotOnPath(dotRoOut, pipeBridgeToMatcher, (uRo - 0.45) / 0.55, isMode2 && uRo >= 0.45);

      var scoreGrow = isMode2 ? smoothstep(PHASE_STARTS[2] + 0.6, PHASE_STARTS[2] + 3.0, t) : isFinal ? 1 : 0;
      for (var b = 0; b < scoreBars.length; b++) {
        var sb = scoreBars[b];
        var hCur = sb.hFull * scoreGrow;
        sb.el.setAttribute('y', (354 - hCur).toFixed(1));
        sb.el.setAttribute('height', hCur.toFixed(1));
        sb.el.setAttribute('opacity', isFinal ? (sb.isTop ? '1' : '0.28') : '0.92');
      }

      var baseAlpha = smoothstep(0.4, 1.6, t) * (isFinal ? 0.62 : 0.80);
      var fanAlpha = smoothstep(PHASE_STARTS[1] + 0.8, PHASE_STARTS[1] + 2.6, t);
      var colorMix = isMode2 ? smoothstep(PHASE_STARTS[2] + 0.5, PHASE_STARTS[2] + 2.8, t) : isFinal ? 1 : 0;
      var pruneMix = isFinal ? smoothstep(PHASE_STARTS[3], PHASE_STARTS[3] + 1.0, t) : 0;

      for (var bi = 0; bi < bevRefs.baselines.length; bi++) {
        bevRefs.baselines[bi].setAttribute('opacity', baseAlpha.toFixed(2));
      }

      for (var k = 0; k < bevRefs.cands.length; k++) {
        var ce = bevRefs.cands[k];
        if (fanAlpha <= 0.01) {
          ce.el.setAttribute('opacity', '0');
          continue;
        }
        var col = colorMix > 0.05 ? lerpColor(ce.norm) : '#64748b';
        ce.el.setAttribute('stroke', col);
        var baseCandOp = colorMix > 0.05 ? (ce.isTop ? 0.82 : 0.45) : 0.36;
        var finalCandOp = ce.isTop ? 0.48 : 0.14;
        var op = fanAlpha * (baseCandOp + (finalCandOp - baseCandOp) * pruneMix);
        ce.el.setAttribute('opacity', op.toFixed(2));
      }

      var drawFrac = isFinal ? smoothstep(PHASE_STARTS[3] + 0.25, PHASE_STARTS[3] + 1.55, t) : 0;
      var fullDashOff = (bevRefs.fullLen * (1 - drawFrac)).toFixed(1);
      bevRefs.fullGlow.setAttribute('opacity', drawFrac > 0.02 ? '0.18' : '0');
      bevRefs.fullGlow.setAttribute('stroke-dashoffset', fullDashOff);
      bevRefs.full.setAttribute('opacity', drawFrac > 0.02 ? '1' : '0');
      bevRefs.full.setAttribute('stroke-dashoffset', fullDashOff);
      var starAlpha = isFinal ? smoothstep(PHASE_STARTS[3] + 1.1, PHASE_STARTS[3] + 1.7, t) : 0;
      var starPulse = isFinal ? 1 + 0.14 * Math.sin(t * 7) : 1;
      bevRefs.fullHalo.setAttribute('opacity', (starAlpha * 0.9).toFixed(2));
      bevRefs.fullHalo.setAttribute('r', (8.2 * starPulse).toFixed(1));
      bevRefs.fullStar.setAttribute('opacity', starAlpha.toFixed(2));
      bevRefs.fullStar.setAttribute('points', starPoints(bevRefs.fullEnd[0], bevRefs.fullEnd[1], 5.6 * starPulse, 2.5 * starPulse));
    }

    loadScene(activeKey);
    updateVisuals(simTime);

    var frameId;
    function tick(ts) {
      if (lastTs === null) lastTs = ts;
      var dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      if (isPlaying) {
        simTime += dt;
        if (simTime >= TOTAL_DURATION) {
          mountEl.dispatchEvent(new Event('inferencecycleend'));
          // The slideshow can hide this panel synchronously at the end of a pass.
          if (mountEl.inert) return;
          simTime %= TOTAL_DURATION;
        }
        updateVisuals(simTime);
      }
      frameId = global.requestAnimationFrame(tick);
    }

    function setVisible(visible) {
      global.cancelAnimationFrame(frameId);
      if (!visible) return;
      simTime = 0;
      lastTs = null;
      isPlaying = true;
      playBtn.textContent = 'Pause';
      updateVisuals(simTime);
      frameId = global.requestAnimationFrame(tick);
    }

    setVisible(!mountEl.inert);
    return setVisible;
  }

  function initCarouselAnimations(demos) {
    if (!demos) return;
    var cards = document.querySelectorAll('[data-demo-carousel-card]');
    if (!cards.length) return;

    var animStates = [];
    cards.forEach(function (card) {
      var key = card.getAttribute('data-demo-carousel-card');
      var demo = demos[key];
      if (!demo) return;

      card.innerHTML = '';
      var header = document.createElement('div');
      header.className = 'laro-card-head';
      header.innerHTML =
        '<div><strong>' + demo.name + '</strong> <span>&middot; ' + demo.subtitle + '</span></div>' +
        '<div class="laro-card-ate">LARO <b>' + demo.ate_full.toFixed(2) + '</b> &middot; Best WM ' + bestBaselineAte(demo).toFixed(2) + '</div>';
      card.appendChild(header);

      var thumbs = document.createElement('div');
      thumbs.className = 'laro-card-thumbs';
      thumbs.innerHTML =
        '<div class="laro-thumb"><img src="' + demo.images.curr + '" alt="Current view"><span>Current I<sub>t</sub></span></div>' +
        '<div class="laro-thumb"><img src="' + demo.images.goal + '" alt="Goal view"><span>Goal I<sub>g</sub> (&tau;&#770;=' + demo.tau_hat.toFixed(1) + ')</span></div>';
      card.appendChild(thumbs);

      var canvas = document.createElement('canvas');
      canvas.width = 430;
      canvas.height = 258;
      canvas.className = 'laro-card-canvas';
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', 'Animated trajectory comparison for ' + demo.name);
      card.appendChild(canvas);

      var toScreen = computeTransform(demo, { x: 16, y: 14, w: canvas.width - 32, h: canvas.height - 28 });
      var cw = computeCandidateWeights(demo.cand_cos);
      var topSet = {};
      demo.top4_idx.forEach(function (idx) { topSet[idx] = true; });

      animStates.push({
        ctx: canvas.getContext('2d'),
        w: canvas.width,
        h: canvas.height,
        demo: demo,
        toScreen: toScreen,
        candOrder: cw.order,
        candWeights: cw.weights,
        topSet: topSet
      });
    });

    function drawPath(ctx, pts, toScreen, color, width, dash, alpha) {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.setLineDash(dash || []);
      ctx.beginPath();
      var o = toScreen([0, 0]);
      ctx.moveTo(o[0], o[1]);
      for (var i = 0; i < pts.length; i++) {
        var p = toScreen(pts[i]);
        ctx.lineTo(p[0], p[1]);
      }
      ctx.stroke();
      ctx.restore();
    }

    function loop(ts) {
      var cycle = (ts / 1000) % 6.0;
      var baseAlpha = smoothstep(0.1, 0.8, cycle);
      var fanAlpha = smoothstep(0.9, 1.9, cycle);
      var scoreMix = smoothstep(2.0, 3.2, cycle);
      var pruneMix = smoothstep(3.3, 4.1, cycle);
      var fullAlpha = smoothstep(3.5, 4.3, cycle);

      animStates.forEach(function (st) {
        var ctx = st.ctx;
        ctx.clearRect(0, 0, st.w, st.h);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, st.w, st.h);

        var o = st.toScreen([0, 0]);
        ctx.strokeStyle = '#f1f5f9';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(o[0], 10);
        ctx.lineTo(o[0], st.h - 10);
        ctx.moveTo(16, o[1]);
        ctx.lineTo(st.w - 16, o[1]);
        ctx.stroke();

        if (fanAlpha > 0.02) {
          for (var r = 0; r < st.candOrder.length; r++) {
            var k = st.candOrder[r];
            var u = st.candWeights[k];
            var col = scoreMix > 0.05 ? lerpColor(u) : '#94a3b8';
            var isTop = !!st.topSet[k];
            var op = fanAlpha * (isTop ? 0.82 : (0.48 - 0.33 * pruneMix));
            drawPath(ctx, st.demo.cand_xy[k], st.toScreen, col, 1.0 + 0.9 * u, [], op);
          }
        }

        var bFade = baseAlpha * (1 - 0.14 * pruneMix);
        if (bFade > 0.02) {
          if (st.demo.opennwm) {
            drawPath(ctx, st.demo.opennwm.pred, st.toScreen, '#d97706', 1.9, [], bFade);
            var endOn = st.toScreen(st.demo.opennwm.pred[st.demo.opennwm.pred.length - 1]);
            drawCanvasMarker(ctx, endOn[0], endOn[1], 'tri-up', '#d97706', 4.2);
          }
          if (st.demo.raenwm) {
            drawPath(ctx, st.demo.raenwm.pred, st.toScreen, '#0d9488', 1.9, [], bFade);
            var endRn = st.toScreen(st.demo.raenwm.pred[st.demo.raenwm.pred.length - 1]);
            drawCanvasMarker(ctx, endRn[0], endRn[1], 'diamond', '#0d9488', 4.0);
          }
          if (st.demo.litenwm) {
            drawPath(ctx, st.demo.litenwm.pred, st.toScreen, '#7c3aed', 1.9, [], bFade);
            var endLw = st.toScreen(st.demo.litenwm.pred[st.demo.litenwm.pred.length - 1]);
            drawCanvasMarker(ctx, endLw[0], endLw[1], 'tri-down', '#7c3aed', 4.2);
          }
        }

        if (fullAlpha > 0.02) {
          drawPath(ctx, st.demo.pred_full, st.toScreen, '#c0392b', 3.2, [], fullAlpha);
          var endL = st.toScreen(st.demo.pred_full[st.demo.pred_full.length - 1]);
          ctx.save();
          ctx.globalAlpha = fullAlpha;
          ctx.fillStyle = '#c0392b';
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(endL[0], endL[1], 4.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }

        drawPath(ctx, st.demo.gt, st.toScreen, '#111827', 2.2, [5, 4], 0.9);
        var gtEnd = st.toScreen(st.demo.gt[st.demo.gt.length - 1]);
        drawCanvasMarker(ctx, gtEnd[0], gtEnd[1], 'square', '#111827', 4.2);

        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(o[0], o[1], 3.8, 0, Math.PI * 2);
        ctx.fill();
      });

      global.requestAnimationFrame(loop);
    }

    global.requestAnimationFrame(loop);
  }

  global.initDualModeExplainer = initDualModeExplainer;
  global.initCarouselAnimations = initCarouselAnimations;
})(window);
