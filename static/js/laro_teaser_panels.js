(function (global) {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';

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

  function starPoints(cx, cy, outerR, innerR) {
    var pts = [];
    for (var i = 0; i < 10; i++) {
      var ang = -Math.PI * 0.5 + (i * Math.PI) / 5;
      var r = i % 2 === 0 ? outerR : innerR;
      pts.push((cx + Math.cos(ang) * r).toFixed(1) + ',' + (cy + Math.sin(ang) * r).toFixed(1));
    }
    return pts.join(' ');
  }

  function roundedTopBarPath(x0, x1, yBottom, yTop) {
    var h = Math.max(0, yBottom - yTop);
    if (h <= 0.5) {
      return 'M ' + x0.toFixed(1) + ' ' + yBottom.toFixed(1) +
        ' L ' + x1.toFixed(1) + ' ' + yBottom.toFixed(1) + ' Z';
    }
    var r = Math.min(4.2, (x1 - x0) * 0.28, h * 0.45);
    return (
      'M ' + x0.toFixed(1) + ' ' + yBottom.toFixed(1) +
      ' L ' + x0.toFixed(1) + ' ' + (yTop + r).toFixed(1) +
      ' Q ' + x0.toFixed(1) + ' ' + yTop.toFixed(1) + ', ' + (x0 + r).toFixed(1) + ' ' + yTop.toFixed(1) +
      ' L ' + (x1 - r).toFixed(1) + ' ' + yTop.toFixed(1) +
      ' Q ' + x1.toFixed(1) + ' ' + yTop.toFixed(1) + ', ' + x1.toFixed(1) + ' ' + (yTop + r).toFixed(1) +
      ' L ' + x1.toFixed(1) + ' ' + yBottom.toFixed(1) + ' Z'
    );
  }

  function easeOutCubic(u) {
    var c = u < 0 ? 0 : u > 1 ? 1 : u;
    return 1 - Math.pow(1 - c, 3);
  }

  function observeOnce(target, cb) {
    if (typeof global.IntersectionObserver === 'function') {
      var fired = false;
      var obs = new global.IntersectionObserver(function (entries) {
        for (var i = 0; i < entries.length; i++) {
          if (entries[i].isIntersecting && !fired) {
            fired = true;
            obs.disconnect();
            cb();
            break;
          }
        }
      }, { threshold: 0.15 });
      obs.observe(target);
    } else {
      cb();
    }
  }

  function initTeaserPanels(mountEl, opts) {
    if (!mountEl) return;
    var imgs = (opts && opts.images) || {
      base: './static/images/teaser/fig1d_real_robot_base.jpg',
      start: './static/images/teaser/fig1d_start_fpv.jpg',
      goal: './static/images/teaser/fig1d_goal_fpv.jpg'
    };

    mountEl.innerHTML = '';
    var grid = document.createElement('div');
    grid.className = 'laro-teaser-strip';
    mountEl.appendChild(grid);

    // =========================================================================
    // CARD 1: Efficiency-Accuracy Pareto (ATE vs Latency, log scale)
    // =========================================================================
    var card1 = document.createElement('div');
    card1.className = 'laro-teaser-card';
    grid.appendChild(card1);

    var svg1 = el('svg', {
      viewBox: '0 0 360 226',
      role: 'img',
      'aria-label': 'Pareto comparison of navigation latency vs macro ATE across policies and world models'
    }, card1);

    var pX0 = 36, pY0 = 26, pX1 = 346, pY1 = 196;
    var pW = pX1 - pX0, pH = pY1 - pY0;
    var logMin = Math.log10(0.0022), logMax = Math.log10(2800.0);
    function toPX(sec) {
      return pX0 + ((Math.log10(sec) - logMin) / (logMax - logMin)) * pW;
    }
    function toPY(ate) {
      return pY1 - ((ate - 0.55) / (4.15 - 0.55)) * pH;
    }

    el('rect', { x: pX0, y: pY0, width: pW, height: pH, fill: '#ffffff' }, svg1);
    var rtX = toPX(0.1);
    el('rect', { x: pX0, y: pY0, width: (rtX - pX0).toFixed(1), height: pH, fill: '#ecfdf5', opacity: 0.85 }, svg1);

    // Major gridlines
    var xTicks = [
      [0.005, '5ms'],
      [0.1, '0.1s'],
      [1.0, '1s'],
      [10.0, '10s'],
      [100.0, '100s'],
      [1000.0, '10\u00b3s']
    ];
    xTicks.forEach(function (tk) {
      var tx = toPX(tk[0]);
      el('line', { x1: tx.toFixed(1), y1: pY0, x2: tx.toFixed(1), y2: pY1, stroke: '#e2e8f0', 'stroke-width': 0.85, 'stroke-dasharray': '3 3' }, svg1);
      el('line', { x1: tx.toFixed(1), y1: pY1, x2: tx.toFixed(1), y2: pY1 + 3.5, stroke: '#64748b', 'stroke-width': 0.9 }, svg1);
      el('text', { x: tx.toFixed(1), y: pY1 + 13.5, 'text-anchor': 'middle', 'font-size': 8.6, fill: '#475569' }, svg1).textContent = tk[1];
    });
    [1, 2, 3, 4].forEach(function (yv) {
      var ty = toPY(yv);
      el('line', { x1: pX0, y1: ty.toFixed(1), x2: pX1, y2: ty.toFixed(1), stroke: '#e2e8f0', 'stroke-width': 0.85, 'stroke-dasharray': '3 3' }, svg1);
      el('line', { x1: pX0 - 3.5, y1: ty.toFixed(1), x2: pX0, y2: ty.toFixed(1), stroke: '#64748b', 'stroke-width': 0.9 }, svg1);
      el('text', { x: pX0 - 6.5, y: (ty + 3.0).toFixed(1), 'text-anchor': 'end', 'font-size': 8.8, fill: '#475569' }, svg1).textContent = String(yv);
    });

    el('line', { x1: rtX.toFixed(1), y1: pY0, x2: rtX.toFixed(1), y2: pY1, stroke: '#10b981', 'stroke-width': 1.25, 'stroke-dasharray': '4 3', opacity: 0.85 }, svg1);
    var realtimeBadgeY = toPY(2.18);
    el('rect', { x: 42, y: realtimeBadgeY - 8, width: 42, height: 16, rx: 4, fill: '#ffffff', stroke: '#a7f3d0', 'stroke-width': 0.9 }, svg1);
    el('text', { x: 63, y: realtimeBadgeY + 3.5, 'text-anchor': 'middle', 'font-size': 8.4, 'font-weight': 700, fill: '#065f46' }, svg1).textContent = '\u2265 10 Hz';

    el('rect', { x: pX0, y: pY0, width: pW, height: pH, fill: 'none', stroke: '#cbd5e1', 'stroke-width': 1.0 }, svg1);
    el('line', { x1: pX0, y1: pY0, x2: pX0, y2: pY1, stroke: '#64748b', 'stroke-width': 1.2 }, svg1);
    el('line', { x1: pX0, y1: pY1, x2: pX1, y2: pY1, stroke: '#64748b', 'stroke-width': 1.2 }, svg1);

    el('text', { x: pX0, y: 17, 'font-size': 9.8, 'font-weight': 700, fill: '#334155' }, svg1).textContent = 'ATE \u2193';
    el('text', { x: pX1, y: 17, 'text-anchor': 'end', 'font-size': 8.4, fill: '#64748b' }, svg1).textContent = '\u25cb Size \u221d Params';
    el('text', { x: pX1 - 4, y: pY1 - 6, 'text-anchor': 'end', 'font-size': 8.8, 'font-weight': 700, fill: '#334155' }, svg1).textContent = 'Latency (s, log) \u2193';

    // Panel (b) in the paper teaser, using the four-dataset macro ATE.
    var paretoData = [
      { name: 'GNM', s: 0.0043705, ate: 3.5875, p: 8.7, latStr: '4.4 ms', fc: '#e2e8f0', ec: '#64748b', lx: 0.0088, ly: 3.78, anchor: 'start' },
      { name: 'NoMaD', s: 0.0462497, ate: 3.56, p: 16.5, latStr: '46.2 ms', fc: '#cbd5e1', ec: '#475569', lx: 0.044, ly: 2.98, anchor: 'middle' },
      { name: 'LiteNWM', s: 0.2194664, ate: 2.1465, p: 349.04, latStr: '219 ms', fc: '#bfdbfe', ec: '#3b5bdb', lx: 0.50, ly: 2.22, anchor: 'start' },
      { name: 'RAE-NWM', s: 257.12, ate: 2.85, p: 451.9, latStr: '257 s', fc: '#ddd6fe', ec: '#7c3aed', lx: 52, ly: 2.86, anchor: 'end', arrow: true },
      { name: 'OpenNWM', s: 1198.45, ate: 3.33225, p: 280.3, latStr: '1198 s', fc: '#ccfbf1', ec: '#0f766e', lx: 260, ly: 3.74, anchor: 'end', arrow: true },
      { name: 'LARO (TRT FP16)', s: 0.0198675, ate: 1.125, p: 104.1, latStr: '19.9 ms (50.3 Hz)', fc: '#dc2626', ec: '#991b1b', lx: 0.13, ly: 1.50, anchor: 'start', arrow: true, hero: true }
    ];

    var tipGrp = el('g', { opacity: 0, 'pointer-events': 'none' }, svg1);
    var tipBg = el('rect', { x: 0, y: 0, width: 122, height: 34, rx: 5, fill: '#0f172a', 'fill-opacity': '0.92' }, tipGrp);
    var tipTxt1 = el('text', { x: 0, y: 0, 'font-size': 8.2, 'font-weight': 700, fill: '#ffffff' }, tipGrp);
    var tipTxt2 = el('text', { x: 0, y: 0, 'font-size': 7.5, fill: '#cbd5e1' }, tipGrp);

    var heroHaloCircle = null;
    var bubbleGroups = [];

    paretoData.forEach(function (pt) {
      var px = toPX(pt.s), py = toPY(pt.ate);
      var r = Math.max(3.6, Math.min(13.5, Math.sqrt(pt.p) * 0.40));
      var g = el('g', { opacity: 0, style: 'cursor:pointer' }, svg1);

      if (pt.arrow) {
        var ax1 = toPX(pt.lx), ay1 = toPY(pt.ly);
        el('line', {
          x1: (pt.hero ? ax1 : ax1 + 4).toFixed(1), y1: (pt.hero ? ay1 + 4 : ay1 + 2).toFixed(1),
          x2: (px + (pt.hero ? r + 2 : -r - 2)).toFixed(1), y2: py.toFixed(1),
          stroke: pt.hero ? '#dc2626' : pt.ec, 'stroke-width': pt.hero ? 1.3 : 0.9, opacity: 0.85
        }, g);
      }

      if (pt.hero) {
        heroHaloCircle = el('circle', {
          cx: px.toFixed(1), cy: py.toFixed(1), r: (r * 1.9).toFixed(1),
          fill: '#fee2e2', stroke: '#fca5a5', 'stroke-width': 1.1, opacity: 0.85
        }, g);
      }

      var cAttrs = {
        cx: px.toFixed(1), cy: py.toFixed(1), r: r.toFixed(1),
        fill: pt.fc, stroke: pt.ec, 'stroke-width': pt.hero ? 1.5 : 1.1,
        opacity: pt.hero ? 0.98 : 0.92
      };
      el('circle', cAttrs, g);

      var lxPos = toPX(pt.lx), lyPos = toPY(pt.ly);
      if (pt.hero) {
        el('rect', {
          x: lxPos.toFixed(1), y: (lyPos - 13).toFixed(1), width: 102, height: 26, rx: 5,
          fill: '#fef2f2', stroke: '#fecaca', 'stroke-width': 1.0
        }, g);
        el('text', { x: (lxPos + 6).toFixed(1), y: (lyPos - 2).toFixed(1), 'font-size': 8.3, 'font-weight': 700, fill: '#991b1b' }, g).textContent = pt.name;
        el('text', { x: (lxPos + 6).toFixed(1), y: (lyPos + 8.5).toFixed(1), 'font-size': 7.8, 'font-weight': 700, fill: '#dc2626' }, g).textContent = '50.3 Hz \u00b7 104M';
      } else {
        el('text', {
          x: lxPos.toFixed(1), y: (lyPos + 3).toFixed(1), 'text-anchor': pt.anchor,
          'font-size': 8.1, 'font-weight': 600, fill: '#334155'
        }, g).textContent = pt.name;
      }

      g.addEventListener('mouseenter', function () {
        var tx = Math.min(228, Math.max(40, px - 60));
        var ty = py > 84 ? py - 44 : py + 16;
        tipBg.setAttribute('x', tx.toFixed(1));
        tipBg.setAttribute('y', ty.toFixed(1));
        tipTxt1.setAttribute('x', (tx + 7).toFixed(1));
        tipTxt1.setAttribute('y', (ty + 13).toFixed(1));
        tipTxt2.setAttribute('x', (tx + 7).toFixed(1));
        tipTxt2.setAttribute('y', (ty + 25.5).toFixed(1));
        tipTxt1.textContent = pt.name + ' \u00b7 ATE ' + pt.ate.toFixed(2);
        tipTxt2.textContent = pt.latStr + ' \u00b7 ' + pt.p.toFixed(0) + 'M params';
        tipGrp.setAttribute('opacity', '1');
      });
      g.addEventListener('mouseleave', function () {
        tipGrp.setAttribute('opacity', '0');
      });

      bubbleGroups.push(g);
    });
    svg1.appendChild(tipGrp);

    // =========================================================================
    // CARD 2: Four-Dataset Macro ATE & RPE Bar Summary
    // =========================================================================
    var card2 = document.createElement('div');
    card2.className = 'laro-teaser-card';
    grid.appendChild(card2);

    var svg2 = el('svg', {
      viewBox: '0 0 430 226',
      role: 'img',
      'aria-label': 'Four-dataset macro ATE and RPE bar comparison showing LARO reductions over baselines'
    }, card2);

    var barBadge = el('text', { x: 215, y: 14, 'text-anchor': 'middle', 'font-size': 8.3, 'font-weight': 600, fill: '#64748b' }, svg2);
    barBadge.textContent = 'Four-dataset averages (NWM \u2192 SkipWorld \u2192 LiteNWM \u2192 LARO)';

    var animatedBars = [];
    var animatedArrows = [];

    function buildBarPanel(optsPanel) {
      var xL = optsPanel.xL, xR = optsPanel.xR, yB = 192, yT = 40;
      var pHBar = yB - yT, pWBar = xR - xL;
      el('text', { x: (xL + xR) * 0.5, y: 29, 'text-anchor': 'middle', 'font-size': 10.2, 'font-weight': 700, fill: '#334155' }, svg2).textContent = optsPanel.title;

      optsPanel.ticks.forEach(function (tv) {
        var ty = yB - (tv / optsPanel.yMax) * pHBar;
        el('line', { x1: xL, y1: ty.toFixed(1), x2: xR, y2: ty.toFixed(1), stroke: '#e2e8f0', 'stroke-width': 0.85, 'stroke-dasharray': '3 3' }, svg2);
        el('line', { x1: xL - 3, y1: ty.toFixed(1), x2: xL, y2: ty.toFixed(1), stroke: '#64748b', 'stroke-width': 0.9 }, svg2);
        el('text', { x: xL - 5.5, y: (ty + 3).toFixed(1), 'text-anchor': 'end', 'font-size': 8.4, fill: '#475569' }, svg2).textContent = String(tv);
      });

      el('line', { x1: xL, y1: yT, x2: xL, y2: yB, stroke: '#64748b', 'stroke-width': 1.15 }, svg2);
      el('line', { x1: xL, y1: yB, x2: xR, y2: yB, stroke: '#64748b', 'stroke-width': 1.15 }, svg2);

      var slotW = pWBar / optsPanel.bars.length;
      var bw = slotW * 0.56;
      optsPanel.bars.forEach(function (b, idx) {
        var cx = xL + slotW * (idx + 0.5);
        var bx0 = cx - bw * 0.5, bx1 = cx + bw * 0.5;
        var fullH = (b.val / optsPanel.yMax) * pHBar;
        var yTopFull = yB - fullH;
        var isLaro = b.name === 'LARO';

        var pathEl = el('path', {
          d: roundedTopBarPath(bx0, bx1, yB, yTopFull),
          fill: b.fc, stroke: b.ec, 'stroke-width': isLaro ? 1.45 : 1.05,
          style: 'cursor:pointer'
        }, svg2);
        var valTxt = el('text', {
          x: cx.toFixed(1), y: (yTopFull - 4.5).toFixed(1), 'text-anchor': 'middle',
          'font-size': 8.8, 'font-weight': 700, fill: isLaro ? '#991b1b' : '#334155', opacity: 1
        }, svg2);
        valTxt.textContent = b.lbl;

        el('text', {
          x: cx.toFixed(1), y: yB + 13.5, 'text-anchor': 'middle',
          'font-size': 7.5, 'font-weight': 700, fill: isLaro ? '#991b1b' : '#0f172a'
        }, svg2).textContent = b.name;

        pathEl.addEventListener('mouseenter', function () {
          barBadge.setAttribute('fill', isLaro ? '#b91c1c' : '#334155');
          barBadge.textContent = b.tip;
        });
        pathEl.addEventListener('mouseleave', function () {
          barBadge.setAttribute('fill', '#64748b');
          barBadge.textContent = 'Four-dataset averages (NWM \u2192 SkipWorld \u2192 LiteNWM \u2192 LARO)';
        });

        animatedBars.push({
          el: pathEl, txt: valTxt, x0: bx0, x1: bx1, yB: yB, fullH: fullH, delay: idx * 0.08
        });
      });

      // Curved crimson reduction arrow from LiteNWM (idx 2) -> LARO (idx 3)
      var c2x = xL + slotW * 2.55;
      var c3x = xL + slotW * 3.45;
      var aY0 = yB - (optsPanel.arrowFrom / optsPanel.yMax) * pHBar;
      var aY1 = yB - (optsPanel.arrowTo / optsPanel.yMax) * pHBar;
      var qx = (c2x + c3x) * 0.5 + 14;
      var qy = Math.min(aY0, aY1) - 10;
      var arrowPath = el('path', {
        d: 'M ' + c2x.toFixed(1) + ' ' + aY0.toFixed(1) + ' Q ' + qx.toFixed(1) + ' ' + qy.toFixed(1) + ', ' + c3x.toFixed(1) + ' ' + aY1.toFixed(1),
        fill: 'none', stroke: '#dc2626', 'stroke-width': 1.75, 'stroke-linecap': 'round'
      }, svg2);
      var aLen = 60;
      try { aLen = Math.max(10, arrowPath.getTotalLength()); } catch (e) {}
      arrowPath.setAttribute('stroke-dasharray', aLen.toFixed(1));
      arrowPath.setAttribute('stroke-dashoffset', aLen.toFixed(1));
      var headPts = (c3x).toFixed(1) + ',' + (aY1 + 2).toFixed(1) + ' ' +
        (c3x - 5.2).toFixed(1) + ',' + (aY1 - 4.5).toFixed(1) + ' ' +
        (c3x + 2.2).toFixed(1) + ',' + (aY1 - 5.2).toFixed(1);
      var arrowHead = el('polygon', { points: headPts, fill: '#dc2626', opacity: 0 }, svg2);
      animatedArrows.push({ path: arrowPath, head: arrowHead, len: aLen });
    }

    buildBarPanel({
      title: 'ATE \u2193',
      xL: 34, xR: 204, yMax: 4.20, ticks: [0, 1, 2, 3, 4],
      arrowFrom: 2.36, arrowTo: 1.62,
      bars: [
        { name: 'NWM', val: 3.4775, lbl: '3.48', fc: '#e2e8f0', ec: '#94a3b8', tip: 'NWM ATE 3.48 (LARO cuts \u221267.5%)' },
        { name: 'SkipWorld', val: 3.1925, lbl: '3.19', fc: '#c7d5e8', ec: '#64748b', tip: 'SkipWorld ATE 3.19 (LARO cuts \u221264.6%)' },
        { name: 'LiteNWM', val: 2.14625, lbl: '2.15', fc: '#9eb8ee', ec: '#3b5bdb', tip: 'LiteNWM ATE 2.15 (LARO cuts \u221247.4%)' },
        { name: 'LARO', val: 1.125, lbl: '1.13', fc: '#dc2626', ec: '#991b1b', tip: 'LARO Macro ATE 1.13 (Best on all 4 datasets)' }
      ]
    });

    buildBarPanel({
      title: 'RPE \u2193',
      xL: 248, xR: 418, yMax: 0.96, ticks: [0, 0.2, 0.4, 0.6, 0.8],
      arrowFrom: 0.58, arrowTo: 0.43,
      bars: [
        { name: 'NWM', val: 0.800, lbl: '0.80', fc: '#e2e8f0', ec: '#94a3b8', tip: 'NWM RPE 0.80 (LARO cuts \u221258.8%)' },
        { name: 'SkipWorld', val: 0.715, lbl: '0.72', fc: '#c7d5e8', ec: '#64748b', tip: 'SkipWorld RPE 0.72 (LARO cuts \u221254.2%)' },
        { name: 'LiteNWM', val: 0.52425, lbl: '0.52', fc: '#9eb8ee', ec: '#3b5bdb', tip: 'LiteNWM RPE 0.52 (LARO cuts \u221236.5%)' },
        { name: 'LARO', val: 0.3285, lbl: '0.33', fc: '#dc2626', ec: '#991b1b', tip: 'LARO Macro RPE 0.33 (Lowest across all baselines)' }
      ]
    });

    // =========================================================================
    // CARD 3: Zero-Shot Quadruped Deployment Overlay (static figure matching Fig. 1d)
    // =========================================================================
    var card3 = document.createElement('div');
    card3.className = 'laro-teaser-card is-photo';
    card3.addEventListener('click', function () {
      var target = document.getElementById('real-robot');
      if (target && typeof target.scrollIntoView === 'function') {
        target.scrollIntoView({ behavior: 'smooth' });
      }
    });
    grid.appendChild(card3);

    var svg3 = el('svg', {
      viewBox: '120 50 1105 587',
      preserveAspectRatio: 'xMidYMid slice',
      role: 'img',
      'aria-label': 'Zero-shot quadruped deployment at 10 Hz on Jetson Orin NX Super'
    }, card3);

    var defs3 = el('defs', {}, svg3);
    var glClip = el('clipPath', { id: 'tp-clip-goal' }, defs3);
    el('rect', { x: 588, y: 62, width: 302, height: 212, rx: 12 }, glClip);
    var stClip = el('clipPath', { id: 'tp-clip-start' }, defs3);
    el('rect', { x: 910, y: 62, width: 302, height: 212, rx: 12 }, stClip);

    function addArrowMarker(id, color) {
      var mk = el('marker', {
        id: id, markerUnits: 'userSpaceOnUse', viewBox: '0 0 24 22',
        markerWidth: 24, markerHeight: 22, refX: 17.5, refY: 11, orient: 'auto'
      }, defs3);
      el('path', { d: 'M 3 3.5 L 21 11 L 3 18.5 L 7.5 11 Z', fill: color, stroke: '#ffffff', 'stroke-width': 2.4, 'stroke-linejoin': 'round' }, mk);
    }
    addArrowMarker('tp-arrow-green', '#059669');
    addArrowMarker('tp-arrow-blue', '#2563eb');

    el('image', { href: imgs.base, x: 0, y: 0, width: 1480, height: 715, preserveAspectRatio: 'none' }, svg3);

    // Leader arrows from Start / Goal thumbnails to ground markers
    el('path', { d: 'M 1182 274 C 1212 502, 1186 626, 997 583.5', fill: 'none', stroke: '#ffffff', 'stroke-width': 7.0, 'stroke-linecap': 'round' }, svg3);
    el('path', { d: 'M 1182 274 C 1212 502, 1186 626, 997 583.5', fill: 'none', stroke: '#2563eb', 'stroke-width': 3.8, 'stroke-linecap': 'round', 'marker-end': 'url(#tp-arrow-blue)' }, svg3);

    el('path', { d: 'M 588 144 Q 405 92, 295 230', fill: 'none', stroke: '#ffffff', 'stroke-width': 7.0, 'stroke-linecap': 'round' }, svg3);
    el('path', { d: 'M 588 144 Q 405 92, 295 230', fill: 'none', stroke: '#059669', 'stroke-width': 3.8, 'stroke-linecap': 'round', 'marker-end': 'url(#tp-arrow-green)' }, svg3);

    // Start ground dot & static emerald Goal star (matching Fig. 1d)
    el('circle', { cx: 974.4, cy: 580.0, r: 14.5, fill: '#ffffff' }, svg3);
    el('circle', { cx: 974.4, cy: 580.0, r: 10.5, fill: '#2563eb', stroke: '#1e3a8a', 'stroke-width': 2.8 }, svg3);

    el('polygon', { points: starPoints(273.6, 253.6, 24.5, 11.0), fill: '#10b981', stroke: '#ffffff', 'stroke-width': 6.5, 'stroke-linejoin': 'round' }, svg3);
    el('polygon', { points: starPoints(273.6, 253.6, 24.5, 11.0), fill: '#10b981', stroke: '#065f46', 'stroke-width': 2.8, 'stroke-linejoin': 'round' }, svg3);

    // Goal Image inset card
    el('rect', { x: 588, y: 65, width: 302, height: 212, rx: 12, fill: '#0f172a', 'fill-opacity': '0.20' }, svg3);
    el('image', { href: imgs.goal, x: 588, y: 62, width: 302, height: 212, preserveAspectRatio: 'xMidYMid slice', 'clip-path': 'url(#tp-clip-goal)' }, svg3);
    el('rect', { x: 588, y: 62, width: 302, height: 212, rx: 12, fill: 'none', stroke: '#ffffff', 'stroke-width': 6.5 }, svg3);
    el('rect', { x: 588, y: 62, width: 302, height: 212, rx: 12, fill: 'none', stroke: '#059669', 'stroke-width': 4.2 }, svg3);
    el('rect', { x: 597, y: 74, width: 166, height: 36, rx: 9, fill: '#059669', 'fill-opacity': '0.92', stroke: '#ffffff', 'stroke-width': 2.4 }, svg3);
    el('text', { x: 680, y: 99.5, 'text-anchor': 'middle', 'font-size': 26, 'font-weight': 700, fill: '#ffffff' }, svg3).textContent = 'Goal Image';

    // Start Image inset card
    el('rect', { x: 910, y: 65, width: 302, height: 212, rx: 12, fill: '#0f172a', 'fill-opacity': '0.20' }, svg3);
    el('image', { href: imgs.start, x: 910, y: 62, width: 302, height: 212, preserveAspectRatio: 'xMidYMid slice', 'clip-path': 'url(#tp-clip-start)' }, svg3);
    el('rect', { x: 910, y: 62, width: 302, height: 212, rx: 12, fill: 'none', stroke: '#ffffff', 'stroke-width': 6.5 }, svg3);
    el('rect', { x: 910, y: 62, width: 302, height: 212, rx: 12, fill: 'none', stroke: '#2563eb', 'stroke-width': 4.2 }, svg3);
    el('rect', { x: 923, y: 74, width: 174, height: 36, rx: 9, fill: '#2563eb', 'fill-opacity': '0.92', stroke: '#ffffff', 'stroke-width': 2.4 }, svg3);
    el('text', { x: 1010, y: 99.5, 'text-anchor': 'middle', 'font-size': 26, 'font-weight': 700, fill: '#ffffff' }, svg3).textContent = 'Start Image';

    // Frosted caption pill
    el('rect', { x: 136, y: 580.5, width: 730, height: 48, rx: 12, fill: '#0f172a', 'fill-opacity': '0.16' }, svg3);
    el('rect', { x: 136, y: 578, width: 730, height: 48, rx: 12, fill: '#ffffff', 'fill-opacity': '0.93', stroke: '#cbd5e1', 'stroke-width': 2.2 }, svg3);
    var pillTxt = el('text', { x: 501, y: 612.5, 'text-anchor': 'middle', 'font-size': 29.5, 'font-weight': 700, fill: '#1e293b' }, svg3);
    el('tspan', {}, pillTxt).textContent = 'Zero-Shot Quadruped \u00b7 ';
    el('tspan', { fill: '#059669' }, pillTxt).textContent = '10 Hz';
    el('tspan', {}, pillTxt).textContent = ' on Orin NX Super';

    // =========================================================================
    // Coordinated Entrance & Calm Continuous Animation Loop
    // =========================================================================
    var animStart = null;
    var introDone = false;

    function applyIntro(elapsedSec) {
      bubbleGroups.forEach(function (bg, idx) {
        var frac = easeOutCubic((elapsedSec - idx * 0.05) / 0.35);
        bg.setAttribute('opacity', frac.toFixed(2));
      });
      animatedBars.forEach(function (b) {
        var frac = easeOutCubic((elapsedSec - b.delay) / 0.72);
        var curH = b.fullH * frac;
        var curY = b.yB - curH;
        b.el.setAttribute('d', roundedTopBarPath(b.x0, b.x1, b.yB, curY));
        b.txt.setAttribute('y', (curY - 4.5).toFixed(1));
        b.txt.setAttribute('opacity', Math.min(1, frac * 1.4).toFixed(2));
      });
      animatedArrows.forEach(function (ar) {
        var frac = easeOutCubic((elapsedSec - 0.55) / 0.45);
        ar.path.setAttribute('stroke-dashoffset', (ar.len * (1 - frac)).toFixed(1));
        ar.head.setAttribute('opacity', frac > 0.85 ? ((frac - 0.85) / 0.15).toFixed(2) : '0');
      });
      if (elapsedSec >= 1.2) introDone = true;
    }

    function tick(ts) {
      if (animStart === null) animStart = ts;
      var elapsed = (ts - animStart) / 1000;
      if (!introDone) applyIntro(elapsed);

      var t = ts / 1000;
      if (heroHaloCircle) {
        var hr = 11.2 + 2.4 * Math.sin(t * 2.8);
        heroHaloCircle.setAttribute('r', hr.toFixed(1));
        heroHaloCircle.setAttribute('opacity', (0.65 + 0.25 * Math.sin(t * 2.8)).toFixed(2));
      }

      global.requestAnimationFrame(tick);
    }

    observeOnce(grid, function () {
      animStart = null;
      global.requestAnimationFrame(tick);
    });
  }

  global.initTeaserPanels = initTeaserPanels;
})(window);
