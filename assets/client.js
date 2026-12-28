(function () {
  'use strict';

  var root = document.querySelector('[data-page]');
  if (!root) return;
  var PAGE = root.getAttribute('data-page');

  var STATUS = {
    idle: 'Ожидание',
    queued: 'В очереди',
    running: 'Рисует…',
    done: 'Готово',
    failed: 'Ошибка'
  };

  // Канвас фиксированной ширины масштабируется под окно целиком.
  var canvas = document.querySelector('.canvas');
  var stage = document.querySelector('.stage');
  function fit() {
    if (!canvas || !stage) return;
    var avail = stage.clientWidth;
    var width = canvas.offsetWidth || 960;
    var scale = Math.min(1, avail / width);
    canvas.style.transform = scale < 1 ? 'scale(' + scale + ')' : '';
    stage.style.height = Math.round(canvas.offsetHeight * scale) + 'px';
  }
  window.addEventListener('resize', fit);
  fit();
  setTimeout(fit, 150);

  function toast(message, isError) {
    var el = document.createElement('div');
    el.className = 'toast' + (isError ? ' err' : '');
    el.textContent = message;
    document.body.appendChild(el);
    setTimeout(function () {
      el.remove();
    }, 4000);
  }

  function elById(id) {
    return document.querySelector('.el[data-id="' + id + '"]');
  }

  function setStatus(node, value) {
    var v = value || { state: 'idle' };
    var badge = node.querySelector('.badge');
    if (!badge) return;
    badge.className = 'badge state-' + (v.state || 'idle');
    var txt = badge.querySelector('.txt');
    if (txt) txt.textContent = v.text || STATUS[v.state] || STATUS.idle;
  }

  function imageSrc(value) {
    if (!value || !value.url) return '';
    return '/media/proxy?url=' + encodeURIComponent(value.url);
  }

  function setImage(node, value) {
    var box = node.querySelector('.imgbox');
    if (!box) return;
    // Кнопка/ссылка «img-open» уже есть в разметке с самого начала — картинка
    // появляется внутри неё, поэтому клик и лайтбокс работают без перезагрузки.
    var host = box.querySelector('.img-open') || box;
    var img = box.querySelector('img');
    var ph = box.querySelector('.ph');
    var src = imageSrc(value);
    if (src) {
      box.classList.remove('img-missing');
      if (!img) {
        img = document.createElement('img');
        host.appendChild(img);
      }
      img.onerror = function () {
        box.classList.add('img-missing');
        img.remove();
      };
      img.src = src;
      if (ph) ph.remove();
      if (host.tagName === 'A') host.setAttribute('href', src);
      if (host.tagName === 'BUTTON' && host.hasAttribute('data-new-window')) {
        host.setAttribute('data-href', src);
      }
    } else {
      if (img) img.remove();
      box.classList.remove('img-missing');
      if (!box.querySelector('.ph')) {
        var empty = document.createElement('div');
        empty.className = 'ph';
        empty.textContent = 'картинки пока нет';
        host.appendChild(empty);
      }
    }
  }

  function setGallery(node, items) {
    var gal = node.querySelector('.gal');
    if (!gal) return;
    var list = items || [];
    gal.innerHTML = '';
    if (!list.length) {
      var empty = document.createElement('div');
      empty.className = 'empty';
      empty.textContent = gal.getAttribute('data-empty') || 'Пока пусто';
      gal.appendChild(empty);
      return;
    }
    list.forEach(function (item) {
      var src = item && item.url ? '/media/proxy?url=' + encodeURIComponent(item.url) : '';
      if (!src) return;
      var link = document.createElement('a');
      link.className = 'card';
      link.href = src;
      link.target = '_blank';
      link.rel = 'noopener';
      if (item.note) link.title = item.note;
      var img = document.createElement('img');
      img.onerror = function () {
        link.classList.add('img-missing');
        img.remove();
      };
      img.src = src;
      img.alt = item.note || '';
      link.appendChild(img);
      gal.appendChild(link);
    });
  }

  function apply(id, value) {
    var node = elById(id);
    if (!node) return;
    var kind = node.getAttribute('data-kind');
    if (kind === 'edit' || kind === 'memo') {
      var input = node.querySelector('input, textarea');
      if (input && input !== document.activeElement) input.value = value == null ? '' : value;
    } else if (kind === 'combo') {
      var select = node.querySelector('select');
      // пока человек выбирает — не перебиваем его выбор пришедшим состоянием
      if (select && select !== document.activeElement) select.value = value == null ? '' : value;
    } else if (kind === 'check') {
      var box = node.querySelector('input[type="checkbox"]');
      if (box) box.checked = !!value;
    } else if (kind === 'label') {
      var txt = node.querySelector('.txt');
      if (!txt) return;
      var text = value == null ? txt.getAttribute('data-text') || '' : String(value);
      var format = txt.getAttribute('data-format');
      txt.innerHTML =
        format === 'markdown' && window.PSMarkup
          ? window.PSMarkup.render(text)
          : window.PSMarkup
            ? window.PSMarkup.escape(text)
            : text;
    } else if (kind === 'status') {
      setStatus(node, value);
    } else if (kind === 'image') {
      setImage(node, value);
    } else if (kind === 'gallery') {
      setGallery(node, value);
    } else if (kind === 'list') {
      setList(node, value);
    } else if (kind === 'table') {
      setTable(node, value);
    } else if (kind === 'chart') {
      refreshElement(node);
    }
  }

  function setList(node, value) {    var list = node.querySelector('.items');
    if (!list) return;
    var items = Array.isArray(value) ? value : [];
    list.innerHTML = '';
    if (!items.length) {
      var empty = document.createElement('li');
      empty.className = 'empty';
      empty.textContent = list.getAttribute('data-empty') || 'Пока пусто';
      list.appendChild(empty);
      return;
    }
    items.forEach(function (text) {
      var li = document.createElement('li');
      li.textContent = text;
      list.appendChild(li);
    });
  }

  function tableNorm(value) {
    var data = value || {};
    var columns = Array.isArray(data.columns)
      ? data.columns
          .filter(function (column) {
            return column && typeof column.key === 'string';
          })
          .slice(0, 20)
          .map(function (column) {
            return {
              key: column.key,
              title: typeof column.title === 'string' ? column.title : column.key,
              align: column.align === 'right' || column.align === 'center' ? column.align : 'left',
              width: isFinite(Number(column.width)) && column.width ? Number(column.width) : 0,
              format: typeof column.format === 'string' ? column.format : ''
            };
          })
      : [];
    var rows = Array.isArray(data.rows)
      ? data.rows.filter(function (row) {
          return row && typeof row === 'object';
        }).slice(0, 500)
      : [];
    var total = isFinite(Number(data.total)) && data.total !== null && data.total !== '' ? Number(data.total) : null;
    return { columns: columns, rows: rows, total: total };
  }

  function tableCell(value, format) {
    if (value === null || value === undefined) return '';
    if (format === 'date') {
      var date = new Date(String(value));
      return isNaN(date.getTime()) ? String(value) : date.toLocaleDateString('ru-RU');
    }
    if (typeof value === 'boolean') return value ? 'да' : 'нет';
    return String(value).slice(0, 500);
  }

  /** Таблица: сортировка и фильтр на клиенте, данные — из значения элемента. */
  function tableRender(node) {
    var state = node._tbl;
    var wrap = node.querySelector('.table-wrap');
    if (!state || !wrap) return;
    var data = state.data;
    var esc = window.PSMarkup ? window.PSMarkup.escape : function (value) { return String(value); };

    if (!data.columns.length) {
      wrap.innerHTML = '<div class="tbl-empty">' + esc(wrap.getAttribute('data-empty') || 'Пока нет данных') + '</div>';
      return;
    }

    var rows = data.rows.slice();
    var filter = String(state.filter || '').trim().toLowerCase();
    if (filter) {
      rows = rows.filter(function (row) {
        return data.columns.some(function (column) {
          return tableCell(row[column.key], column.format).toLowerCase().indexOf(filter) >= 0;
        });
      });
    }
    if (state.sortKey) {
      var dir = state.sortDir === 'desc' ? -1 : 1;
      rows.sort(function (a, b) {
        var left = tableCell(a[state.sortKey], '');
        var right = tableCell(b[state.sortKey], '');
        var nl = parseFloat(left);
        var nr = parseFloat(right);
        if (!isNaN(nl) && !isNaN(nr)) return (nl - nr) * dir;
        return left.localeCompare(right, 'ru') * dir;
      });
    }

    var head = data.columns
      .map(function (column) {
        var arrow = state.sortKey === column.key ? (state.sortDir === 'desc' ? ' ▾' : ' ▴') : '';
        return (
          '<th data-key="' + esc(column.key) + '" class="ta-' + column.align + '"' +
          (column.width ? ' style="width:' + column.width + 'px"' : '') + '>' +
          esc(column.title || column.key) + arrow + '</th>'
        );
      })
      .join('');
    var body = rows
      .map(function (row) {
        return '<tr>' + data.columns.map(function (column) {
          return '<td class="ta-' + column.align + '">' + esc(tableCell(row[column.key], column.format)) + '</td>';
        }).join('') + '</tr>';
      })
      .join('');
    var foot = data.total !== null ? '<div class="tbl-foot">всего: ' + data.total + '</div>' : '';

    wrap.innerHTML =
      '<div class="tbl-filter"><input type="text" placeholder="фильтр по строкам" value="' + esc(state.filter || '') + '"></div>' +
      '<table class="tbl"><thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody></table>' + foot;

    var input = wrap.querySelector('input');
    if (input) {
      input.addEventListener('input', function () {
        state.filter = input.value;
        tableRender(node);
        var next = wrap.querySelector('input');
        if (next) {
          next.focus();
          next.setSelectionRange(next.value.length, next.value.length);
        }
      });
    }
    Array.prototype.forEach.call(wrap.querySelectorAll('th[data-key]'), function (th) {
      th.addEventListener('click', function () {
        var key = th.getAttribute('data-key');
        if (state.sortKey === key) state.sortDir = state.sortDir === 'desc' ? 'asc' : 'desc';
        else {
          state.sortKey = key;
          state.sortDir = 'asc';
        }
        tableRender(node);
      });
    });
  }

  function setTable(node, value) {
    node._tbl = { data: tableNorm(value), sortKey: '', sortDir: 'asc', filter: '' };
    tableRender(node);
  }

  /** Начальная отрисовка: сервер уже нарисовал таблицу, клиент добавляет сортировку и фильтр. */
  function initTables() {
    Array.prototype.forEach.call(document.querySelectorAll('.table-wrap'), function (wrap) {
      var script = wrap.querySelector('script.tbl-data');
      if (!script) return;
      var node = wrap.closest('.el');
      if (!node) return;
      try {
        node._tbl = { data: tableNorm(JSON.parse(script.textContent)), sortKey: '', sortDir: 'asc', filter: '' };
        tableRender(node);
      } catch (err) {
        /* битые данные не должны ломать страницу */
      }
    });
  }

  /** Схемы и диаграммы рисует сервер: по SSE просим свежую разметку элемента. */
  function refreshElement(node) {
    var id = node.getAttribute('data-id');
    if (!id) return;
    fetch('/api/v1/forms/' + PAGE + '/elements/' + encodeURIComponent(id) + '/html')
      .then(function (res) {
        return res.json();
      })
      .then(function (data) {
        if (data && typeof data.html === 'string') node.innerHTML = data.html;
      })
      .catch(function () {
        /* не обновилось — останется прежняя картинка */
      });
  }

  function post(path, body) {    return fetch('/api/v1/forms/' + PAGE + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body || {})
    });
  }

  function readValue(node) {
    var kind = node.getAttribute('data-kind');
    if (kind === 'edit' || kind === 'memo') {
      var input = node.querySelector('input, textarea');
      return input ? input.value : '';
    }
    if (kind === 'combo') {
      var select = node.querySelector('select');
      return select ? select.value : '';
    }
    if (kind === 'check') {
      var box = node.querySelector('input[type="checkbox"]');
      return box ? box.checked : false;
    }
    return undefined;
  }

  // Снимок формы на момент нажатия: change мог ещё не дойти до сервера,
  // а в Delphi обработчик видит форму целиком — здесь так же.
  function collectValues() {
    var values = {};
    Array.prototype.forEach.call(document.querySelectorAll('.el[data-kind]'), function (node) {
      var value = readValue(node);
      if (value !== undefined) values[node.getAttribute('data-id')] = value;
    });
    return values;
  }

  Array.prototype.forEach.call(document.querySelectorAll('.el[data-event]'), function (node) {
    var id = node.getAttribute('data-id');
    var event = node.getAttribute('data-event');
    var kind = node.getAttribute('data-kind');

    if (kind === 'button') {
      var btn = node.querySelector('button');
      if (!btn) return;
      btn.addEventListener('click', function () {
        btn.disabled = true;
        post('/events/' + id, { values: collectValues() })
          .then(function (res) {
            if (!res.ok) toast('Портал ответил ' + res.status, true);
          })
          .catch(function () {
            toast('Портал недоступен', true);
          })
          .then(function () {
            setTimeout(function () {
              btn.disabled = false;
            }, 1200);
          });
      });
      return;
    }

    node.addEventListener('change', function () {
      var body = { value: readValue(node) };
      post('/events/' + id, body).catch(function () {
        toast('Портал недоступен', true);
      });
    });
  });

  // Триггеры открытия: страницу открыли — сразу сообщаем бэкенду.
  Array.prototype.forEach.call(document.querySelectorAll('.el[data-onload]'), function (node) {
    var id = node.getAttribute('data-id');
    post('/events/' + id, { values: collectValues() }).catch(function () {
      toast('Портал недоступен', true);
    });
  });

  // Лайтбокс: картинка поверх страницы. Если включено «новое окно» —
  // клик по картинке внутри лайтбокса открывает её отдельным окном.
  var lightbox = null;

  function closeLightbox() {
    if (!lightbox) return;
    lightbox.remove();
    lightbox = null;
    document.body.style.overflow = '';
    document.removeEventListener('keydown', onLightboxKey);
  }

  function onLightboxKey(event) {
    if (event.key === 'Escape') closeLightbox();
  }

  function openLightbox(src, href) {
    closeLightbox();
    lightbox = document.createElement('div');
    lightbox.className = 'lightbox' + (href ? ' can-open' : '');

    var img = document.createElement('img');
    img.src = src;
    img.alt = '';
    if (href) {
      img.title = 'Открыть в новом окне';
      img.addEventListener('click', function (event) {
        event.stopPropagation();
        window.open(href, '_blank', 'noopener');
      });
    }

    var close = document.createElement('button');
    close.type = 'button';
    close.className = 'close';
    close.textContent = '×';
    close.setAttribute('aria-label', 'Закрыть');
    close.addEventListener('click', function (event) {
      event.stopPropagation();
      closeLightbox();
    });

    lightbox.appendChild(img);
    lightbox.appendChild(close);
    lightbox.addEventListener('click', closeLightbox);
    document.body.appendChild(lightbox);
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onLightboxKey);
  }

  Array.prototype.forEach.call(document.querySelectorAll('[data-zoom]'), function (button) {
    button.addEventListener('click', function () {
      var img = button.querySelector('img');
      if (img) openLightbox(img.src, button.getAttribute('data-href'));
    });
  });

  /** Бэкенд прислал, что скрыть и что сделать неактивным. */
  function applyUi(value) {
    var hidden = (value && value.hidden) || [];
    var disabled = (value && value.disabled) || [];
    Array.prototype.forEach.call(document.querySelectorAll('.el[data-id]'), function (node) {
      var id = node.getAttribute('data-id');
      node.classList.toggle('is-hidden', hidden.indexOf(id) >= 0);
      node.classList.toggle('is-disabled', disabled.indexOf(id) >= 0);
    });
  }

  /** Бэкенд прислал новый список вариантов — перестраиваем выпадающий список. */
  function applyOptions(value) {
    if (!value || !value.elementId) return;
    var node = elById(value.elementId);
    if (!node) return;
    var select = node.querySelector('select');
    if (!select) return;

    var list = Array.isArray(value.options) ? value.options : [];
    select.innerHTML = '';
    if (!list.length) {
      var empty = document.createElement('option');
      empty.value = '';
      empty.textContent = '— нет вариантов —';
      empty.disabled = true;
      empty.selected = true;
      select.appendChild(empty);
      return;
    }
    list.forEach(function (option) {
      var item = document.createElement('option');
      item.value = option;
      item.textContent = option;
      select.appendChild(item);
    });
    // выбор приходит отдельным сообщением; пока просто не оставляем пустоту
    if (list.indexOf(select.value) < 0) select.value = list[0];
  }

  // подсказка «?»: по клику открывается на телефоне, Esc и клик мимо закрывают
  function closeHints() {
    Array.prototype.forEach.call(document.querySelectorAll('.hint-wrap.is-open'), function (node) {
      node.classList.remove('is-open');
      var button = node.querySelector('.hint-mark');
      if (button) button.setAttribute('aria-expanded', 'false');
    });
  }

  document.addEventListener('click', function (event) {
    var mark = event.target.closest ? event.target.closest('.hint-mark') : null;
    if (mark) {
      var wrap = mark.parentElement;
      var opened = wrap.classList.toggle('is-open');
      mark.setAttribute('aria-expanded', opened ? 'true' : 'false');
      return;
    }
    closeHints();
  });

  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') closeHints();
  });

  initTables();

  if (window.EventSource) {
    var source = new EventSource('/api/v1/forms/' + PAGE + '/stream');
    source.onmessage = function (event) {
      try {
        var msg = JSON.parse(event.data);
        if (msg.id === '__ui') applyUi(msg.value);
        else if (msg.id === '__options') applyOptions(msg.value);
        else apply(msg.id, msg.value);
      } catch (err) {
        /* битое сообщение не должно ронять страницу */
      }
    };
  }
})();
