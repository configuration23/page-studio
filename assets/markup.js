/*
 * Минимальный маркдаун — те же правила, что в `src/render.ts`.
 * Отдельный файл нужен, чтобы страница обновляла текст из бэкенда без перезагрузки:
 * сервер отдаёт этот файл как статику, тест сверяет его вывод с серверным.
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.PSMarkup = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  var LINK = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;
  var BOLD = /\*\*([^*]+)\*\*/g;
  var EM = /(^|[^*])\*([^*]+)\*/g;
  var CODE = /`([^`]+)`/g;
  var MUTED = /%%([^%]+)%%/g;

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function inline(text) {
    return text
      .replace(CODE, '<code>$1</code>')
      .replace(MUTED, '<span class="md-muted">$1</span>')
      .replace(BOLD, '<strong>$1</strong>')
      .replace(EM, '$1<em>$2</em>')
      .replace(LINK, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  }

  function render(source, startLevel) {
    var level = startLevel || 2;
    var lines = escapeHtml(source).split('\n');
    var out = [];
    var list = null;
    var inCode = false;
    var inSpoiler = false;

    function flush() {
      if (!list) return;
      out.push(
        '<ul>' +
          list
            .map(function (item) {
              return '<li>' + item + '</li>';
            })
            .join('') +
          '</ul>'
      );
      list = null;
    }

    for (var i = 0; i < lines.length; i += 1) {
      var line = lines[i];
      // ``` или ```bash — начало/конец блока кода; язык не подсвечиваем
      if (/^```/.test(line.trim())) {
        flush();
        out.push(inCode ? '</code></pre>' : '<pre><code>');
        inCode = !inCode;
        continue;
      }
      if (inCode) {
        out.push(line);
        continue;
      }
      var spoiler = /^:::\s*spoiler\s*(.*)$/.exec(line.trim());
      if (spoiler) {
        flush();
        var spoilerTitle = inline((spoiler[1] || '').trim()) || 'Подробнее';
        out.push('<details class="md-spoiler"><summary>' + spoilerTitle + '</summary><div class="md-spoiler-body">');
        inSpoiler = true;
        continue;
      }
      if (inSpoiler && line.trim() === ':::') {
        flush();
        out.push('</div></details>');
        inSpoiler = false;
        continue;
      }
      var heading = /^(#{1,3})\s+(.*)$/.exec(line);
      if (heading) {
        flush();
        var size = heading[1].length - 1 + level;
        out.push('<h' + size + '>' + inline(heading[2] || '') + '</h' + size + '>');
        continue;
      }
      var bullet = /^\s*[-*]\s+(.*)$/.exec(line);
      if (bullet) {
        if (!list) list = [];
        list.push(inline(bullet[1] || ''));
        continue;
      }
      flush();
      out.push(inline(line));
    }
    flush();
    if (inCode) out.push('</code></pre>');
    return out.join('\n');
  }

  return { render: render, escape: escapeHtml };
});
