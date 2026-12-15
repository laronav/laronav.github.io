(function (global) {
  'use strict';

  var SVG_NS = 'http://www.w3.org/2000/svg';
  var PHASE_STARTS = [0.0, 4.2, 8.4, 13.0];
  var TOTAL_DURATION = 17.8;

  var PHASE_META = [
    {
      id: 0,
      short: '1. Stage-I Pretrain',
      color: '#15803d',
      caption: 'Stage I trains the encoder and diffusion policy with temporal-distance regression and VGGT 3D distillation. The RGB backbone stays frozen.'
    },
    {
      id: 1,
      short: '2. Lock Space S',
      color: '#0f766e',
      caption: 'A frozen copy of the Stage I encoder processes sliding windows of eight frames to produce stable targets for Stage II.'
    },
    {
      id: 2,
      short: '3. Stage-II Co-Train',
      color: '#4f46e5',
      caption: 'Stage II trains the shared world model W, inverse dynamics I and projection P while fine-tuning Stage I modules at a lower learning rate.'
    },
    {
      id: 3,
      short: '4. Dual-Mode Inference',
      color: '#dc2626',
      caption: 'At inference, Look-Ahead guides diffusion proposals. Goal-masked Roll-Out ranks the fused trajectories by goal similarity.'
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

  function clamp01(x) {
    return x < 0 ? 0 : x > 1 ? 1 : x;
  }

  function smoothstep(edge0, edge1, x) {
    var t = clamp01((x - edge0) / (edge1 - edge0));
    return t * t * (3 - 2 * t);
  }

  function animateFlow(cue, u) {
    var visible = u > 0 && u < 1;
    cue.group.setAttribute('visibility', visible ? 'visible' : 'hidden');
    if (!visible) return;
    var offset = u * cue.length;
    var pt = cue.guide.getPointAtLength(offset);
    cue.guide.setAttribute('stroke-dashoffset', cue.trail - offset);
    cue.dot.setAttribute('cx', pt.x);
    cue.dot.setAttribute('cy', pt.y);
  }

  function initArchitectureExplainer(mountEl) {
    if (!mountEl) return;

    var isPlaying = true;
    var pinStage = false;
    var simTime = 0.2;
    var lastTs = null;

    mountEl.innerHTML = '';

    var wrap = document.createElement('div');
    wrap.className = 'laro-explainer-wrap';
    mountEl.appendChild(wrap);

    var svg = el('svg', {
      viewBox: '0 0 1500 620',
      class: 'laro-explainer-svg',
      role: 'img',
      'aria-label': 'Interactive LARO two-stage training and dual-mode inference architecture matching Paper Fig. 2'
    }, wrap);

    // Coordinates follow Figure 2 at 1500 units wide.
    el('image', {
      href: './static/images/fig2_architecture.png?v=fig2-2b1b9140', width: 1500, height: 501,
      preserveAspectRatio: 'none'
    }, svg);
    var green = '#00855f';
    var blue = '#225eff';
    var purple = '#5147db';
    var red = '#da2935';
    var amber = '#df7600';

    var defs = el('defs', {}, svg);
    // A black region in the mask reveals the original artwork through the white veil.
    var mask = el('mask', { id: 'laro-stage-focus', maskUnits: 'userSpaceOnUse',
      x: 0, y: 0, width: 1500, height: 501 }, defs);
    el('rect', { width: 1500, height: 501, fill: 'white' }, mask);
    el('rect', { x: 1280, y: 379, width: 182, height: 86, rx: 9 }, mask); // legend
    var stageLayers = PHASE_META.map(function () {
      return el('g', { class: 'arch-focus-layer', opacity: 0 }, mask);
    });
    el('rect', { width: 1500, height: 501, fill: 'white', opacity: .77,
      mask: 'url(#laro-stage-focus)' }, svg);

    // Keep the module cards, photos and legend clear of the stage background.
    var background = el('mask', { id: 'laro-stage-background', maskUnits: 'userSpaceOnUse',
      x: 0, y: 0, width: 1500, height: 501 }, defs);
    el('rect', { width: 1500, height: 501, fill: 'white' }, background);
    el('rect', { x: 57, y: 54, width: 91, height: 59, rx: 6 }, background);
    el('rect', { x: 193, y: 54, width: 92, height: 59, rx: 5 }, background);
    el('rect', { x: 330, y: 54, width: 92, height: 59, rx: 6 }, background);
    el('rect', { x: 482, y: 391, width: 72, height: 68, rx: 5 }, background);
    el('rect', { x: 1283, y: 381, width: 176, height: 81, rx: 9 }, background);

    // Figure 2's p3-stage-bg-svg uses a 1060 × 346 canvas, inset inside the exported PNG.
    var gradient = el('linearGradient', { id: 'laro-stage-two', gradientUnits: 'userSpaceOnUse',
      x1: 224.5, y1: 0, x2: 1058, y2: 0 }, defs);
    el('stop', { offset: '56%', 'stop-color': '#D4DEFA' }, gradient);
    el('stop', { offset: '72%', 'stop-color': '#F8CFD6' }, gradient);
    var tint = el('g', { mask: 'url(#laro-stage-background)', style: 'mix-blend-mode: multiply' }, svg);
    var regions = el('g', { transform: 'translate(8 8.4) scale(1.398)', opacity: .4 }, tint);
    var boundary = 'M224.5 0 V89 Q224.5 97 232.5 97 H312 Q320 97 320 105 V234 ' +
      'Q320 242 328 242 H652 Q660 242 660 250 V344';
    var shared = el('path', { class: 'arch-stage-region', fill: '#D2F2E3',
      d: boundary + ' H16 Q2 344 2 330 V14 Q2 0 16 0 Z' }, regions);
    var stageTwo = el('path', { class: 'arch-stage-region', fill: 'url(#laro-stage-two)',
      d: boundary + ' H1044 Q1058 344 1058 330 V14 Q1058 0 1044 0 Z' }, regions);
    el('path', { d: boundary, fill: 'none', stroke: '#7E93AB', 'stroke-width': 1, opacity: .65 }, regions);

    function highlight(x, y, width, height, color, radius) {
      el('rect', { x: x, y: y, width: width, height: height, rx: radius || 8 }, background);
      var frame = el('rect', {
        x: x, y: y, width: width, height: height, rx: radius || 8,
        fill: color, 'fill-opacity': 0.04, stroke: color, 'stroke-width': 5,
        'stroke-opacity': 0.44, opacity: 0
      }, svg);
      return { frame: frame, region: { x: x - 4, y: y - 4, width: width + 8,
        height: height + 8, rx: (radius || 8) + 4 } };
    }

    var backbone = highlight(55, 150, 367, 57, blue);
    var encoder = highlight(55, 237, 184, 96, blue);
    var context = highlight(260, 237, 159, 96, green);
    var teacher = highlight(58, 361, 180, 95, amber);
    var distance = highlight(260, 361, 159, 95, green);
    var frozen = highlight(495, 67, 197, 95, green);
    var frames = highlight(731, 67, 317, 95, green);
    var lookAhead = highlight(489, 196, 341, 137, purple, 12);
    var inverse = highlight(855, 205, 174, 118, purple);
    var diffusion = highlight(572, 361, 232, 103, blue);
    var proposals = highlight(819, 370, 101, 79, blue);
    var fusion = highlight(960, 383, 48, 48, purple, 24);
    var rollout = highlight(1115, 67, 342, 137, red, 12);
    var projection = highlight(1115, 226, 104, 118, red);
    var ranking = highlight(1239, 226, 218, 118, red);
    var plan = highlight(1115, 361, 160, 100, red);

    var windowFrame = el('rect', {
      x: 740, y: 100, width: 148, height: 19, rx: 4, fill: green,
      'fill-opacity': 0.1, stroke: green, 'stroke-width': 2.5
    }, svg);
    var denoising = el('circle', {
      cx: 688, cy: 443, r: 14, fill: 'none', stroke: blue,
      'stroke-width': 2.5, 'stroke-dasharray': '18 26', 'stroke-linecap': 'round'
    }, svg);
    var planTrace = el('path', {
      d: 'M1139 428 C1166 427 1202 410 1245 411', fill: 'none',
      stroke: red, 'stroke-width': 4, 'stroke-linecap': 'round',
      pathLength: 1, 'stroke-dasharray': '1 1'
    }, svg);
    var endpoint = el('circle', {
      cx: 1245, cy: 410, r: 11, fill: 'none', stroke: green, 'stroke-width': 3
    }, svg);

    // Keep the whole active path readable while the pulse advances between modules.
    function reveal(phase, boxes, opacity) {
      boxes.forEach(function (box) {
        el('rect', Object.assign({ opacity: opacity }, box.region), stageLayers[phase]);
      });
    }

    stageLayers.forEach(function (layer, phase) {
      var usesFutureWindows = phase === 1 || phase === 2;
      el('rect', { x: 50, y: 25, width: 290, height: 26 }, layer);
      el('rect', { x: 50, y: 51, width: 103, height: 100 }, layer); // history
      if (phase !== 1) el('rect', { x: 184, y: 51, width: 114, height: 100 }, layer); // goal
      if (usesFutureWindows) {
        el('rect', { x: 325, y: 51, width: 103, height: 100 }, layer); // future windows
        el('rect', { x: 250, y: 211, width: 166, height: 20 }, layer); // encoder copy
        el('rect', { x: 694, y: 89, width: 34, height: 24 }, layer);
      }
      el('rect', { x: 521, y: 25, width: 496, height: 26, opacity: phase === 0 ? .45 : 1 }, layer);
      if (phase !== 1) el('rect', { x: 479, y: 388, width: 94, height: 75 }, layer); // noise
      if (phase >= 2) {
        el('rect', { x: 1105, y: 25, width: 365, height: 26 }, layer);
        el('rect', { x: 867, y: 167, width: 132, height: 23 }, layer); // shared weights
      }
    });
    var links = {
      historyToTeacher: 'M58 84 H41 V408 H57',
      backboneToEncoder: 'M148 207 V237',
      teacherToEncoder: 'M148 361 V333',
      encoderToContext: 'M239 285 H260',
      contextToDistance: 'M375 333 V361',
      contextToPolicy: 'M420 271 H448 V362 Q448 372 458 372 H572',
      policyToProposals: 'M804 410 H819',
      backboneToFrames: 'M422 179 H449 V56 H887 V67',
      foresight: 'M683 333 V361',
      sharedWeights: 'M805 196 V179 H859 M1004 179 H1115'
    };

    function revealLinks(phase, paths, opacity) {
      el('path', { d: paths.join(' '), fill: 'none', stroke: 'black', 'stroke-width': 12,
        opacity: opacity }, stageLayers[phase]);
    }

    reveal(1, [backbone], .85);
    revealLinks(1, [links.backboneToEncoder], .85);
    // Stage II retains the Stage I losses and fine-tunes the visual frontend.
    reveal(2, [backbone, encoder, context, distance, teacher, proposals], .64);
    revealLinks(2, [links.historyToTeacher, links.backboneToEncoder, links.teacherToEncoder,
      links.encoderToContext, links.contextToDistance, links.contextToPolicy,
      links.policyToProposals, links.backboneToFrames], .64);
    reveal(3, [backbone, frozen], .9);
    revealLinks(3, [links.encoderToContext, links.foresight, links.sharedWeights], 1);
    el('rect', { x: 956, y: 434, width: 57, height: 30 }, stageLayers[3]);

    var cues = [[], [], [], []];
    function focus(phase, from, to, boxes) {
      reveal(phase, boxes, 1);
      cues[phase].push({ from: from, to: to, boxes: boxes });
    }
    function flow(phase, from, to, color, path) {
      revealLinks(phase, [path], 1);
      var group = el('g', { visibility: 'hidden' }, svg);
      var guide = el('path', { d: path, fill: 'none', stroke: color, 'stroke-width': 4,
        'stroke-linecap': 'round', opacity: .8 }, group);
      var length = guide.getTotalLength();
      var trail = Math.min(44, length * .55);
      guide.setAttribute('stroke-dasharray', trail + ' ' + length);
      var dot = el('circle', {
        r: 6, fill: color, stroke: 'white', 'stroke-width': 2
      }, group);
      cues[phase].push({ from: from, to: to, group: group, guide: guide, dot: dot, length: length, trail: trail });
    }

    focus(0, 0, .32, [backbone, teacher]);
    flow(0, .01, .13, blue, 'M102 134 V150');
    flow(0, .01, .13, green, 'M239 134 V150');
    flow(0, .04, .3, amber, links.historyToTeacher);
    flow(0, .15, .27, blue, links.backboneToEncoder);
    flow(0, .28, .4, amber, links.teacherToEncoder);
    focus(0, .21, .57, [encoder, context]);
    flow(0, .38, .5, green, links.encoderToContext);
    flow(0, .48, .61, green, links.contextToDistance);
    focus(0, .54, .82, [distance]);
    flow(0, .44, .7, blue, links.contextToPolicy);
    focus(0, .62, 1, [diffusion, proposals]);
    flow(0, .6, .72, blue, 'M554 425 H572');
    flow(0, .81, .95, blue, links.policyToProposals);

    focus(1, 0, .28, [encoder]);
    flow(1, .03, .33, green, 'M211 237 V221 H250 M416 221 H463 V115 H495');
    flow(1, .04, .4, amber, links.backboneToFrames);
    focus(1, .25, 1, [frozen, frames]);
    flow(1, .46, .62, purple, 'M731 115 H692');
    flow(1, .76, .91, purple, 'M731 115 H692');

    focus(2, 0, .39, [frozen, frames]);
    flow(2, .01, .14, purple, 'M731 115 H692');
    flow(2, .08, .25, green, 'M556 162 V196');
    flow(2, .09, .22, purple, 'M420 271 H489');
    focus(2, .15, .55, [lookAhead, inverse]);
    flow(2, .26, .42, purple, 'M830 264 H855');
    flow(2, .37, .51, purple, links.foresight);
    focus(2, .41, .82, [diffusion]);
    flow(2, .32, .63, purple, links.sharedWeights);
    focus(2, .53, .9, [rollout]);
    flow(2, .58, .83, purple, 'M1044 162 V274 Q1044 285 1056 285 H1115');
    flow(2, .72, .88, red, 'M1167 204 V226');
    focus(2, .74, 1, [projection]);

    focus(3, 0, .23, [encoder, context]);
    flow(3, .01, .1, blue, links.backboneToEncoder);
    flow(3, .04, .15, green, 'M556 162 V196');
    flow(3, .07, .2, purple, 'M420 271 H489');
    flow(3, .1, .26, blue, links.contextToPolicy);
    focus(3, .13, .36, [lookAhead, inverse]);
    flow(3, .16, .25, purple, 'M830 264 H855');
    focus(3, .19, .42, [diffusion, proposals]);
    flow(3, .24, .31, blue, links.policyToProposals);
    flow(3, .24, .43, purple, 'M942 323 V335 Q942 347 954 347 H971 Q984 347 984 360 V383');
    flow(3, .29, .43, blue, 'M920 410 H960');
    focus(3, .35, .55, [fusion]);
    flow(3, .43, .62, purple, 'M1008 410 H1070 Q1082 410 1082 398 V138 Q1082 126 1094 126 H1115');
    focus(3, .55, .77, [rollout]);
    flow(3, .63, .71, red, 'M1167 204 V226');
    focus(3, .66, .88, [projection, ranking]);
    flow(3, .71, .78, red, 'M1219 285 H1239');
    flow(3, .77, .86, red, 'M1348 344 V363 Q1348 375 1336 375 H1275');
    focus(3, .8, 1, [plan]);

    var previousPhase = -1;
    function animateFigure(phase, progress) {
      if (previousPhase !== phase) {
        stageLayers.forEach(function (layer, index) {
          layer.setAttribute('opacity', phase === index ? 1 : 0);
        });
        shared.setAttribute('opacity', [.85, .32, .62, .52][phase]);
        stageTwo.setAttribute('opacity', [.2, .68, .78, .58][phase]);
        if (previousPhase >= 0) {
          cues[previousPhase].forEach(function (cue) {
            if (cue.group) cue.group.setAttribute('visibility', 'hidden');
            if (cue.boxes) cue.boxes.forEach(function (box) { box.frame.setAttribute('opacity', 0); });
          });
        }
        previousPhase = phase;
      }
      cues[phase].forEach(function (cue) {
        var u = clamp01((progress - cue.from) / (cue.to - cue.from));
        if (cue.dot) {
          animateFlow(cue, u);
        } else {
          var opacity = Math.min(1, u * 5, (1 - u) * 5);
          cue.boxes.forEach(function (box) { box.frame.setAttribute('opacity', opacity); });
        }
      });
      var windowStep = 8 * smoothstep(.3, .9, progress);
      windowFrame.setAttribute('x', 740 + 18.6 * windowStep);
      windowFrame.setAttribute('opacity', phase === 1 && progress > .28 ? 1 : 0);
      denoising.setAttribute('opacity', diffusion.frame.getAttribute('opacity'));
      denoising.setAttribute('stroke-dashoffset', -progress * 352);
      var selected = phase === 3 ? smoothstep(.84, .96, progress) : 0;
      planTrace.setAttribute('stroke-dashoffset', 1 - selected);
      endpoint.setAttribute('opacity', selected * (1 - smoothstep(.96, 1, progress)));
      endpoint.setAttribute('r', 9 + 8 * smoothstep(.95, 1, progress));
    }

    var timeline = el('g', { transform: 'translate(0 505) scale(1.3392857)' }, svg);
    el('line', { x1: 18, y1: 10, x2: 1102, y2: 10, stroke: '#e5e7eb', 'stroke-width': 1 }, timeline);
    var narratorText = el('text', { x: 24, y: 35, 'font-size': 14.5, 'font-weight': 600, fill: '#1e293b' }, timeline);

    var segBars = [];
    var segW = 262;
    for (var s = 0; s < 4; s++) {
      var sx = 24 + s * (segW + 8);
      el('rect', { x: sx, y: 50, width: segW, height: 6, rx: 3, fill: '#e2e8f0' }, timeline);
      var fillBar = el('rect', { x: sx, y: 50, width: 0, height: 6, rx: 3, fill: PHASE_META[s].color }, timeline);
      var lbl = el('text', { x: sx, y: 74, 'font-size': 12, 'font-weight': 600, fill: '#64748b' }, timeline);
      lbl.textContent = PHASE_META[s].short;
      segBars.push({ fill: fillBar, label: lbl, maxW: segW });
    }

    // --- CONTROLS BAR ---
    var ctrlBar = document.createElement('div');
    ctrlBar.className = 'laro-controls-bar';
    wrap.appendChild(ctrlBar);

    var leftCtrl = document.createElement('div');
    leftCtrl.className = 'laro-ctrl-group';
    ctrlBar.appendChild(leftCtrl);

    var phaseButtons = PHASE_META.map(function (pm, idx) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'laro-pill-btn';
      b.textContent = pm.short;
      b.style.setProperty('--laro-pill-color', pm.color);
      b.addEventListener('click', function () {
        simTime = PHASE_STARTS[idx] + 0.02;
        isPlaying = true;
        playBtn.textContent = 'Pause';
        updateVisuals(simTime);
      });
      leftCtrl.appendChild(b);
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
    leftCtrl.appendChild(playBtn);

    var rightCtrl = document.createElement('div');
    rightCtrl.className = 'laro-ctrl-group';
    ctrlBar.appendChild(rightCtrl);

    var autoBtn = document.createElement('button');
    autoBtn.type = 'button';
    autoBtn.className = 'laro-pill-btn is-active';
    autoBtn.textContent = 'Auto Loop';
    autoBtn.addEventListener('click', function () {
      pinStage = false;
      autoBtn.classList.add('is-active');
      pinBtn.classList.remove('is-active');
    });

    var pinBtn = document.createElement('button');
    pinBtn.type = 'button';
    pinBtn.className = 'laro-pill-btn';
    pinBtn.textContent = 'Pin Stage';
    pinBtn.addEventListener('click', function () {
      pinStage = true;
      pinBtn.classList.add('is-active');
      autoBtn.classList.remove('is-active');
    });

    rightCtrl.appendChild(autoBtn);
    rightCtrl.appendChild(pinBtn);

    function currentPhase(t) {
      if (t >= PHASE_STARTS[3]) return 3;
      if (t >= PHASE_STARTS[2]) return 2;
      if (t >= PHASE_STARTS[1]) return 1;
      return 0;
    }

    function updateVisuals(t) {
      var phase = currentPhase(t);
      var pStart = PHASE_STARTS[phase];
      var pEnd = phase < 3 ? PHASE_STARTS[phase + 1] : TOTAL_DURATION;
      var localFrac = clamp01((t - pStart) / (pEnd - pStart));

      phaseButtons.forEach(function (b, idx) {
        b.classList.toggle('is-active', idx === phase);
      });
      if (phase !== previousPhase) narratorText.textContent = PHASE_META[phase].caption;

      for (var s = 0; s < 4; s++) {
        var s0 = PHASE_STARTS[s];
        var s1 = s < 3 ? PHASE_STARTS[s + 1] : TOTAL_DURATION;
        var frac = t <= s0 ? 0 : t >= s1 ? 1 : (t - s0) / (s1 - s0);
        segBars[s].fill.setAttribute('width', (frac * segBars[s].maxW).toFixed(1));
        segBars[s].label.setAttribute('fill', s === phase ? PHASE_META[s].color : '#64748b');
      }

      animateFigure(phase, localFrac);
    }

    updateVisuals(simTime);

    function tick(ts) {
      if (lastTs === null) lastTs = ts;
      var dt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;
      if (isPlaying) {
        var next = simTime + dt;
        if (pinStage) {
          var pIdx = currentPhase(simTime);
          var p0 = PHASE_STARTS[pIdx];
          var p1 = pIdx < 3 ? PHASE_STARTS[pIdx + 1] : TOTAL_DURATION;
          if (next >= p1 - 0.04) next = p0 + 0.05;
        }
        simTime = next % TOTAL_DURATION;
        updateVisuals(simTime);
      }
      global.requestAnimationFrame(tick);
    }
    global.requestAnimationFrame(tick);
  }

  global.initArchitectureExplainer = initArchitectureExplainer;
})(window);
