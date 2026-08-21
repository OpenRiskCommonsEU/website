/**
 * Methodology viewer.
 *
 * Fetches the real METHODOLOGY.md (or equivalent) straight from GitHub at
 * view time — this page never stores methodology content itself, only a
 * manifest of where to find it. The methodology repos remain the single
 * source of truth.
 */
(function () {
  'use strict';

  var listEl = document.getElementById('methodology-list');
  var tocEl = document.getElementById('chapter-toc');
  var contentEl = document.getElementById('doc-content');

  var SANITIZE_CONFIG = {
    ALLOWED_TAGS: [
      'h1', 'h2', 'h3', 'h4', 'p', 'a', 'strong', 'em', 'ul', 'ol', 'li',
      'code', 'pre', 'blockquote', 'table', 'thead', 'tbody', 'tr', 'th',
      'td', 'img', 'hr', 'br', 'del', 'sup', 'sub'
    ],
    ALLOWED_ATTR: ['href', 'title', 'id', 'alt', 'src', 'align', 'class']
  };

  function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function isAbsoluteOrAnchor(href) {
    return /^[a-z][a-z0-9+.-]*:/i.test(href) || href.indexOf('//') === 0 || href.indexOf('#') === 0;
  }

  // Resolves a markdown-relative path against the directory of the source
  // document within its repo (handles "./" and "../" segments).
  function resolveRepoPath(baseDir, relPath) {
    var stack = baseDir ? baseDir.split('/') : [];
    var parts = relPath.split('/');
    for (var i = 0; i < parts.length; i++) {
      var part = parts[i];
      if (part === '' || part === '.') continue;
      if (part === '..') stack.pop();
      else stack.push(part);
    }
    return stack.join('/');
  }

  // Relative links resolve to a human-readable GitHub blob view; relative
  // images must resolve to raw content, since an <img> pointed at a blob/
  // URL would receive an HTML page instead of image bytes.
  function rewriteHref(href, kind, ctx) {
    if (isAbsoluteOrAnchor(href)) return href;
    var hashIndex = href.indexOf('#');
    var pathPart = hashIndex === -1 ? href : href.slice(0, hashIndex);
    var hashPart = hashIndex === -1 ? '' : href.slice(hashIndex);
    var resolved = resolveRepoPath(ctx.baseDir, pathPart);
    if (kind === 'image') {
      return 'https://raw.githubusercontent.com/' + ctx.org + '/' + ctx.repo + '/' + ctx.ref + '/' + resolved;
    }
    return 'https://github.com/' + ctx.org + '/' + ctx.repo + '/blob/' + ctx.ref + '/' + resolved + hashPart;
  }

  function buildRenderer(entry) {
    var docPath = entry.docPath;
    var baseDir = docPath.indexOf('/') === -1 ? '' : docPath.slice(0, docPath.lastIndexOf('/'));
    var ctx = { org: entry.org, repo: entry.repo, ref: entry.ref, baseDir: baseDir };
    var seen = new Map();
    var renderer = new marked.Renderer();

    renderer.heading = function (token) {
      var id = githubSlug(token.text, seen);
      var html = this.parser.parseInline(token.tokens);
      return '<h' + token.depth + ' id="' + id + '">' + html + '</h' + token.depth + '>\n';
    };

    renderer.link = function (token) {
      var url = rewriteHref(token.href, 'link', ctx);
      var html = this.parser.parseInline(token.tokens);
      var titleAttr = token.title ? ' title="' + escapeHtml(token.title) + '"' : '';
      return '<a href="' + escapeHtml(url) + '"' + titleAttr + '>' + html + '</a>';
    };

    renderer.image = function (token) {
      var url = rewriteHref(token.href, 'image', ctx);
      var titleAttr = token.title ? ' title="' + escapeHtml(token.title) + '"' : '';
      return '<img src="' + escapeHtml(url) + '" alt="' + escapeHtml(token.text) + '"' + titleAttr + '>';
    };

    return renderer;
  }

  function renderMethodologyList(manifest, activeId) {
    listEl.innerHTML = manifest.map(function (m) {
      var isActive = m.id === activeId;
      return '<a href="methodology.html?doc=' + encodeURIComponent(m.id) + '"' +
        (isActive ? ' class="active" aria-current="page"' : '') + '>' +
        escapeHtml(m.title) + '</a>';
    }).join('');
  }

  function renderNotice(kind, html) {
    contentEl.innerHTML = '<div class="notice notice-' + kind + '">' + html + '</div>';
  }

  function blobUrl(entry) {
    return 'https://github.com/' + entry.org + '/' + entry.repo + '/blob/' + entry.ref + '/' + entry.docPath;
  }

  function rawUrl(entry) {
    return 'https://raw.githubusercontent.com/' + entry.org + '/' + entry.repo + '/' + entry.ref + '/' + entry.docPath;
  }

  function buildChapterToc() {
    var headings = contentEl.querySelectorAll('h2[id]');
    if (!headings.length) {
      tocEl.innerHTML = '';
      return;
    }
    var items = [];
    headings.forEach(function (h) {
      items.push('<a href="#' + h.id + '">' + escapeHtml(h.textContent) + '</a>');
    });
    tocEl.innerHTML = items.join('');
  }

  function scrollToHash() {
    if (!location.hash) return;
    var id = decodeURIComponent(location.hash.slice(1));
    var el = document.getElementById(id);
    if (el) el.scrollIntoView();
  }

  function loadAndRenderDoc(entry) {
    tocEl.innerHTML = '';
    renderNotice('loading', 'Loading ' + escapeHtml(entry.title) + '…');

    var url = rawUrl(entry);
    // no-store: raw.githubusercontent.com sends max-age=300, so without
    // this the browser would silently reuse a stale copy for 5 minutes
    // after any prior visit instead of showing what's actually published.
    fetch(url, { cache: 'no-store' })
      .then(function (res) {
        if (!res.ok) {
          throw Object.assign(new Error('HTTP ' + res.status), { httpStatus: res.status, url: url });
        }
        return res.text();
      })
      .then(function (markdown) {
        marked.use({ renderer: buildRenderer(entry) });
        var html = marked.parse(markdown);
        var clean = DOMPurify.sanitize(html, SANITIZE_CONFIG);

        var meta = '<p class="doc-meta">' +
          escapeHtml(entry.title) +
          (entry.version ? ' &middot; v' + escapeHtml(entry.version) : '') +
          (entry.status ? ' &middot; ' + escapeHtml(entry.status) : '') +
          ' &middot; <a href="' + escapeHtml(blobUrl(entry)) + '">View source on GitHub</a></p>';

        contentEl.innerHTML = meta + clean;
        buildChapterToc();
        scrollToHash();
      })
      .catch(function (err) {
        var status = err && err.httpStatus ? ' (HTTP ' + err.httpStatus + ')' : '';
        renderNotice('error',
          '<p>Could not load <strong>' + escapeHtml(entry.title) + '</strong> from GitHub' + status + '.</p>' +
          '<p><code>' + escapeHtml(url) + '</code></p>' +
          '<p>' +
          '<button type="button" id="retry-doc">Retry</button> ' +
          '<a href="' + escapeHtml(blobUrl(entry)) + '">View directly on GitHub</a>' +
          '</p>');
        var retry = document.getElementById('retry-doc');
        if (retry) retry.addEventListener('click', function () { loadAndRenderDoc(entry); });
      });
  }

  function loadManifest() {
    return fetch('methodologies.json', { cache: 'no-store' }).then(function (res) {
      if (!res.ok) throw new Error('manifest HTTP ' + res.status);
      return res.json();
    });
  }

  function init() {
    loadManifest()
      .then(function (manifest) {
        if (!manifest.length) {
          renderNotice('error', '<p>No methodologies are configured yet.</p>');
          return;
        }

        var params = new URLSearchParams(location.search);
        var docId = params.get('doc') || manifest[0].id;
        var entry = manifest.filter(function (m) { return m.id === docId; })[0];

        renderMethodologyList(manifest, entry ? docId : null);
        history.replaceState(null, '', 'methodology.html?doc=' + encodeURIComponent(docId) + location.hash);

        if (!entry) {
          renderNotice('error',
            '<p>Unknown methodology &ldquo;' + escapeHtml(docId) + '&rdquo;.</p>' +
            '<p>Pick one from the list on the left.</p>');
          return;
        }

        loadAndRenderDoc(entry);
      })
      .catch(function () {
        listEl.innerHTML = '<p class="notice notice-error">Could not load the list of methodologies. ' +
          '<button type="button" id="retry-manifest">Retry</button></p>';
        var retry = document.getElementById('retry-manifest');
        if (retry) retry.addEventListener('click', init);
      });
  }

  init();
})();
