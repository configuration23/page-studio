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

  function setImage(node, value) {
    var box = node.querySelector('.imgbox');
    if (!box) return;
    var img = box.querySelector('img');
    var ph = box.querySelector('.ph');
    if (value && value.imageId) {
      if (!img) {
        img = document.createElement('img');
        box.appendChild(img);
      }
      img.src = '/media/' + value.imageId;
      if (ph) ph.remove();
    } else if (img) {
      img.remove();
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
      var link = document.createElement('a');
      link.className = 'card';
      link.href = '/media/' + item.imageId;
      link.target = '_blank';
      link.rel = 'noopener';
      if (item.note) link.title = item.note;
      var img = document.createElement('img');
      img.src = '/media/' + item.imageId;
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
    }
  }

  function setList(node, value) {
    var list = node.querySelector('.items');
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

  function post(path, body) {
    return fetch('/api/v1/forms/' + PAGE + path, {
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
