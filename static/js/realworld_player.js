(function (global) {
  'use strict';

  function outcomeBadgeClass(outcome) {
    if (outcome === 'Success') return 'is-success';
    if (outcome === 'Collision') return 'is-collision';
    return 'is-miss';
  }

  function initRealWorldShowcase(mountEl, scenes) {
    if (!mountEl || !Array.isArray(scenes) || !scenes.length) return;

    var activeScene = scenes.find(function (scene) { return scene.id === 'indoor_cluttered'; }) || scenes[0];
    var lastByEnvironment = new Map();
    scenes.forEach(function (scene) {
      // Prefer a cluttered route on first visit to either environment.
      if (!lastByEnvironment.has(scene.env) || scene.id.endsWith('_cluttered')) {
        lastByEnvironment.set(scene.env, scene);
      }
    });
    var playbackRate = 1.0;

    mountEl.innerHTML = '';

    var shell = document.createElement('div');
    shell.className = 'rw-showcase';
    mountEl.appendChild(shell);

    var selectors = document.createElement('div');
    selectors.className = 'rw-scene-tabs';
    shell.appendChild(selectors);

    var environmentRow = document.createElement('div');
    environmentRow.className = 'rw-selector-row rw-environment-row';
    environmentRow.setAttribute('role', 'group');
    environmentRow.setAttribute('aria-label', 'Environment');
    selectors.appendChild(environmentRow);

    var sceneRow = document.createElement('div');
    sceneRow.className = 'rw-selector-row rw-scene-row';
    sceneRow.setAttribute('role', 'group');
    selectors.appendChild(sceneRow);

    var environmentButtons = new Map();
    var sceneButtons = new Map();

    function selectScene(scene) {
      if (activeScene === scene) return;
      var newEnvironment = activeScene.env !== scene.env;
      activeScene = scene;
      lastByEnvironment.set(scene.env, scene);
      if (newEnvironment) renderSceneOptions();
      updateSelection();
      renderScene();
    }

    function updateSelection() {
      selectors.dataset.environment = activeScene.env;
      environmentButtons.forEach(function (button, environment) {
        button.setAttribute('aria-pressed', String(environment === activeScene.env));
      });
      sceneButtons.forEach(function (button, scene) {
        button.setAttribute('aria-pressed', String(scene === activeScene));
      });
    }

    lastByEnvironment.forEach(function (_, environment) {
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'rw-env-btn';
      button.dataset.environment = environment;
      button.textContent = environment;
      button.addEventListener('click', function () { selectScene(lastByEnvironment.get(environment)); });
      environmentRow.appendChild(button);
      environmentButtons.set(environment, button);
    });

    function renderSceneOptions() {
      sceneRow.setAttribute('aria-label', activeScene.env + ' scenarios');
      sceneRow.replaceChildren();
      sceneButtons.clear();
      scenes.filter(function (scene) { return scene.env === activeScene.env; }).forEach(function (scene) {
        var button = document.createElement('button');
        button.type = 'button';
        button.className = 'rw-scene-btn';
        var prefix = scene.env + ' ';
        button.textContent = scene.title.startsWith(prefix) ? scene.title.slice(prefix.length) : scene.title;
        button.addEventListener('click', function () { selectScene(scene); });
        sceneRow.appendChild(button);
        sceneButtons.set(scene, button);
      });
    }

    // 2. Dynamic Scene Container
    var body = document.createElement('div');
    body.className = 'rw-showcase-body';
    shell.appendChild(body);

    function applyPlaybackRate(videos) {
      videos.forEach(function (v) {
        try {
          v.playbackRate = playbackRate;
        } catch (e) {}
      });
    }

    function replayEgoVideos() {
      var vids = body.querySelectorAll('.rw-ego-grid video');
      vids.forEach(function (v) {
        try {
          v.currentTime = 0;
          v.playbackRate = playbackRate;
          var p = v.play();
          if (p && typeof p.catch === 'function') p.catch(function () {});
        } catch (e) {}
      });
    }

    function releaseExistingVideos() {
      var oldVids = body.querySelectorAll('video');
      oldVids.forEach(function (v) {
        try {
          v.pause();
          v.removeAttribute('src');
          v.load();
        } catch (e) {}
      });
    }

    function renderScene() {
      releaseExistingVideos();
      var sc = activeScene;
      body.innerHTML = '';

      // Scene title and metrics
      var header = document.createElement('div');
      header.className = 'rw-header-bar';

      var metaLeft = document.createElement('div');
      metaLeft.className = 'rw-header-meta';
      metaLeft.innerHTML =
        '<h3 class="rw-scene-title">' + sc.title + '</h3>' +
        '<div class="rw-metric-strip">' +
          '<span class="rw-metric-unit">Success / collisions</span>' +
          '<span class="rw-metric-ours">LARO: <strong>' + sc.metrics.laro + '</strong></span>' +
          '<span>NoMaD: ' + sc.metrics.nomad + '</span>' +
          '<span>GNM: ' + sc.metrics.gnm + '</span>' +
        '</div>';

      header.appendChild(metaLeft);
      body.appendChild(header);

      // Third-person motion-trail video
      var thirdWrap = document.createElement('div');
      thirdWrap.className = 'rw-third-panel';

      var thirdHead = document.createElement('div');
      thirdHead.className = 'rw-subhead-row';
      thirdHead.innerHTML = '<div class="rw-subhead-title">Third-Person View</div>';
      thirdWrap.appendChild(thirdHead);

      var motionTrail = document.createElement('div');
      motionTrail.className = 'rw-third-video-frame';
      var thirdVideo = document.createElement('video');
      thirdVideo.autoplay = true;
      thirdVideo.muted = true;
      thirdVideo.loop = true;
      thirdVideo.playsInline = true;
      thirdVideo.controls = true;
      thirdVideo.poster = sc.afterimage.poster;
      thirdVideo.src = sc.afterimage.src;
      thirdVideo.setAttribute('aria-label', 'Third-person motion trail for ' + sc.title);
      motionTrail.appendChild(thirdVideo);
      thirdWrap.appendChild(motionTrail);

      body.appendChild(thirdWrap);

      // 1st-Person Onboard Ego-View Trajectory-Overlay Grid
      var egoWrap = document.createElement('div');
      egoWrap.className = 'rw-ego-section';

      var egoHead = document.createElement('div');
      egoHead.className = 'rw-subhead-row';
      egoHead.innerHTML = '<div class="rw-subhead-title">First-Person Views</div>';

      var ctrlRight = document.createElement('div');
      ctrlRight.className = 'rw-ctrl-group';
      ctrlRight.setAttribute('role', 'group');
      ctrlRight.setAttribute('aria-label', 'First-person video playback');

      var replayBtn = document.createElement('button');
      replayBtn.type = 'button';
      replayBtn.className = 'rw-ctrl-btn';
      replayBtn.textContent = 'Replay';
      replayBtn.setAttribute('aria-label', 'Replay first-person views');
      replayBtn.addEventListener('click', replayEgoVideos);
      ctrlRight.appendChild(replayBtn);

      [1.0, 2.0].forEach(function (rate) {
        var rBtn = document.createElement('button');
        rBtn.type = 'button';
        rBtn.className = 'rw-ctrl-btn' + (playbackRate === rate ? ' is-active' : '');
        rBtn.textContent = rate + '×';
        rBtn.addEventListener('click', function () {
          playbackRate = rate;
          ctrlRight.querySelectorAll('.rw-ctrl-btn').forEach(function (b) {
            if (b !== replayBtn) b.classList.toggle('is-active', b === rBtn);
          });
          applyPlaybackRate(egoWrap.querySelectorAll('video'));
        });
        ctrlRight.appendChild(rBtn);
      });

      egoHead.appendChild(ctrlRight);
      egoWrap.appendChild(egoHead);

      var egoGrid = document.createElement('div');
      egoGrid.className = 'rw-ego-grid' + (sc.egos.length >= 4 ? ' is-four' : ' is-three');

      sc.egos.forEach(function (eg) {
        var card = document.createElement('div');
        card.className = 'rw-ego-card' + (eg.is_ours ? ' is-ours' : '');

        var cardTop = document.createElement('div');
        cardTop.className = 'rw-ego-card-head';
        cardTop.innerHTML =
          '<span class="rw-ego-method">' + eg.method + '</span>' +
          '<span class="rw-outcome-pill ' + outcomeBadgeClass(eg.outcome) + '">' + eg.outcome + '</span>';
        card.appendChild(cardTop);

        var vFrame = document.createElement('div');
        vFrame.className = 'rw-ego-video-frame';
        var ve = document.createElement('video');
        ve.autoplay = true;
        ve.muted = true;
        ve.loop = true;
        ve.playsInline = true;
        ve.controls = true;
        ve.preload = 'auto';
        ve.src = eg.src;
        ve.playbackRate = playbackRate;
        vFrame.appendChild(ve);
        card.appendChild(vFrame);

        egoGrid.appendChild(card);
      });

      egoWrap.appendChild(egoGrid);
      body.appendChild(egoWrap);

      // Kick playback cleanly
      egoGrid.querySelectorAll('video').forEach(function (v) {
        v.addEventListener('loadedmetadata', function () {
          v.playbackRate = playbackRate;
        });
        var p = v.play();
        if (p && typeof p.catch === 'function') p.catch(function () {});
      });
    }

    renderSceneOptions();
    updateSelection();
    renderScene();
  }

  global.initRealWorldShowcase = initRealWorldShowcase;
})(window);
