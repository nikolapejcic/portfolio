// v2 home: intro <-> article switching and image zoom, matching the Figma prototype.
(function () {
  var body = document.body;
  // Title style B is the default for now; ?tv=e or ?tv=f still previews the alternatives.
  body.dataset.tv = new URLSearchParams(location.search).get('tv') || 'b';
  var articles = document.querySelectorAll('.article');
  var zoom = document.querySelector('.zoom');
  var zoomImg = zoom.querySelector('.stage img');
  var zoomStage = zoom.querySelector('.stage');
  var lastThumb = null;

  // Show the article named in the URL (#ux-maturity etc.), or the intro.
  function route() {
    var id = location.hash.slice(1);
    var target = id && document.getElementById(id);
    if (!target || !target.classList.contains('article')) target = null;

    articles.forEach(function (a) {
      var on = a === target;
      if (on && !a.classList.contains('on')) a.scrollTop = 0;   // each article opens at its top
      a.classList.toggle('on', on);
    });
    body.classList.toggle('reading', !!target);

    document.querySelectorAll('a.item[href^="#"]').forEach(function (link) {
      var current = link.getAttribute('href') === '#' + (target ? target.id : '');
      if (current) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
      var li = link.parentNode;
      var sub = li.querySelector('.toc-sub');
      if (sub) { sub.classList.toggle('open', current); sub.inert = !current; }
    });
    if (target) spy(target);
    body.classList.remove('menu-open');   // opening a case study (or going home) folds the menu again
    applyFocus();
    if (window.matchMedia('(max-width: 900px)').matches && target) target.scrollIntoView();
  }

  // Sidebar sub-menu: the open case study's sections (01 · Introduction, 02 · Challenge …),
  // built from its numbered h2s, with h3.sub sub-sections listed unnumbered beneath their section.
  // Clicking scrolls the article; scrolling highlights the section.
  function offsetIn(article, el) {
    return el.getBoundingClientRect().top - article.getBoundingClientRect().top + article.scrollTop;
  }
  function spy(article) {
    var links = article._toc;
    if (!links) return;
    var y = article.scrollTop + article.clientHeight * 0.25, active = links[0];
    links.forEach(function (l) { if (l._h && offsetIn(article, l._h) <= y) active = l; });
    if (article.scrollTop + article.clientHeight >= article.scrollHeight - 2) active = links[links.length - 1];
    links.forEach(function (l) {
      if (l === active) l.setAttribute('aria-current', 'location');
      else l.removeAttribute('aria-current');
      l.classList.toggle('in', l === active._parent);   // keep the parent section's number lit
    });
    article._active = active;
    placeBar(article);
  }
  // Slide the pink marker on the sub-menu's left rule to the active row. Measured from layout
  // boxes so it works inside nested lists.
  function placeBar(article) {
    var row = article._active && article._active.parentNode;
    if (!row) return;
    var top = row.getBoundingClientRect().top - article._list.getBoundingClientRect().top;
    article._bar.style.transform = 'translateY(' + top + 'px)';
    article._bar.style.height = row.firstElementChild.offsetHeight + 'px';
  }
  document.querySelectorAll('#spark-ui, .article.cs').forEach(function (article) {
    var link = document.querySelector('a.item[href="#' + article.id + '"]');
    var heads = article.querySelectorAll('.article-inner > h2:not(.related-title), .article-inner > h3.sub');
    if (!link || !heads.length) return;
    var sub = document.createElement('div');   // grid wrapper: animates 0fr -> 1fr to open
    sub.className = 'toc-sub';
    sub.inert = true;
    var list = document.createElement('ol');
    list.setAttribute('aria-label', 'Sections');
    var bar = document.createElement('span');
    bar.className = 'bar';
    bar.setAttribute('aria-hidden', 'true');
    list.appendChild(bar);
    sub.appendChild(list);
    article._bar = bar;

    // Flatten into entries: numbered sections, and sub-sections lettered a, b, c … under their
    // parent (the article's CSS counters show the full 03b, 03c …).
    // data-toc="headlines": list only the sections, by their headline (no Introduction row,
    // no eyebrow label), so the first section is 01 (the CSS counter matches).
    var byHeadline = article.dataset.toc === 'headlines';
    var entries = byHeadline ? [] : [{ h: null, label: 'Introduction' }], top = entries[0];
    [].forEach.call(heads, function (h) {
      if (h.tagName === 'H2') {
        top = { h: h, label: byHeadline ? h.textContent.trim() : h.dataset.label || h.textContent.trim().replace(/^The /, ''), subs: 0 };
        entries.push(top);
      } else {
        // A labelled section ("03 · Approach") opens with its own titled part, so that title
        // is sub-section a and the h3.subs follow as b, c … (the CSS counters match this).
        // A data-hub section only introduces its sub-sections, so they start at a.
        if (!top.subs && top.h && top.h.dataset.label && !top.h.hasAttribute('data-hub')) entries.push({ h: top.h, label: top.h.textContent.trim(), parent: top, sub: ++top.subs });
        entries.push({ h: h, label: h.dataset.label || h.textContent.trim(), parent: top, sub: ++top.subs });
      }
    });

    var links = [], groups = [], num = 0, group = null;
    entries.forEach(function (en, i) {
      if (!en.parent) num++;
      var h = en.h, a = document.createElement('a'), nn = String(num).padStart(2, '0');
      a.href = '#' + article.id;
      a.innerHTML = '<span class="n">' + nn + '</span>' +
        (en.parent ? '<span class="sn">' + String.fromCharCode(96 + en.sub) + '</span>' : '') + '<span class="t"></span>';
      a.querySelector('.t').textContent = en.label.charAt(0).toUpperCase() + en.label.slice(1);
      a._h = h;
      en.a = a;
      if (en.parent) a._parent = en.parent.a;
      a.addEventListener('click', function (e) {
        e.preventDefault();
        article.scrollTo({ top: h ? offsetIn(article, h) - 24 : 0, behavior: 'smooth' });
      });
      var li = document.createElement('li');
      li.style.setProperty('--i', i);           // stagger the fade-in
      li.appendChild(a);
      if (en.parent) {
        // Sub-sections live in a foldable group inside their section's row.
        if (!group || group._top !== en.parent.a) {
          group = document.createElement('div');
          group.className = 'toc-group';
          group._top = en.parent.a;
          group.appendChild(document.createElement('ol'));
          en.parent.a.parentNode.appendChild(group);
          group.addEventListener('transitionend', function () { placeBar(article); });
          groups.push(group);
        }
        li.className = 'sub';
        group.firstChild.appendChild(li);
      } else {
        list.appendChild(li);
      }
      links.push(a);
    });
    article._toc = links;
    article._groups = groups;
    article._list = list;
    link.parentNode.appendChild(sub);
    article.addEventListener('scroll', function () { spy(article); }, { passive: true });
  });

  // "Next case study" under the open case study's sections, in sidebar order (the last wraps to the first).
  // Shown only in the focused sidebar; applyFocus makes it inert otherwise.
  var csItems = [].filter.call(document.querySelectorAll('.sections a.item[href^="#"]'), function (a) {
    var art = document.getElementById(a.getAttribute('href').slice(1));
    return art && art._toc;
  });
  csItems.forEach(function (item, i) {
    var nextItem = csItems[(i + 1) % csItems.length];
    var next = document.createElement('div');   // only the title is the link; the label is plain text
    next.className = 'toc-next';
    next.innerHTML = '<span class="lbl">Next case study</span><a class="t"></a>';
    next.querySelector('.t').href = nextItem.getAttribute('href');
    next.querySelector('.t').textContent = nextItem.querySelector('span').textContent + ' →';
    next.inert = true;
    item.parentNode.appendChild(next);
  });

  // Reading focus: while a case study is open, only it and its sections show in the sidebar.
  // "All work" expands the full menu in place. Folded entries are made inert so the keyboard skips them.
  var allWork = document.querySelector('.all-work');
  var allWorkHome = { parent: allWork.parentNode, next: allWork.nextSibling };
  function applyFocus() {
    var folded = body.classList.contains('reading') && !body.classList.contains('menu-open') &&
      window.matchMedia('(min-width: 901px)').matches;
    allWork.setAttribute('aria-expanded', String(body.classList.contains('menu-open')));
    allWork.querySelector('.lbl').textContent = body.classList.contains('menu-open') ? 'Show current' : 'Show all';
    // The button sits on the open case study's title row, to the right of the title.
    var current = document.querySelector('.sections a.item[aria-current="page"]');
    if (current) current.parentNode.insertBefore(allWork, current.nextSibling);
    else allWorkHome.parent.insertBefore(allWork, allWorkHome.next);
    document.querySelectorAll('.sections .section').forEach(function (sec) {
      var hasCurrent = !!sec.querySelector('a.item[aria-current]');
      sec.inert = folded && !hasCurrent;
      sec.querySelectorAll(':scope > ul > li').forEach(function (li) {
        li.inert = folded && !li.querySelector(':scope > a.item[aria-current]');
      });
    });
    document.querySelectorAll('.toc-next').forEach(function (n) {
      n.inert = !(folded && n.parentNode.querySelector(':scope > a.item[aria-current]'));
    });
  }
  allWork.addEventListener('click', function (e) {
    body.classList.toggle('menu-open');
    applyFocus();
  });

  // Logo goes back to the intro.
  document.querySelector('.logo').addEventListener('click', function (e) {
    e.preventDefault();
    if (location.hash) history.pushState(null, '', location.pathname);
    route();
  });

  // Image zoom: full-screen overlay with "Back to article".
  function openZoom(btn) {
    lastThumb = btn;
    zoom.classList.remove('wide', 'fill');
    zoom.classList.add(btn.dataset.mode || 'fill');
    zoomImg.src = btn.dataset.zoom;
    zoomImg.alt = btn.querySelector('img').alt;
    zoomStage.scrollLeft = 0;
    zoom.classList.add('on');
    zoom.querySelector('.back').focus();
  }
  function closeZoom() {
    zoom.classList.remove('on');
    if (lastThumb) quietFocus(lastThumb);
  }
  document.querySelectorAll('[data-zoom]').forEach(function (btn) {
    btn.addEventListener('click', function () { openZoom(btn); });
  });
  zoom.querySelector('.back').addEventListener('click', closeZoom);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && zoom.classList.contains('on')) closeZoom();
  });

  // Wide charts: let the mouse wheel scroll them sideways.
  zoomStage.addEventListener('wheel', function (e) {
    if (!zoom.classList.contains('wide') || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    zoomStage.scrollLeft += e.deltaY;
    e.preventDefault();
  }, { passive: false });

  window.addEventListener('hashchange', route);
  window.addEventListener('popstate', route);

  // First load: no animation.
  body.style.setProperty('--open', '0ms');
  route();
  requestAnimationFrame(function () {
    requestAnimationFrame(function () { body.style.removeProperty('--open'); });
  });
})();
