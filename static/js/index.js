window.HELP_IMPROVE_VIDEOJS = false;

function initTeaserSlides(setInferenceVisible) {
  var track = document.querySelector('.teaser-track');
  var pages = Array.from(track.children);
  var overview = pages[0].querySelector('object');
  var switcher = document.querySelector('.teaser-switch');
  var buttons = switcher.querySelectorAll('button');
  var current = 0;
  var autoAdvance = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var inView = false;
  var animations = [];

  function syncOverview() {
    animations.forEach(function (animation) {
      if (current === 0 && inView && !document.hidden) {
        animation.play();
      } else {
        // Commit the pause immediately, before background tabs throttle frames.
        var position = animation.currentTime;
        animation.pause();
        if (position !== null) animation.currentTime = position;
      }
    });
  }

  function showPage(index) {
    if (index === current) return;
    current = index;
    track.classList.toggle('show-inference', current === 1);
    pages.forEach(function (page, i) {
      page.inert = i !== current;
      buttons[i].setAttribute('aria-pressed', String(i === current));
    });
    if (current === 0) {
      animations.forEach(function (animation) { animation.currentTime = 0; });
    }
    syncOverview();
    setInferenceVisible(current === 1);
  }

  function selectPage(index) {
    autoAdvance = false;
    showPage(index);
  }

  // Follow the SVG's own timeline, including pauses while the page is hidden.
  function bindOverview() {
    var doc = overview.contentDocument;
    var firstStep = doc && doc.getElementById('goal-frame');
    if (!firstStep) return;
    animations = doc.getAnimations();
    syncOverview();
    firstStep.addEventListener('animationiteration', function () {
      if (autoAdvance) showPage(1);
    }, { once: true });
  }
  pages[1].addEventListener('inferencecycleend', function () {
    if (autoAdvance) selectPage(0);
  }, { once: true });
  if (overview.contentDocument && overview.contentDocument.getElementById('goal-frame')) {
    bindOverview();
  } else {
    overview.addEventListener('load', bindOverview, { once: true });
  }
  document.addEventListener('visibilitychange', syncOverview);
  new IntersectionObserver(function (entries) {
    inView = entries[0].intersectionRatio >= .35;
    syncOverview();
  }, { threshold: .35 }).observe(track.parentElement);

  switcher.hidden = false;
  buttons.forEach(function (button, index) {
    button.addEventListener('click', function () { selectPage(index); });
  });
  track.addEventListener('click', function (event) {
    if (event.target.closest('button')) autoAdvance = false;
  });
  var teaser = track.closest('.teaser');
  teaser.addEventListener('focusin', function () { autoAdvance = false; });
  teaser.addEventListener('keydown', function (event) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    selectPage(event.key === 'ArrowLeft' ? 0 : 1);
    buttons[current].focus({ preventScroll: true });
  });

  var touchStart;
  track.addEventListener('touchstart', function (event) {
    touchStart = event.touches.length === 1 ? event.touches[0] : null;
  }, { passive: true });
  track.addEventListener('touchend', function (event) {
    if (!touchStart) return;
    var dx = event.changedTouches[0].clientX - touchStart.clientX;
    var dy = event.changedTouches[0].clientY - touchStart.clientY;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      selectPage(dx < 0 ? 1 : 0);
    }
    touchStart = null;
  }, { passive: true });
}

$(document).ready(function () {
  // Mobile navbar burger toggle
  var $burger = $('.navbar-burger');
  function setMenuOpen(open) {
    $burger.toggleClass('is-active', open).attr('aria-expanded', String(open));
    $('.navbar-menu').toggleClass('is-active', open);
  }
  $burger.on('click', function () {
    setMenuOpen(!$burger.hasClass('is-active'));
  });
  $('.navbar-menu a').on('click', function () {
    setMenuOpen(false);
  });

  // Initialize animated Dual-Mode main figure & carousel animations
  if (window.LARO_DEMOS) {
    if (typeof window.initDualModeExplainer === 'function') {
      var setInferenceVisible = window.initDualModeExplainer(
        document.getElementById('dual-mode-explainer'),
        window.LARO_DEMOS
      );
      if (setInferenceVisible) initTeaserSlides(setInferenceVisible);
    }
    if (typeof window.initCarouselAnimations === 'function') {
      window.initCarouselAnimations(window.LARO_DEMOS);
    }
  }

  // Initialize Interactive Two-Stage Architecture & Inference Pipeline Explainer
  if (typeof window.initArchitectureExplainer === 'function') {
    window.initArchitectureExplainer(document.getElementById('laro-arch-explainer'));
  }

  // Initialize Real-World Quadruped Video Showcase
  if (window.LARO_REALWORLD_SCENES && typeof window.initRealWorldShowcase === 'function') {
    window.initRealWorldShowcase(
      document.getElementById('realworld-showcase'),
      window.LARO_REALWORLD_SCENES
    );
  }

  // Benchmark tab switcher (tab clicks and ArrowLeft/ArrowRight)
  var $tabBtns = $('#results-tabs button');
  var activeTabIdx = 0;

  function activateTab(idx) {
    if (!$tabBtns.length) return;
    var n = $tabBtns.length;
    activeTabIdx = ((idx % n) + n) % n;
    var $targetBtn = $tabBtns.eq(activeTabIdx);
    var targetId = $targetBtn.data('tab');
    $tabBtns.removeClass('is-active').attr('aria-selected', 'false');
    $targetBtn.addClass('is-active').attr('aria-selected', 'true');
    $('.tab-panel').removeClass('is-active');
    if (targetId) $('#' + targetId).addClass('is-active');
  }

  $tabBtns.on('click', function () {
    activateTab($tabBtns.index(this));
  });
  $('.results-tab-switcher').on('keydown', function (e) {
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      activateTab(activeTabIdx - 1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      activateTab(activeTabIdx + 1);
    } else {
      return;
    }
    $tabBtns.eq(activeTabIdx).trigger('focus');
  });

  // Click-to-zoom lightbox for paper figures
  var $overlay = $('#figure-lightbox');
  var $lightboxImg = $('#lightbox-img');
  var $lightboxCaption = $('#lightbox-caption');

  function closeLightbox() {
    $overlay.removeClass('is-active');
    $lightboxImg.attr('src', '');
  }

  $('.zoomable-figure').on('click', function () {
    var src = $(this).attr('src') || $(this).siblings('object').attr('data');
    var alt = $(this).attr('alt') || $(this).siblings('object').attr('aria-label') || '';
    if (!src) return;
    $lightboxImg.attr('src', src);
    $lightboxImg.attr('alt', alt);
    $lightboxCaption.text(alt);
    $overlay.addClass('is-active');
  });

  $overlay.on('click', function (e) {
    if (e.target === this || $(e.target).hasClass('lightbox-close')) {
      closeLightbox();
    }
  });

  $(document).on('keydown', function (e) {
    if (e.key === 'Escape' && $overlay.hasClass('is-active')) {
      closeLightbox();
    }
  });

  // Copy BibTeX button
  $('#copy-bibtex-btn').on('click', function () {
    var $btn = $(this);
    var codeEl = document.getElementById('bibtex-code');
    if (!codeEl) return;
    var text = codeEl.textContent.trim();

    function markCopied() {
      var orig = $btn.text();
      $btn.text('Copied!').addClass('is-success');
      setTimeout(function () {
        $btn.text(orig).removeClass('is-success');
      }, 1800);
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(markCopied).catch(function () {});
    }
  });
});
