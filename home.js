// Ferry site interactions: quiet, slow, and only where they explain something.
(function () {
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return [].slice.call((r || document).querySelectorAll(s)); }

  // Ferry installs in desktop browsers. Firefox gets its own store link, and a
  // phone or tablet gets a way to send the page to a computer instead of a
  // store button that can't install anything there.
  var AMO = 'https://addons.mozilla.org/firefox/addon/ferry-chatgpt-claude-gemini-to/';
  var installs = $$('a[href*="chromewebstore.google.com/detail/"]').filter(function (a) { return a.href.indexOf('/reviews') < 0; });
  var ua = navigator.userAgent;
  var handheld = /Android|iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  var page = location.pathname.replace(/^\/|\/$/g, '') || 'home';
  if (handheld) {
    var link = location.origin + location.pathname + '?ref=sent-from-phone';
    var send = function (e) {
      e.preventDefault();
      var a = e.currentTarget;
      var copied = function () { a.textContent = 'Link copied. Open it on your computer'; };
      if (navigator.share) navigator.share({ title: document.title, url: link }).catch(function () {});
      else if (navigator.clipboard) navigator.clipboard.writeText(link).then(copied, function () { prompt('Copy this link and open it on your computer:', link); });
      else prompt('Copy this link and open it on your computer:', link);
    };
    installs.forEach(function (a) {
      var small = !!a.closest('nav');
      a.textContent = small ? 'Send to computer' : 'Send this page to my computer';
      a.setAttribute('href', link);
      a.setAttribute('role', 'button');
      a.removeAttribute('target');
      a.setAttribute('data-goatcounter-click', 'phone-' + (a.getAttribute('data-goatcounter-click') || 'send'));
      a.addEventListener('click', send);
      if (small) return;
      var note = document.createElement('span');
      note.className = 'phone-note';
      note.style.cssText = 'display:block;flex-basis:100%;margin-top:10px;font-size:14px;line-height:1.45;opacity:.85';
      note.textContent = 'Ferry works in desktop browsers. Send yourself the link and add it there, free.';
      a.insertAdjacentElement('afterend', note);
    });
  } else if (/Firefox\//.test(ua)) {
    // The published Firefox add-on (0.10.3) can't finish an export. Until the fix is out,
    // Firefox visitors get the free converter. The Greasy Fork script is untested in Firefox,
    // so they aren't sent there. When 0.10.5 is live, set this to true.
    var FIREFOX_READY = false;
    installs.forEach(function (a) {
      a.setAttribute('data-goatcounter-click', (a.getAttribute('data-goatcounter-click') || 'cta') + '-firefox');
      if (FIREFOX_READY) {
        a.href = AMO + '?utm_source=ferry-site&utm_medium=' + encodeURIComponent(page);
        a.textContent = a.textContent.replace('Chrome', 'Firefox');
        return;
      }
      var small = !!a.closest('nav');
      a.href = page === 'conversations-json-to-markdown' ? '#top' : '/conversations-json-to-markdown/';
      a.removeAttribute('target');
      a.textContent = small ? 'Free converter' : 'Use the free converter';
      if (small) return;
      var note = document.createElement('span');
      note.style.cssText = 'display:block;flex-basis:100%;margin-top:10px;font-size:14px;line-height:1.45;opacity:.85';
      note.textContent = "Ferry for Firefox has a bug that stops exports, and a fix is on the way. Until then, the converter turns your ChatGPT or Claude data export into Markdown files, in any browser.";
      a.insertAdjacentElement('afterend', note);
    });
  }

  // Header gets a ground once you leave the top.
  var top = $('#topbar');
  function onScroll() { if (top) top.classList.toggle('is-scrolled', scrollY > 40); }
  addEventListener('scroll', onScroll, { passive: true }); onScroll();

  // Blocks rise in once as they come into view.
  var io = new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
  }, { threshold: 0.12 });
  $$('.rv').forEach(function (el) { io.observe(el); });

  // Photographs drift slightly slower than the page.
  var layers = $$('[data-parallax]');
  function parallax() {
    if (reduce) return;
    layers.forEach(function (l) {
      var r = l.parentElement.getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight) return;
      var mid = r.top + r.height / 2 - innerHeight / 2;
      l.querySelector('img').style.setProperty('--py', (mid * -0.08).toFixed(1) + 'px');
    });
  }
  var hp = $('.history__pic img');
  function picDrift() {
    if (!hp || reduce) return;
    var r = hp.parentElement.getBoundingClientRect();
    hp.style.setProperty('--py', ((r.top + r.height / 2 - innerHeight / 2) * -0.06).toFixed(1) + 'px');
  }

  // Split-flap departures board: each row settles once.
  var CH = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  function flapRow(el, target, delay) {
    var cells = $$('.flap', el);
    if (reduce) return;
    cells.forEach(function (f, i) {
      var goal = target[i] === ' ' ? '\u00a0' : target[i], spins = 4 + Math.floor(Math.random() * 6);
      setTimeout(function tick() {
        if (spins-- > 0) {
          f.textContent = CH[1 + Math.floor(Math.random() * (CH.length - 1))];
          f.classList.remove('go'); void f.offsetWidth; f.classList.add('go');
          setTimeout(tick, 70);
        } else { f.textContent = goal; }
      }, delay + i * 45);
    });
  }
  var board = $('.board');
  if (board) {
    $$('[data-flap]').forEach(function (el) { $$('.flap', el).forEach(function (f) { f.setAttribute('aria-hidden', 'true'); }); });
    var boarded = false;
    new IntersectionObserver(function (es) {
      if (es[0].isIntersecting && !boarded) { boarded = true; $$('[data-flap]').forEach(function (el, i) { flapRow(el, el.getAttribute('data-flap'), i * 160); }); }
    }, { threshold: 0.35 }).observe(board);
    var clock = $('#clock');
    (function tick() { var d = new Date(); clock.textContent = 'Local time ' + String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); setTimeout(tick, 15000); })();
  }

  // The crossing: scroll moves the route, the photo eases in, the file fills.
  var crossing = $('#crossing');
  var crossingTick = function () {};
  if (crossing) {
    var lines = $$('#mdOut .ln'), files = $$('.files span'), step = $('#stepText'), route = $('#route'), pic = $('.crossing__stage .photo img');
    var steps = [
      'A chat leaves port with its code, tables and math aboard.',
      'Under way. Ferry reads the page structure, not just the text.',
      'Arriving: headings, a fenced Python block, LaTeX and a table.',
      'Docked. One clean .md file, with the code saved beside it as fib.py.'
    ];
    crossingTick = function () {
      if (innerWidth <= 820 || reduce) {
        lines.forEach(function (l) { l.classList.add('in'); }); files.forEach(function (f) { f.classList.add('in'); });
        step.textContent = steps[3]; return;
      }
      var r = crossing.getBoundingClientRect(), total = crossing.offsetHeight - innerHeight;
      var p = Math.min(1, Math.max(0, -r.top / total));
      route.style.setProperty('--p', (p * 100).toFixed(1) + '%');
      pic.style.setProperty('--z', (1.18 - p * 0.13).toFixed(3));
      crossing.style.setProperty('--q', p.toFixed(3));
      var shown = Math.floor(Math.max(0, (p - 0.2) / 0.6) * lines.length);
      lines.forEach(function (l, i) { l.classList.toggle('in', i < shown); });
      files[0].classList.toggle('in', p > 0.82); files[1].classList.toggle('in', p > 0.9);
      var si = p < 0.15 ? 0 : p < 0.35 ? 1 : p < 0.85 ? 2 : 3;
      if (step.textContent !== steps[si]) step.textContent = steps[si];
    };
  }

  var ticking = false;
  function frame() { parallax(); picDrift(); crossingTick(); ticking = false; }
  addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(frame); } }, { passive: true });
  addEventListener('resize', frame); frame();

  // Try it: one chat, four outputs.
  var pre = $('.out__pre');
  if (pre) {
    var pres = $$('.out__pre');
    var nm = $('#outName');
    var show = function (k) { pres.forEach(function (p) { var on = p.getAttribute('data-fmt') === k; p.hidden = !on; if (on) { nm.textContent = p.getAttribute('data-name'); p.classList.remove('swap'); void p.offsetWidth; p.classList.add('swap'); } }); };
    $$('.tab').forEach(function (t) {
      t.addEventListener('click', function () { $$('.tab').forEach(function (x) { x.setAttribute('aria-selected', String(x === t)); }); show(t.getAttribute('data-fmt')); });
    });
    show('md');
  }

  // Odometer: 640 chats.
  var odo = $('#odo');
  if (odo) {
    var digits = [6, 4, 0], cols = $$('.odo__d > span', odo);
    cols.forEach(function (col) { var h = ''; for (var k = 0; k < 2; k++) for (var d = 0; d <= 9; d++) h += '<b>' + d + '</b>'; col.innerHTML = h; });
    var roll = function () { cols.forEach(function (col, i) { col.style.transitionDelay = (i * 0.2) + 's'; col.style.transform = 'translateY(-' + (10 + digits[i]) + 'em)'; }); };
    if (reduce) roll(); else new IntersectionObserver(function (es) { if (es[0].isIntersecting) roll(); }, { threshold: 0.5 }).observe(odo);
  }
})();
