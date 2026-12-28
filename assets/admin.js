(function () {
  'use strict';

  var KINDS = [
    {
      kind: 'label',
      name: 'Текст',
      ic: 'T',
      props: ['text', 'size', 'send', 'align', 'format'],
      hint: 'текст или данные от бэкенда',
      detail: 'Блок текста: заголовок, пояснение, длинная инструкция. «Данные» — многострочное поле, переносы сохраняются, длинный текст прокручивается внутри блока. По умолчанию это просто надпись: метода у неё нет, бэкенд её не видит. Галочка «обмен» включает методы <страница>.<id> и <страница>.post_<id>: текст можно прочитать, прислать из бэкенда и он попадает в снимок формы при событиях. Пользователь текст не редактирует — для ввода есть «Абзац».'
    },
    {
      kind: 'edit',
      name: 'Строка',
      ic: 'Ab',
      props: ['placeholder', 'max', 'value'],
      hint: 'одна строка ввода',
      detail: 'Однострочное поле. Метод «<страница>.<id>» отдаёт введённый текст бэкенду, событие on_change срабатывает при уходе из поля, post_<id> записывает текст со стороны бэкенда. «Лимит» — сколько символов разрешено.'
    },
    {
      kind: 'memo',
      name: 'Абзац',
      ic: '¶',
      props: ['placeholder', 'max', 'value'],
      hint: 'многострочный текст',
      detail: 'Поле в несколько строк: промпты, сообщения, описания. Всё как у строки, но с переносами; лимит считается в символах.'
    },
    {
      kind: 'combo',
      name: 'Выбор',
      ic: '▾',
      props: ['options', 'value'],
      hint: 'выбор из вариантов',
      detail: 'Выпадающий список. «Варианты» — по одному в строке, это запасной список: при загрузке страницы бэкенд может прислать свой (метод post_options_<id>), и тогда показывается он. Бэкенд получает выбранную строку, а post_<id> устанавливает вариант из списка.'
    },
    {
      kind: 'check',
      name: 'Флажок',
      ic: '☑',
      props: [],
      hint: 'флажок да/нет',
      detail: 'Галочка: значение true или false. Годится для согласий и переключателей. Подпись — текст рядом с флажком, событие on_change уходит при переключении.'
    },
    {
      kind: 'button',
      name: 'Кнопка',
      ic: '⚡',
      props: ['primary'],
      hint: 'событие по клику',
      detail: 'Кнопка ничего не хранит. По клику она отправляет бэкенду событие on_<id> вместе со снимком всей формы. Результат появляется позже, через post_... других элементов — обычно статуса и картинки.'
    },
    {
      kind: 'image',
      name: 'Картинка',
      ic: '▣',
      props: ['preview', 'zoom', 'newWindow'],
      hint: 'одна картинка от бэкенда',
      detail: 'Место под одно изображение. Картинка живёт на бэкенде: он присылает адрес в запросе post_<id> — { "url": "http://…", "note": "…" }, note необязательна. Портал показывает её через свой прокси /media/proxy; хост должен быть в белом списке настроек. «Вписывать целиком» — показывать картинку без обрезки (по умолчанию); выключено — заполняет блок с обрезкой. «Увеличивать по клику» — открывает картинку поверх страницы в затемнённом слое. «Открывать в новом окне» — по клику открывается отдельным окном без интерфейса; если включены оба, окно открывается по клику по картинке внутри слоя.'
    },
    {
      kind: 'gallery',
      name: 'Галерея',
      ic: '▦',
      props: ['limit', 'empty'],
      hint: 'лента картинок страницы',
      detail: 'Лента картинок с бэкенда. Значение — массив { "url": "…", "note": "…" }, его можно записать тем же post_<id>, что и остальные значения. Когда бэкенд записывает картинку в элемент «Картинка», она сама добавляется в начало галереи. «Штук» — сколько последних показывать.'
    },
    {
      kind: 'list',
      name: 'Список',
      ic: '≡',
      props: ['empty'],
      hint: 'строки от бэкенда',
      detail: 'Список строк от бэкенда: шаги обработки, статусы, названия. В отличие от галереи это текст, а не картинки. Запись — post_<id> с массивом строк (до 100 штук), каждая до 300 символов. «Пусто» — что показать, пока данных нет.'
    },
    {
      kind: 'status',
      name: 'Статус',
      ic: '◉',
      props: [],
      hint: 'состояние обработки',
      detail: 'Бейдж состояния: ожидание, в очереди, рисует, готово, ошибка. Бэкенд пишет его запросом post_<id> с полями state и text. Страница обновляется сама, перезагружать не нужно.'
    },
    {
      kind: 'onload',
      name: 'Открытие',
      ic: '▶',
      props: [],
      hint: 'событие при открытии страницы',
      detail: 'Невидимый на странице триггер: как только посетитель открыл страницу, портал отправляет на выбранную цель событие on_open_<id> со снимком формы. Нужен для страниц-дашбордов: открыл — бэкенд сразу узнал и записал статусы. В дизайнере виден рамкой, на странице его нет.'
    },
    {
      kind: 'link',
      name: 'Ссылка',
      ic: '↗',
      props: ['label', 'href', 'newTab', 'primary'],
      hint: 'переход по адресу',
      detail: 'Кнопка-ссылка: ведёт на адрес в новой или текущей вкладке. Данных не хранит, событий не шлёт. Адрес — http(s):// или путь от корня, например /pages.'
    },
    {
      kind: 'hint',
      name: 'Подсказка',
      ic: '?',
      props: ['text', 'place', 'trigger'],
      hint: 'значок «?» с текстом',
      detail: 'Значок «?» в кружке: при наведении или клике показывает короткий текст — как заполнить поле, что означает кнопка. Данных не хранит и методов не имеет.'
    },
    {
      kind: 'table',
      name: 'Таблица',
      ic: '▦',
      props: ['empty'],
      hint: 'данные из БД',
      detail: 'Таблица: колонки и строки приходят от бэкенда значением {columns, rows, total}. Сортировка и фильтр работают в браузере, обновление — по SSE. Портал к базе не подключается: данные кладёт бэкенд.'
    },
    {
      kind: 'chart',
      name: 'Диаграмма',
      ic: '▭',
      props: ['empty'],
      hint: 'дорожная карта, Гант',
      detail: 'Дорожная карта: строки-потоки, полосы со сроками и процентом, вехи и линия «сегодня». Данные — значение {from, to, rows, milestones} от бэкенда; рисуется SVG, обновляется по SSE.'
    },
    {
      kind: 'spoiler',
      name: 'Спойлер',
      ic: '▸',
      props: ['text', 'format', 'open'],
      hint: 'свёрнутый текст',
      detail: 'Свёрнутый блок: строка-заголовок и текст, который раскрывается по клику. Вложенные элементы пока не поддерживаются — только текст (можно маркдаун).'
    }
  ];

  var EVENTS = {
    edit: ['on_change'],
    memo: ['on_change'],
    combo: ['on_change'],
    check: ['on_change'],
    button: ['on_click'],
    onload: ['on_open']
  };

  var VALUE_KINDS = ['edit', 'memo', 'combo', 'check', 'image', 'gallery', 'status'];
  var SNAP = 8;
  var MAGNET_PX = 6;
  var snapSettings = { enabled: true, edges: true, centers: true, canvas: true, resize: true };
  var guideV = null;
  var guideH = null;

  function loadSnapSettings() {
    try {
      var raw = localStorage.getItem('ps.snap');
      if (!raw) return;
      var saved = JSON.parse(raw);
      snapSettings.enabled = saved.enabled !== false;
      snapSettings.edges = saved.edges !== false;
      snapSettings.centers = saved.centers !== false;
      snapSettings.canvas = saved.canvas !== false;
      snapSettings.resize = saved.resize !== false;
    } catch (e) {
      /* localStorage может быть недоступен — остаются значения по умолчанию */
    }
  }

  function saveSnapSettings() {
    try {
      localStorage.setItem('ps.snap', JSON.stringify(snapSettings));
    } catch (e) {
      /* не критично */
    }
  }

  function syncSnapInputs() {
    $('#snap-enabled').checked = snapSettings.enabled;
    $('#snap-edges').checked = snapSettings.edges;
    $('#snap-centers').checked = snapSettings.centers;
    $('#snap-canvas').checked = snapSettings.canvas;
    $('#snap-resize').checked = snapSettings.resize;
  }

  function collectTargets(exclude) {
    var xs = [];
    var ys = [];
    var c = state.form.canvas;
    if (snapSettings.canvas) {
      xs.push(0, c.width / 2, c.width);
      ys.push(0);
      if (c.height) ys.push(c.height);
    }
    state.form.elements.forEach(function (other) {
      if (other === exclude || other.hidden) return;
      if (snapSettings.edges) {
        xs.push(other.x, other.x + other.w);
        ys.push(other.y, other.y + other.h);
      }
      if (snapSettings.centers) {
        xs.push(other.x + other.w / 2);
        ys.push(other.y + other.h / 2);
      }
    });
    return { xs: xs, ys: ys };
  }

  function nearest(value, candidates) {
    var best = null;
    for (var i = 0; i < candidates.length; i++) {
      var delta = candidates[i] - value;
      if (Math.abs(delta) <= MAGNET_PX && (best === null || Math.abs(delta) < Math.abs(best.delta))) {
        best = { delta: delta, at: candidates[i] };
      }
    }
    return best;
  }

  function magnetX(el, exclude) {
    if (!snapSettings.enabled || !state.form) return { delta: 0, guide: null };
    var targets = collectTargets(exclude).xs;
    var points = [el.x, el.x + el.w / 2, el.x + el.w];
    var best = null;
    points.forEach(function (point) {
      var hit = nearest(point, targets);
      if (hit && (!best || Math.abs(hit.delta) < Math.abs(best.delta))) {
        best = hit;
      }
    });
    return best ? { delta: best.delta, guide: best.at } : { delta: 0, guide: null };
  }

  function magnetY(el, exclude) {
    if (!snapSettings.enabled || !state.form) return { delta: 0, guide: null };
    var targets = collectTargets(exclude).ys;
    var points = [el.y, el.y + el.h / 2, el.y + el.h];
    var best = null;
    points.forEach(function (point) {
      var hit = nearest(point, targets);
      if (hit && (!best || Math.abs(hit.delta) < Math.abs(best.delta))) {
        best = hit;
      }
    });
    return best ? { delta: best.delta, guide: best.at } : { delta: 0, guide: null };
  }

  function ensureGuides() {
    if (guideV && guideH) return;
    guideV = document.createElement('div');
    guideV.className = 'guide v';
    guideH = document.createElement('div');
    guideH.className = 'guide h';
  }

  function showGuideX(x) {
    ensureGuides();
    if (x === null) {
      if (guideV.parentNode) guideV.remove();
      return;
    }
    guideV.style.left = Math.round(x) + 'px';
    if (!guideV.parentNode) canvas.appendChild(guideV);
  }

  function showGuideY(y) {
    ensureGuides();
    if (y === null) {
      if (guideH.parentNode) guideH.remove();
      return;
    }
    guideH.style.top = Math.round(y) + 'px';
    if (!guideH.parentNode) canvas.appendChild(guideH);
  }

  function hideGuides() {
    showGuideX(null);
    showGuideY(null);
  }

  var state = { slug: null, form: null, selected: null, selection: [], zoom: 1, dirty: false, dragging: false, hasDraft: false, targets: [], defaultPage: '', listView: 'cards', indexTitle: '', indexLead: '', staleMinutes: 30 };
  var history = [];
  var future = [];
  var HISTORY_LIMIT = 20;
  var armSnapshot = true;

  function snapshot() {
    if (!state.form) return;
    var json = JSON.stringify(state.form);
    if (history.length && history[history.length - 1] === json) return;
    history.push(json);
    if (history.length > HISTORY_LIMIT) history.shift();
    future.length = 0;
  }

  function undo() {
    if (!history.length) {
      setStatus('нечего отменять');
      return;
    }
    future.push(JSON.stringify(state.form));
    state.form = JSON.parse(history.pop());
    var exists = state.form.elements.some(function (el) { return el.id === state.selected; });
    if (!exists) {
      setSelection(state.form.elements.length ? [state.form.elements[0].id] : []);
    }
    renderAll();
    markDirty();
    setStatus('отменено');
  }

  function redo() {
    if (!future.length) {
      setStatus('нечего повторять');
      return;
    }
    history.push(JSON.stringify(state.form));
    state.form = JSON.parse(future.pop());
    var exists = state.form.elements.some(function (el) { return el.id === state.selected; });
    if (!exists) {
      setSelection(state.form.elements.length ? [state.form.elements[0].id] : []);
    }
    renderAll();
    markDirty();
    setStatus('повторено');
  }

  var $ = function (sel) { return document.querySelector(sel); };
  var select = $('#form-select');
  var status = $('#status');
  var saveBtn = $('#save');
  var publishBtn = $('#publish');
  var draftBadge = $('#draft-badge');
  var dirtyBadge = $('#dirty-badge');
  var openLink = $('#open');
  var previewLink = $('#preview');
  var canvas = $('#canvas');
  var palette = $('#palette');
  var inspector = $('#inspector');

  function snap(value) {
    return Math.round(value / SNAP) * SNAP;
  }

  var statusTimer = null;

  /** Мигающие сообщения гаснут сами; ошибки остаются, пока не случится что-то новое. */
  function setStatus(text, kind) {
    status.textContent = text;
    status.className = kind || '';
    if (statusTimer) {
      clearTimeout(statusTimer);
      statusTimer = null;
    }
    if (text && kind !== 'err') {
      statusTimer = setTimeout(function () {
        status.textContent = '';
        status.className = '';
      }, 6000);
    }
  }

  function api(path, options) {
    return fetch(path, options).then(function (res) {
      var type = res.headers.get('content-type') || '';
      var body = type.indexOf('json') >= 0 ? res.json() : res.text();
      return body.then(function (data) {
        if (!res.ok) {
          var message = data && data.error ? data.error : 'HTTP ' + res.status;
          if (data && data.issues) message += ': ' + data.issues.join('; ');
          throw new Error(message);
        }
        return data;
      });
    });
  }

  function markDirty() {
    state.dirty = true;
    syncDirty();
  }

  /** Время последнего сохранения/публикации — вместо повторения «не сохранено». */
  function renderSavedAt() {
    var node = $('#saved-at');
    if (!node) return;
    if (!state.savedAt) {
      node.textContent = '—';
      return;
    }
    var date = new Date(state.savedAt);
    node.textContent = Number.isNaN(date.getTime())
      ? '—'
      : 'сохранено ' + date.toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  }

  function noteSaved() {
    state.savedAt = new Date().toISOString();
    try {
      localStorage.setItem('ps.saved.' + state.slug, state.savedAt);
    } catch (err) {
      /* приватный режим — просто не запомним */
    }
    renderSavedAt();
  }

  /** Заметная пометка «не сохранено» рядом со статусом. */
  function syncDirty() {
    if (dirtyBadge) dirtyBadge.hidden = !state.dirty;
  }

  function syncDraft() {
    draftBadge.hidden = !state.hasDraft;
  }

  function syncOption() {
    var option = select.querySelector('option[value="' + state.slug + '"]');
    if (option && state.form) option.textContent = state.form.title + ' (' + state.slug + ')';
  }

  function selectionIds() {
    var ids = (state.selection || []).filter(function (id) {
      return state.form && state.form.elements.some(function (el) { return el.id === id; });
    });
    if (!ids.length && state.selected) ids = [state.selected];
    return ids;
  }

  function setSelection(ids) {
    var unique = [];
    (ids || []).forEach(function (id) {
      if (id && unique.indexOf(id) < 0) unique.push(id);
    });
    state.selection = unique;
    state.selected = unique.length ? unique[0] : null;
    renderSelection();
    renderInspector();
  }

  function isSelected(id) {
    return selectionIds().indexOf(id) >= 0;
  }

  function elementById(id) {
    if (!state.form) return null;
    for (var i = 0; i < state.form.elements.length; i += 1) {
      if (state.form.elements[i].id === id) return state.form.elements[i];
    }
    return null;
  }

  function selected() {
    if (!state.form || !state.selected) return null;    for (var i = 0; i < state.form.elements.length; i++) {
      if (state.form.elements[i].id === state.selected) return state.form.elements[i];
    }
    return null;
  }

  // --- загрузка списка страниц -------------------------------------------------

  /** Какую страницу открыть: ?page=… из ссылки, иначе последнюю редактированную. */
  function requestedSlug() {
    try {
      var fromUrl = new URLSearchParams(window.location.search).get('page');
      if (fromUrl) return fromUrl;
    } catch (err) {
      /* старый браузер — обойдёмся без параметра */
    }
    try {
      return localStorage.getItem('ps.page');
    } catch (err) {
      return null;
    }
  }

  function rememberPage(slug) {
    try {
      localStorage.setItem('ps.page', slug);
    } catch (err) {
      /* приватный режим — не беда */
    }
    try {
      window.history.replaceState(null, '', '/admin?page=' + encodeURIComponent(slug));
    } catch (err) {
      /* без истории тоже проживём */
    }
  }

  function loadForms() {
    return api('/api/v1/admin/forms').then(function (data) {
      state.forms = data.forms;
      select.innerHTML = '';
      data.forms.forEach(function (item) {
        var option = document.createElement('option');
        option.value = item.slug;
        option.textContent = item.title + ' (' + item.slug + ')';
        select.appendChild(option);
      });
      var wanted = requestedSlug() || state.slug || data.forms[0].slug;
      if (!data.forms.some(function (f) { return f.slug === wanted; })) wanted = data.forms[0].slug;
      select.value = wanted;
      return loadForm(wanted);
    });
  }

  /** Автомасштаб: вписываем канвас в окно, но не мельче 50 % — дальше прокрутка. */
  function autoZoom() {
    if (!state.form) return;
    var stage = $('#stage');
    if (!stage) return;
    var available = stage.clientWidth - 56;
    var fit = available / state.form.canvas.width;
    var zoom = Math.max(0.5, Math.min(1, fit));
    state.manualZoom = false;
    setZoom(Math.floor(zoom * 10) / 10);
  }

  /** Плашка «страница-ссылка» над канвасом. */
  function updateLinkNote() {
    var note = $('#page-link-note');
    if (!note) return;
    var link = state.form && state.form.link;
    note.classList.toggle('is-empty', !link);
    note.textContent = link ? 'Страница работает как редирект: /p/' + state.slug + ' → ' + link : '';
  }

  /** Адрес страницы по цепочке родителей; методы и slug не меняются. */
  function pagePath(slug) {
    var parents = {};
    (state.forms || []).forEach(function (item) {
      parents[item.slug] = item.parent;
    });
    if (state.form && state.form.slug === slug) parents[slug] = state.form.parent;

    var parts = [slug];
    var seen = {};
    seen[slug] = true;
    var current = parents[slug];
    while (current && !seen[current]) {
      seen[current] = true;
      parts.unshift(current);
      current = parents[current];
    }
    return '/p/' + parts.join('/');
  }

  function isDescendant(candidate, slug, parents) {
    var seen = {};
    var current = parents[candidate];
    while (current) {
      if (current === slug) return true;
      if (seen[current]) break;
      seen[current] = true;
      current = parents[current];
    }
    return false;
  }

  function fillParentOptions() {
    var selectEl = $('#page-parent');
    if (!selectEl) return;
    var parents = {};
    (state.forms || []).forEach(function (item) {
      parents[item.slug] = item.parent;
    });
    if (state.form) parents[state.form.slug] = state.form.parent;

    selectEl.innerHTML = '<option value="">— корень —</option>';
    (state.forms || []).forEach(function (item) {
      if (!state.form || item.slug === state.form.slug) return;
      if (isDescendant(item.slug, state.form.slug, parents)) return;
      var option = document.createElement('option');
      option.value = item.slug;
      option.textContent = item.title + ' (' + item.slug + ')';
      selectEl.appendChild(option);
    });
    selectEl.value = (state.form && state.form.parent) || '';
  }

  function loadForm(slug) {
    return api('/api/v1/admin/forms/' + slug).then(function (data) {
      state.slug = slug;
      rememberPage(slug);
      state.form = data.form;
      state.selection = data.form.elements.length ? [data.form.elements[0].id] : [];
      state.selected = data.form.elements.length ? data.form.elements[0].id : null;
      state.savedAt = null;
      try {
        state.savedAt = localStorage.getItem('ps.saved.' + slug) || null;
      } catch (err) {
        /* приватный режим */
      }
      renderSavedAt();
      state.dirty = false;
      syncDirty();
      state.hasDraft = Boolean(data.hasDraft);
      history.length = 0;
      future.length = 0;
      openLink.href = pagePath(slug);
      previewLink.href = pagePath(slug) + '?draft=1';
      renderAll();
      syncDraft();
      updateLinkNote();
      setStatus('');
      var savedZoom = readZoomCookie();
      if (savedZoom !== null) {
        state.manualZoom = true;
        setZoom(savedZoom);
      } else {
        autoZoom();
      }
    });
  }

  // --- палитра ----------------------------------------------------------------

  function renderPalette() {
    palette.innerHTML = KINDS.map(function (item) {
      return (
        '<button data-kind="' + item.kind + '" title="' + escapeHtml(item.hint) + '"><span class="ic">' + item.ic + '</span>' +
        '<span>' + item.name + '<span class="hint">' + escapeHtml(item.hint) + '</span></span></button>'
      );
    }).join('');
  }

  // --- канвас -----------------------------------------------------------------

  function preview(el) {
    var p = el.props || {};
    var label = el.label ? '<div class="cap">' + escapeHtml(el.label) + '</div>' : '';
    switch (el.kind) {
      case 'label':
        return (
          '<div class="box" style="text-align:' + (p.align || 'left') + '">' +
          escapeHtml(p.text || el.label || 'Текст') +
          '</div>'
        );
      case 'edit':
        return label + '<div class="box">' + escapeHtml(p.placeholder || 'строка ввода') + '</div>';
      case 'memo':
        return label + '<div class="box">' + escapeHtml(p.placeholder || 'многострочный текст') + '</div>';
      case 'combo':
        return label + '<div class="box">▾ ' + escapeHtml((p.options || [])[0] || 'варианты') + '</div>';
      case 'check':
        return '<div class="box">☑ ' + escapeHtml(el.label || 'флажок') + '</div>';
      case 'button':
        return '<div class="box btnbox">' + escapeHtml(el.label || 'Кнопка') + '</div>';
      case 'image':
        return label + '<div class="box">картинка</div>';
      case 'gallery':
        return label + '<div class="box galbox"><i></i><i></i><i></i></div>';
      case 'list':
        return label + '<div class="box" style="display:block;text-align:left">• строка<br>• строка<br>• строка</div>';
      case 'status':
        return '<div class="box badgebox">◉ статус</div>';
      case 'onload':
        return '<div class="box" style="border-style:dashed;background:transparent">▶ при открытии</div>';
      default:
        return '<div class="box">' + el.kind + '</div>';
    }
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /** Высота канваса по содержимому: тянем элемент вниз — страница растёт. */
  function fitCanvas() {
    if (!state.form) return;
    var bottom = 320;
    state.form.elements.forEach(function (el) {
      bottom = Math.max(bottom, el.y + el.h);
    });
    var fixed = state.form.canvas.height;
    canvas.style.height = (fixed || bottom + (state.canvasPadCells ?? 2) * 8) + 'px';
    // если элемент вылез за заданную высоту — подсвечиваем поле
    canvas.classList.toggle('overflow', Boolean(fixed) && bottom > fixed);
  }

  function renderCanvas() {
    if (!state.form) return;
    canvas.style.width = state.form.canvas.width + 'px';
    fitCanvas();
    canvas.innerHTML = '';
    state.form.elements.forEach(function (el) {
      var node = document.createElement('div');
      var corners = el.props.corners || (el.props.rounded ? 'round' : 'auto');
      node.className =
        'el' +
        (isSelected(el.id) ? ' sel' : '') +
        (el.hidden ? ' is-hidden-designer' : '') +
        (el.disabled ? ' is-disabled' : '') +
        (corners === 'round' ? ' el-corners-round' : '') +
        (corners === 'square' ? ' el-corners-square' : '');
      node.dataset.id = el.id;
      var design = '';
      if (el.props.bg) design += 'background:' + el.props.bg + ';';
      if (el.props.border) {
        design += 'border:1px solid ' + (el.props.borderColor || '#d7dde5') + ';box-sizing:border-box;padding:8px;';
      }
      if (el.props.align) design += 'text-align:' + el.props.align + ';';
      node.style.cssText =
        'left:' + el.x + 'px;top:' + el.y + 'px;width:' + el.w + 'px;height:' + el.h + 'px;' + design;
      node.innerHTML = preview(el) + '<i class="handle" title="потянуть за угол"></i>';
      bindDrag(node, el);
      bindResize(node.querySelector('.handle'), node, el);
      canvas.appendChild(node);
    });
  }

  function bindDrag(node, el) {
    node.addEventListener('pointerdown', function (event) {
      if (event.target.classList.contains('handle')) return;
      event.preventDefault();

      // Shift+клик или Ctrl+клик — добавить или убрать из выделения, без перетаскивания
      if (event.shiftKey || event.ctrlKey || event.metaKey) {
        var ids = selectionIds().slice();
        var at = ids.indexOf(el.id);
        if (at >= 0) ids.splice(at, 1);
        else ids.push(el.id);
        setSelection(ids);
        return;
      }

      if (selectionIds().indexOf(el.id) < 0) {
        setSelection([el.id]);
      } else {
        // уже выделен: показываем его свойства, выделение группы не рушим
        state.selected = el.id;
        renderInspector();
      }
      snapshot();

      var startX = event.clientX;
      var startY = event.clientY;
      var zoom = state.zoom || 1;
      var moved = false;
      state.dragging = true;
      node.setPointerCapture(event.pointerId);

      var startPositions = selectionIds().map(function (id) {
        var item = elementById(id);
        return { el: item, x: item.x, y: item.y };
      });
      var primary = startPositions.filter(function (item) { return item.el.id === el.id; })[0];
      var originX = primary ? primary.x : el.x;
      var originY = primary ? primary.y : el.y;

      function move(moveEvent) {
        var dx = (moveEvent.clientX - startX) / zoom;
        var dy = (moveEvent.clientY - startY) / zoom;
        if (Math.abs(dx) > 1 || Math.abs(dy) > 1) moved = true;
        var maxX = state.form.canvas.width - el.w;
        el.x = Math.max(0, Math.min(maxX, snap(originX + dx)));
        el.y = Math.max(0, snap(originY + dy));

        var mx = magnetX(el, el);
        if (mx.delta) el.x = Math.max(0, Math.min(maxX, el.x + Math.round(mx.delta)));
        var my = magnetY(el, el);
        if (my.delta) el.y = Math.max(0, el.y + Math.round(my.delta));

        // остальные выделенные едут тем же смещением
        var shiftX = el.x - originX;
        var shiftY = el.y - originY;
        startPositions.forEach(function (item) {
          if (item.el.id === el.id) return;
          item.el.x = Math.max(0, Math.min(state.form.canvas.width - item.el.w, item.x + shiftX));
          item.el.y = Math.max(0, item.y + shiftY);
        });

        node.style.left = el.x + 'px';
        node.style.top = el.y + 'px';
        startPositions.forEach(function (item) {
          if (item.el.id === el.id) return;
          var sibling = canvas.querySelector('.el[data-id="' + item.el.id + '"]');
          if (sibling) {
            sibling.style.left = item.el.x + 'px';
            sibling.style.top = item.el.y + 'px';
          }
        });
        showGuideX(mx.guide);
        showGuideY(my.guide);
        updateRectInputs(el);
        fitCanvas();
      }

      function up() {
        state.dragging = false;
        hideGuides();
        node.removeEventListener('pointermove', move);
        node.removeEventListener('pointerup', up);
        node.removeEventListener('pointercancel', up);
        if (moved) markDirty();
        else history.pop();
        fitCanvas();
      }

      node.addEventListener('pointermove', move);
      node.addEventListener('pointerup', up);
      node.addEventListener('pointercancel', up);
    });
  }

  function bindResize(handle, node, el) {
    handle.addEventListener('pointerdown', function (event) {
      event.preventDefault();
      event.stopPropagation();
      snapshot();
      var startX = event.clientX;
      var startY = event.clientY;
      var originW = el.w;
      var originH = el.h;
      var moved = false;
      state.dragging = true;
      handle.setPointerCapture(event.pointerId);

      function move(moveEvent) {
        var dx = (moveEvent.clientX - startX) / (state.zoom || 1);
        var dy = (moveEvent.clientY - startY) / (state.zoom || 1);
        if (Math.abs(dx) > 1 || Math.abs(dy) > 1) moved = true;
        var maxW = state.form.canvas.width - el.x;
        var min = minSize(el);
        el.w = Math.max(min.w, Math.min(maxW, snap(originW + dx)));
        el.h = Math.max(min.h, snap(originH + dy));

        // тянем правый/нижний край — он тоже магнитится к целям
        if (snapSettings.enabled && snapSettings.resize) {
          var targets = collectTargets(el);
          var hitX = nearest(el.x + el.w, targets.xs);
          if (hitX) el.w = Math.max(min.w, Math.min(maxW, el.w + Math.round(hitX.delta)));
          var hitY = nearest(el.y + el.h, targets.ys);
          if (hitY) el.h = Math.max(min.h, el.h + Math.round(hitY.delta));
        }

        node.style.width = el.w + 'px';
        node.style.height = el.h + 'px';
        showGuideX(null);
        showGuideY(null);
        updateRectInputs(el);
        fitCanvas();
      }

      function up() {
        state.dragging = false;
        handle.removeEventListener('pointermove', move);
        handle.removeEventListener('pointerup', up);
        handle.removeEventListener('pointercancel', up);
        if (moved) markDirty();
        else history.pop();
        fitCanvas();
      }

      handle.addEventListener('pointermove', move);
      handle.addEventListener('pointerup', up);
      handle.addEventListener('pointercancel', up);
    });
  }

  function renderSelection() {
    Array.prototype.forEach.call(canvas.children, function (node) {
      node.classList.toggle('sel', isSelected(node.dataset.id));
    });
    updateAlignBar();
  }

  function renderAll() {
    renderCanvas();
    renderInspector();
  }

  // --- добавление и удаление ---------------------------------------------------

  function nextId(kind) {
    var taken = {};
    state.form.elements.forEach(function (el) { taken[el.id] = true; });
    Object.keys(state.form.aliases || {}).forEach(function (from) { taken[from] = true; });
    if (!taken[kind]) return kind;
    var n = 2;
    while (taken[kind + n]) n++;
    return kind + n;
  }

  function defaultProps(kind) {
    if (kind === 'label') return { text: 'Заголовок', size: 'l' };
    if (kind === 'edit' || kind === 'memo') return { placeholder: '', max: 800 };
    if (kind === 'combo') return { options: ['Вариант 1', 'Вариант 2'] };
    if (kind === 'button') return { primary: true };
    if (kind === 'gallery') return { limit: 12, empty: 'Пока пусто' };
    if (kind === 'list') return { empty: 'Пока пусто' };
    return {};
  }

  // Минимальный размер элемента: подпись (если есть) плюс сам контрол.
  // Меньше делать нельзя — иначе текст не помещается и «пропадает».
  function minSize(el) {
    var cap = el.label ? 22 : 0;
    switch (el.kind) {
      case 'label':
        return { w: 40, h: 24 };
      case 'edit':
      case 'memo':
        return { w: 120, h: cap + 34 };
      case 'combo':
        return { w: 140, h: cap + 34 };
      case 'check':
        return { w: 140, h: 32 };
      case 'button':
        return { w: 90, h: 40 };
      case 'image':
        return { w: 80, h: cap + 80 };
      case 'gallery':
        return { w: 140, h: cap + 80 };
      case 'list':
        return { w: 140, h: cap + 60 };
      case 'status':
        return { w: 110, h: 32 };
      case 'onload':
        return { w: 160, h: 32 };
      default:
        return { w: 64, h: 24 };
    }
  }

  function defaultSize(kind) {
    if (kind === 'button') return { w: 200, h: 48 };
    if (kind === 'image') return { w: 320, h: 320 };
    if (kind === 'gallery') return { w: 360, h: 320 };
    if (kind === 'list') return { w: 360, h: 200 };
    if (kind === 'label') return { w: 400, h: 48 };
    if (kind === 'status') return { w: 220, h: 32 };
    if (kind === 'check') return { w: 240, h: 32 };
    if (kind === 'onload') return { w: 220, h: 40 };
    return { w: 320, h: 40 };
  }

  function addElement(kind) {
    if (!state.form) return;
    snapshot();
    var size = defaultSize(kind);
    var bottom = 16;
    state.form.elements.forEach(function (el) { bottom = Math.max(bottom, el.y + el.h); });
    var y = Math.min(bottom + 12, 4000 - size.h);
    var id = nextId(kind);
    var el = {
      id: id,
      kind: kind,
      x: 40,
      y: y,
      w: size.w,
      h: size.h,
      label: kind === 'label' || kind === 'onload' ? '' : KINDS.filter(function (k) { return k.kind === kind; })[0].name,
      hidden: false,
      props: defaultProps(kind)
    };
    if (kind === 'button') el.label = 'Кнопка';
    if (kind === 'status') el.label = '';
    if (kind === 'image') el.label = 'Картинка';
    if (kind === 'gallery') el.label = 'Галерея';
    state.form.elements.push(el);
    state.selected = id;
    renderCanvas();
    renderInspector();
    markDirty();
    setStatus('добавлен элемент «' + id + '» · метод ' + state.slug + '.' + id);
  }

  function updateAlignBar() {
    var bar = $('#align-bar');
    if (!bar) return;
    var count = selectionIds().length;
    bar.hidden = count < 2;
    var label = $('#align-count');
    if (label) label.textContent = count ? count + ' выделено' : '';
  }

  function duplicateSelection() {
    var ids = selectionIds();
    if (!ids.length) return;
    snapshot();
    var created = [];
    ids.forEach(function (id) {
      var source = elementById(id);
      if (!source) return;
      var copy = JSON.parse(JSON.stringify(source));
      var base = id + '_copy';
      var next = base;
      var n = 2;
      while (elementById(next)) {
        next = base + n;
        n += 1;
      }
      if (next.length > 31) next = next.slice(0, 31);
      while (elementById(next)) next = next.slice(0, 30) + n++;
      copy.id = next;
      copy.x = Math.max(0, Math.min(state.form.canvas.width - copy.w, copy.x + 10));
      copy.y = copy.y + 10;
      state.form.elements.push(copy);
      created.push(next);
    });
    setSelection(created);
    renderCanvas();
    renderInspector();
    markDirty();
    setStatus(created.length ? 'скопировано: ' + created.join(', ') : 'нечего копировать');
  }

  function alignSelection(mode) {
    var ids = selectionIds();
    if (ids.length < 2) return;
    var items = ids.map(elementById).filter(Boolean);
    snapshot();
    var minX = Math.min.apply(null, items.map(function (item) { return item.x; }));
    var maxX = Math.max.apply(null, items.map(function (item) { return item.x + item.w; }));
    var minY = Math.min.apply(null, items.map(function (item) { return item.y; }));
    var maxY = Math.max.apply(null, items.map(function (item) { return item.y + item.h; }));
    var midX = Math.round(items.reduce(function (sum, item) { return sum + item.x + item.w / 2; }, 0) / items.length);
    var midY = Math.round(items.reduce(function (sum, item) { return sum + item.y + item.h / 2; }, 0) / items.length);

    items.forEach(function (item) {
      if (mode === 'left') item.x = minX;
      else if (mode === 'right') item.x = Math.max(0, maxX - item.w);
      else if (mode === 'center') item.x = Math.max(0, Math.min(state.form.canvas.width - item.w, midX - Math.round(item.w / 2)));
      else if (mode === 'top') item.y = minY;
      else if (mode === 'bottom') item.y = Math.max(0, maxY - item.h);
      else if (mode === 'middle') item.y = Math.max(0, midY - Math.round(item.h / 2));
    });
    renderCanvas();
    markDirty();
    var names = { left: 'левому краю', right: 'правому краю', center: 'центру', top: 'верху', bottom: 'низу', middle: 'середине' };
    setStatus('выровнено по ' + (names[mode] || mode));
  }

  function readZoomCookie() {
    var match = document.cookie.match(/(?:^|;\s*)ps_zoom=([^;]+)/);
    var value = match ? parseFloat(match[1]) : NaN;
    return value >= 0.5 && value <= 1.5 ? Math.round(value * 10) / 10 : null;
  }

  function writeZoomCookie(value) {
    document.cookie = 'ps_zoom=' + value + '; path=/; max-age=31536000; SameSite=Lax';
  }

  function setZoom(value, manual) {
    var zoom = Math.min(1.5, Math.max(0.5, Math.round(value * 10) / 10));
    state.zoom = zoom;
    if (manual) {
      state.manualZoom = true;
      writeZoomCookie(zoom);
    }
    // zoom меняет и вид, и место в раскладке — тогда не появляется лишняя прокрутка
    canvas.style.zoom = String(zoom);
    var label = $('#zoom-value');
    if (label) label.textContent = Math.round(zoom * 100) + '%';
  }

  function removeSelected() {
    var ids = selectionIds();
    if (!ids.length) return;
    snapshot();
    state.form.elements = state.form.elements.filter(function (item) {
      return ids.indexOf(item.id) < 0;
    });
    setSelection(state.form.elements.length ? [state.form.elements[0].id] : []);
    renderCanvas();
    renderInspector();
    markDirty();
  }

  // --- инспектор ---------------------------------------------------------------

  function aliasesOf(id) {
    var aliases = state.form.aliases || {};
    return Object.keys(aliases).filter(function (from) {
      return aliases[from] === id;
    });
  }

  function methodsFor(el) {
    var list = [];
    var base = state.slug + '.' + el.id;
    var sends =
      VALUE_KINDS.indexOf(el.kind) >= 0 || (el.kind === 'label' && el.props && el.props.send === true);
    if (sends) {
      list.push({ name: base, kind: 'get', title: 'прочитать' });
      list.push({ name: state.slug + '.post_' + el.id, kind: 'post', title: 'записать' });
    }
    (EVENTS[el.kind] || []).forEach(function (event) {
      list.push({ name: state.slug + '.' + event + '_' + el.id, kind: 'event', title: 'событие' });
    });
    if (el.kind === 'combo') {
      list.push({ name: state.slug + '.options_' + el.id, kind: 'get', title: 'прочитать варианты' });
      list.push({ name: state.slug + '.post_options_' + el.id, kind: 'post', title: 'записать варианты' });
    }
    return list;
  }

  function row(label, input) {
    return '<div class="row"><label>' + label + '</label>' + input + '</div>';
  }

  function textInput(prop, value, placeholder) {
    return '<input type="text" data-prop="' + prop + '" value="' + escapeHtml(value == null ? '' : value) + '" placeholder="' + escapeHtml(placeholder || '') + '">';
  }

  function numberInput(prop, value) {
    return '<input type="number" data-prop="' + prop + '" value="' + (value == null ? 0 : value) + '" min="0" step="8">';
  }

  function renderInspector() {
    var el = selected();
    if (!el) {
      inspector.innerHTML = '<h3>Инспектор</h3><div class="empty">Выбери элемент на канвасе или добавь из палитры.</div>';
      return;
    }

    var html = '<h3>Элемент</h3>';
    var info = KINDS.filter(function (k) { return k.kind === el.kind; })[0];
    html += row('id', '<input type="text" data-prop="id" value="' + escapeHtml(el.id) + '" title="имя элемента = имя метода; переименование меняет контракт с бэкендом">');
    html += '<div class="muted" style="padding:0 14px 8px">метод: ' + escapeHtml(state.slug) + '.<b>' + escapeHtml(el.id) + '</b></div>';
    html += row('вид', '<input type="text" value="' + escapeHtml(info.name) + '" disabled>');

    if (EVENTS[el.kind]) {
      var options = ['<option value="">— не отправлять —</option>']
        .concat(
          state.targets.map(function (name) {
            return (
              '<option value="' + escapeHtml(name) + '"' +
              (el.target === name ? ' selected' : '') + '>' + escapeHtml(name) + '</option>'
            );
          })
        )
        .join('');
      html += row('куда', '<select data-target="1">' + options + '</select>');
      if (el.target && state.targets.indexOf(el.target) === -1) {
        html += '<div class="muted" style="padding:0 14px 8px;color:#f0c05a">цели «' + escapeHtml(el.target) + '» нет — события не уйдут</div>';
      }
    }
    // у «Текста» текст задаётся в «данных», отдельная подпись только путала бы
    if (el.kind !== 'status' && el.kind !== 'label') html += row('подпись', textInput('label', el.label));
    html += '<div class="row pair"><label>прямоуг.</label>' + numberInput('x', el.x) + numberInput('y', el.y) + '</div>';
    html += '<div class="row pair"><label>размер</label>' + numberInput('w', el.w) + numberInput('h', el.h) + '</div>';

    var props = KINDS.filter(function (k) { return k.kind === el.kind; })[0].props;
    if (props.length) {
      html += '<h3>Свойства</h3>';
      if (props.indexOf('text') >= 0) {
        html +=
          '<div class="row"><label>данные</label><textarea data-prop="p:text" rows="6" placeholder="текст, можно много строк">' +
          escapeHtml(el.props.text || '') +
          '</textarea></div>';
      }
      if (props.indexOf('send') >= 0) {
        html += row(
          'обмен',
          '<label class="inline"><input type="checkbox" data-prop="p:send"' +
            (el.props.send ? ' checked' : '') +
            '> отдавать текст бэкенду</label>'
        );
      }
      if (props.indexOf('format') >= 0) {
        html += row(
          'формат',
          '<select data-prop="p:format">' +
            [
              ['text', 'обычный текст'],
              ['markdown', 'маркдаун'],
            ]
              .map(function (pair) {
                return '<option value="' + pair[0] + '"' + ((el.props.format || 'text') === pair[0] ? ' selected' : '') + '>' + pair[1] + '</option>';
              })
              .join('') +
            '</select>'
        );
      }
      if (props.indexOf('size') >= 0) {
        html += row(
          'кегль',
          '<select data-prop="p:size">' +
            ['s', 'm', 'l', 'xl'].map(function (size) {
              return '<option value="' + size + '"' + (el.props.size === size ? ' selected' : '') + '>' + size + '</option>';
            }).join('') +
          '</select>'
        );
      }
      if (props.indexOf('placeholder') >= 0) html += row('подсказка', textInput('p:placeholder', el.props.placeholder, 'серый текст в поле'));
      if (props.indexOf('value') >= 0) {
        var valueOptions = el.kind === 'combo' ? el.props.options || [] : [];
        if (valueOptions.length) {
          // у выбора значение по умолчанию — только из вариантов
          var currentValue = el.props.value;
          var known = valueOptions.indexOf(currentValue) >= 0;
          html += row(
            'значение',
            '<select data-prop="p:value">' +
              (known ? '' : '<option value="" selected disabled>— не из списка —</option>') +
              valueOptions
                .map(function (option) {
                  return '<option value="' + escapeHtml(option) + '"' + (option === currentValue ? ' selected' : '') + '>' + escapeHtml(option) + '</option>';
                })
                .join('') +
              '</select>'
          );
        } else {
          html += row('значение', textInput('p:value', el.props.value, 'по умолчанию'));
        }
      }
      if (props.indexOf('max') >= 0) html += row('лимит', numberInput('p:max', el.props.max));
      if (props.indexOf('options') >= 0) {
        var optionsValue = (el.props.options || []).join('\n');
        html += '<div class="row"><label>варианты</label><textarea data-prop="p:options" placeholder="по одному в строке">' + escapeHtml(optionsValue) + '</textarea></div>';
      }
      if (props.indexOf('primary') >= 0) {
        html += row('главная', '<input type="checkbox" data-prop="p:primary"' + (el.props.primary !== false ? ' checked' : '') + '>');
      }
      if (props.indexOf('href') >= 0) {
        html += row('адрес', textInput('p:href', el.props.href, 'https://… или /pages'));
        html += row('новая вкладка', '<input type="checkbox" data-prop="p:newTab"' + (el.props.newTab !== false ? ' checked' : '') + '>');
      }
      if (props.indexOf('place') >= 0) {
        html += row('положение',
          '<select data-prop="p:place">' +
            ['top', 'right', 'bottom', 'left'].map(function (value) {
              var titles = { top: 'сверху', right: 'справа', bottom: 'снизу', left: 'слева' };
              return '<option value="' + value + '"' + ((el.props.place || 'top') === value ? ' selected' : '') + '>' + titles[value] + '</option>';
            }).join('') +
          '</select>');
      }
      if (props.indexOf('trigger') >= 0) {
        html += row('показ',
          '<select data-prop="p:trigger">' +
            ['hover', 'click'].map(function (value) {
              return '<option value="' + value + '"' + ((el.props.trigger || 'hover') === value ? ' selected' : '') + '>' + (value === 'hover' ? 'при наведении' : 'по клику') + '</option>';
            }).join('') +
          '</select>');
      }
      if (props.indexOf('open') >= 0) {
        html += row('раскрыт', '<input type="checkbox" data-prop="p:open"' + (el.props.open ? ' checked' : '') + '>');
      }
      if (props.indexOf('limit') >= 0) html += row('штук', numberInput('p:limit', el.props.limit));
      if (props.indexOf('empty') >= 0) html += row('пусто', textInput('p:empty', el.props.empty, 'текст, когда ничего нет'));
      if (props.indexOf('preview') >= 0) {
        html += row('вписывать', '<input type="checkbox" data-prop="p:preview"' + (el.props.preview !== false ? ' checked' : '') + '>');
      }
      if (props.indexOf('zoom') >= 0) {
        html += row('по клику', '<input type="checkbox" data-prop="p:zoom"' + (el.props.zoom ? ' checked' : '') + '>');
      }
      if (props.indexOf('newWindow') >= 0) {
        html += row('в новом окне', '<input type="checkbox" data-prop="p:newWindow"' + (el.props.newWindow ? ' checked' : '') + '>');
      }
    }

    html += '<h3>Оформление</h3>';
    html += row(
      'фон',
      '<input type="color" data-prop="p:bg" value="' + (el.props.bg || '#ffffff') + '">' +
        (el.props.bg ? '<button class="btn" data-clear="bg">убрать</button>' : '')
    );
    html += row(
      'рамка',
      '<label class="inline"><input type="checkbox" data-prop="p:border"' + (el.props.border ? ' checked' : '') + '> рамка</label>'
    );
    html += row(
      'цвет рамки',
      '<input type="color" data-prop="p:borderColor" value="' + (el.props.borderColor || '#d7dde5') + '">'
    );
    html += row(
      'углы',
      '<select data-prop="p:corners">' +
        [
          ['auto', 'как в дизайне'],
          ['square', 'прямые'],
          ['round', 'скруглённые'],
        ]
          .map(function (pair) {
            var current = el.props.corners || (el.props.rounded ? 'round' : 'auto');
            return '<option value="' + pair[0] + '"' + (current === pair[0] ? ' selected' : '') + '>' + pair[1] + '</option>';
          })
          .join('') +
        '</select>'
    );
    html += row(
      'выравн.',
      '<select data-prop="p:align">' +
        [
          ['', 'по умолчанию'],
          ['left', 'слева'],
          ['center', 'по центру'],
          ['right', 'справа'],
        ]
          .map(function (pair) {
            return '<option value="' + pair[0] + '"' + ((el.props.align || '') === pair[0] ? ' selected' : '') + '>' + pair[1] + '</option>';
          })
          .join('') +
        '</select>'
    );

    html += row('видимость', '<label class="inline"><input type="checkbox" data-prop="hidden"' + (el.hidden ? ' checked' : '') + '> скрыт на странице</label>');
    html += row('активность', '<label class="inline"><input type="checkbox" data-prop="disabled"' + (el.disabled ? ' checked' : '') + '> неактивен</label>');

    html += '<div class="row" style="margin-top:8px"><label></label><button class="btn danger" id="delete-el">Удалить элемент</button></div>';

    var summary = (window.__HELP || {})[el.kind];
    html += '<div class="methods"><h3 style="padding:0 0 6px">Справка</h3>';
    if (summary) {
      html +=
        '<div class="m"><span><b>' + escapeHtml(summary.name) + '</b><br><span class="muted">' +
        escapeHtml(summary.what) + '</span></span></div>';
    }
    html +=
      '<div class="m"><span><a href="/admin/help#kind-' + escapeHtml(el.kind) +
      '" target="_blank" rel="noopener">Справка по элементу →</a></span></div></div>';

    var old = aliasesOf(el.id);
    if (old.length) {
      html += '<div class="muted">старые имена работают: <b>' + escapeHtml(old.join(', ')) + '</b></div>';
    }

    inspector.innerHTML = html;
  }

  function updateRectInputs(el) {
    ['x', 'y', 'w', 'h'].forEach(function (key) {
      var input = inspector.querySelector('[data-prop="' + key + '"]');
      if (input && document.activeElement !== input) input.value = el[key];
    });
  }

  // --- сохранение --------------------------------------------------------------

  function save() {
    if (!state.form) return Promise.resolve();
    saveBtn.disabled = true;
    return api('/api/v1/admin/forms/' + state.slug, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ form: state.form })
    })
      .then(function () {
        state.dirty = false;
        state.hasDraft = true;
        syncDirty();
        history.length = 0;
        syncDraft();
        syncOption();
        noteSaved();
        setStatus('сохранено в черновик · ' + new Date().toLocaleTimeString(), 'ok');
      })
      .catch(function (err) {
        setStatus('не сохранилось: ' + err.message, 'err');
      })
      .then(function () {
        saveBtn.disabled = false;
      });
  }

  function publish() {
    if (!state.form) return Promise.resolve();
    if (state.dirty) {
      setStatus('сначала сохраните черновик, потом публикуйте', 'err');
      return Promise.resolve();
    }
    publishBtn.disabled = true;
    return api('/api/v1/admin/forms/' + state.slug + '/publish', { method: 'POST' })
      .then(function () {
        state.hasDraft = false;
        syncDraft();
        syncOption();
        noteSaved();
        setStatus('опубликовано · ' + new Date().toLocaleTimeString(), 'ok');
      })
      .catch(function (err) {
        setStatus('не опубликовалось: ' + err.message, 'err');
      })
      .then(function () {
        publishBtn.disabled = false;
      });
  }

  // --- события интерфейса ------------------------------------------------------

  select.addEventListener('change', function () {
    if (state.dirty && !window.confirm('Есть несохранённые правки. Переключить страницу?')) {
      select.value = state.slug;
      return;
    }
    loadForm(select.value).catch(function (err) { setStatus(err.message, 'err'); });
  });

  saveBtn.addEventListener('click', save);
  publishBtn.addEventListener('click', publish);

  $('#delete-page').addEventListener('click', function () {
    if (!state.form) return;
    var slug = state.slug;
    var ok = window.confirm(
      'Удалить страницу «' + slug + '»?\n\nВместе с ней уйдут файлы формы и значения всех сессий. Отменить это нельзя.'
    );
    if (!ok) return;
    if (pageModal) pageModal.hidden = true;
    api('/api/v1/admin/forms/' + slug + '?confirm=' + encodeURIComponent(slug), { method: 'DELETE' })
      .then(function () {
        return loadForms();
      })
      .then(function () {
        setStatus('страница «' + slug + '» удалена', 'ok');
      })
      .catch(function (err) {
        setStatus('не удалилось: ' + err.message, 'err');
      });
  });

  var pageModal = $('#page-modal');

  function accessHintText() {
    var groups = $('#page-access').value.split(',').map(function (item) {
      return item.trim();
    }).filter(Boolean);
    return groups.length ? 'Сейчас: группы ' + groups.join(', ') + '.' : 'Сейчас: для всех.';
  }

  $('#page-access').addEventListener('input', function () {
    $('#page-access-hint').textContent = accessHintText();
  });

  $('#page-redirect').addEventListener('change', function () {
    var on = $('#page-redirect').checked;
    $('#page-link').disabled = !on;
    if (on) $('#page-link').focus();
  });

  function renderLogoPreview() {
    var preview = $('#page-logo-preview');
    var remove = $('#page-logo-remove');
    if (!preview) return;
    if (state.form && state.form.logo) {
      preview.src = '/logo/' + state.form.logo;
      preview.hidden = false;
      if (remove) remove.hidden = false;
    } else {
      preview.removeAttribute('src');
      preview.hidden = true;
      if (remove) remove.hidden = true;
    }
  }

  $('#page-logo-input').addEventListener('change', function () {
    var file = this.files && this.files[0];
    if (!file || !state.slug) return;
    var input = this;
    if (file.size > 200 * 1024) {
      setStatus('логотип больше 200 КБ', 'err');
      input.value = '';
      return;
    }
    var reader = new FileReader();
    reader.onload = function () {
      fetch('/api/v1/admin/forms/' + state.slug + '/logo', {
        method: 'POST',
        headers: { 'content-type': file.type },
        body: reader.result,
      })
        .then(function (res) {
          return res.json().then(function (body) {
            if (!res.ok) throw new Error(body.error || 'HTTP ' + res.status);
            return body;
          });
        })
        .then(function (data) {
          state.form.logo = data.logo;
          markDirty();
          renderLogoPreview();
          setStatus('логотип загружен — сохраните страницу', 'ok');
        })
        .catch(function (err) {
          setStatus('логотип не загрузился: ' + err.message, 'err');
        });
      input.value = '';
    };
    reader.readAsArrayBuffer(file);
  });

  $('#page-logo-remove').addEventListener('click', function () {
    if (!state.form) return;
    delete state.form.logo;
    markDirty();
    renderLogoPreview();
    setStatus('логотип убран — сохраните страницу');
  });

  $('#page-settings').addEventListener('click', function () {
    if (!state.form) return;
    $('#page-title').value = state.form.title || '';
    $('#page-lead').value = state.form.lead || '';
    $('#page-width').value = state.form.canvas.width;
    $('#page-height').value = state.form.canvas.height || '';
    $('#page-hidden').checked = Boolean(state.form.hidden);
    $('#page-access').value = (state.form.access || []).join(', ');
    $('#page-link').value = state.form.link || '';
    $('#page-redirect').checked = Boolean(state.form.link);
    $('#page-link').disabled = !state.form.link;
    $('#page-access-hint').textContent = accessHintText();
    fillParentOptions();
    renderLogoPreview();
    pageModal.hidden = false;
    $('#page-title').focus();
  });

  $('#page-cancel').addEventListener('click', function () {
    pageModal.hidden = true;
  });

  pageModal.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') pageModal.hidden = true;
    if (event.key === 'Enter') $('#page-apply').click();
  });

  $('#page-apply').addEventListener('click', function () {
    if (!state.form) return;
    var title = $('#page-title').value.trim();
    if (!title) {
      setStatus('заголовок не может быть пустым', 'err');
      return;
    }
    var access = $('#page-access').value.split(',').map(function (item) {
      return item.trim();
    }).filter(Boolean).slice(0, 20);

    snapshot();
    state.form.title = title;
    var lead = $('#page-lead').value.trim();
    if (lead) state.form.lead = lead;
    else delete state.form.lead;

    var width = parseInt($('#page-width').value, 10);
    if (width >= 320 && width <= 1920) state.form.canvas.width = width;

    var heightRaw = $('#page-height').value.trim();
    var height = parseInt(heightRaw, 10);
    if (heightRaw && height >= 200 && height <= 8000) state.form.canvas.height = height;
    else delete state.form.canvas.height;

    state.form.hidden = $('#page-hidden').checked;
    state.form.access = access;

    var parent = $('#page-parent').value;
    if (parent) state.form.parent = parent;
    else delete state.form.parent;
    var pageLink = $('#page-link').value.trim();
    var redirect = $('#page-redirect').checked;
    if (redirect && !pageLink) {
      setStatus('для редиректа нужен адрес', 'err');
      return;
    }
    if (redirect) state.form.link = pageLink;
    else delete state.form.link;

    // после смены ширины элементы не должны вылезать за канвас
    state.form.elements.forEach(function (el) {
      if (el.w > state.form.canvas.width) el.w = state.form.canvas.width;
      if (el.x + el.w > state.form.canvas.width) el.x = Math.max(0, state.form.canvas.width - el.w);
    });

    markDirty();
    pageModal.hidden = true;
    openLink.href = pagePath(state.form.slug);
    previewLink.href = pagePath(state.form.slug) + '?draft=1';
    renderCanvas();
    renderInspector();
    updateLinkNote();
    setStatus('настройки страницы изменены — нажмите «Сохранить»');
  });

  // --- методы страницы ----------------------------------------------------------

  var integrationModal = $('#integration-modal');
  var integrationData = null;
  var echoEntries = null;
  var tokenShown = false;
  var realToken = '';

  function renderIntegration(data) {
    var parts = [];

    if (echoEntries && echoEntries.length) {
      parts.push(
        '<div class="int-section"><h4>Последнее эхо</h4><div class="int-snippet"><div class="head"><b>' +
          escapeHtml(new Date(echoEntries[0].ts).toLocaleString()) +
          '</b><button class="btn" data-copy="echo">копировать</button></div><pre data-body="echo">' +
          escapeHtml(JSON.stringify(echoEntries[0].payload, null, 2)) +
          '</pre></div></div>'
      );
    }

    if (data.targets && data.targets.length) {
      parts.push(
        '<div class="int-section"><h4>Куда уходят события</h4><div class="int-targets">' +
          data.targets
            .map(function (target) {
              return (
                escapeHtml(target.event + '_' + target.element) +
                ' → ' +
                escapeHtml(target.target) +
                (target.url ? ' · ' + escapeHtml(target.url) : ' · цель не настроена')
              );
            })
            .join('<br>') +
          '</div></div>'
      );
    }

    parts.push(
      '<div class="int-section"><h4>Запросы</h4>' +
        data.snippets
          .map(function (snippet, index) {
            return (
              '<details class="int-snippet"' +
              (index === 0 ? ' open' : '') +
              '><summary><b>' +
              escapeHtml(snippet.title) +
              '</b><button class="btn" data-copy="' +
              escapeHtml(snippet.id) +
              '">копировать</button></summary><pre data-body="' +
              escapeHtml(snippet.id) +
              '">' +
              escapeHtml(snippet.body) +
              '</pre></details>'
            );
          })
          .join('') +
        '</div>'
    );

    parts.push(
      '<div class="int-section"><h4>Заготовка: Python (FastAPI)</h4><details class="int-snippet"><summary><b>app.py</b><button class="btn" data-copy="python">копировать</button></summary><pre data-body="python">' +
        escapeHtml(data.python) +
        '</pre></details></div>'
    );
    parts.push(
      '<div class="int-section"><h4>Заготовка: Node (Express)</h4><details class="int-snippet"><summary><b>server.mjs</b><button class="btn" data-copy="node">копировать</button></summary><pre data-body="node">' +
        escapeHtml(data.node) +
        '</pre></details></div>'
    );

    $('#int-body').innerHTML = parts.join('');
    $('#int-status').textContent = '';
  }

  function eachIntBody(fn) {
    Array.prototype.forEach.call(
      document.querySelectorAll('#int-body pre[data-body]'),
      function (node) {
        fn(node);
      }
    );
  }

  function toggleToken() {
    if (tokenShown) {
      eachIntBody(function (node) {
        node.textContent = node.textContent.split(realToken).join('<токен>');
      });
      tokenShown = false;
      $('#int-token').textContent = 'подставить токен';
      return;
    }

    api('/api/v1/admin/settings')
      .then(function (data) {
        realToken = data.portalToken || '';
        eachIntBody(function (node) {
          node.textContent = node.textContent.split('<токен>').join(realToken);
        });
        tokenShown = true;
        $('#int-token').textContent = 'скрыть токен';
      })
      .catch(function (err) {
        setStatus('не удалось получить токен: ' + err.message, 'err');
      });
  }

  function downloadHttp() {
    if (!integrationData) return;
    var text = integrationData.http;
    if (tokenShown && realToken) text = text.split('<токен>').join(realToken);
    var blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    var link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = integrationData.page.slug + '.http';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () {
      URL.revokeObjectURL(link.href);
    }, 2000);
  }

  function fillLogPages() {
    var box = $('#int-log-page');
    var options = ['<option value="">все страницы</option>'];
    Array.prototype.forEach.call(select.options, function (option) {
      options.push(
        '<option value="' + escapeHtml(option.value) + '">' + escapeHtml(option.textContent) + '</option>'
      );
    });
    box.innerHTML = options.join('');
    box.value = state.slug || '';
  }

  function loadLog() {
    var page = $('#int-log-page').value;
    var errors = $('#int-log-errors').checked ? '1' : '';
    $('#int-log-status').textContent = 'загружаю…';
    api(
      '/api/v1/admin/log?limit=40' +
        (page ? '&page=' + encodeURIComponent(page) : '') +
        (errors ? '&errors=1' : '')
    )
      .then(function (data) {
        var entries = data.entries || [];
        $('#int-log-status').textContent = entries.length ? entries.length + ' записей' : '';
        var box = $('#int-log-rows');
        if (!entries.length) {
          box.innerHTML = '<div class="empty">пусто</div>';
          return;
        }
        box.innerHTML = entries
          .map(function (entry) {
            var time = new Date(entry.ts).toLocaleTimeString();
            var title = entry.name + (entry.note ? ' — ' + entry.note : '');
            return (
              '<div class="row' + (entry.ok ? '' : ' fail') + '">' +
              '<span>' + escapeHtml(time) + '</span>' +
              '<span class="name" title="' + escapeHtml(title) + '">' + escapeHtml(entry.name) +
              (entry.note ? ' · ' + escapeHtml(entry.note) : '') + '</span>' +
              '<span>' + (entry.ok ? 'ok' : 'fail') + '</span>' +
              '<span>' + (entry.ms != null ? entry.ms + ' мс' : '') + '</span>' +
              '</div>'
            );
          })
          .join('');
      })
      .catch(function (err) {
        $('#int-log-status').textContent = 'ошибка: ' + err.message;
      });
  }

  function showEcho() {
    if (!state.slug) return;
    api('/api/v1/admin/echo/' + state.slug)
      .then(function (data) {
        echoEntries = data.entries || [];
        if (integrationData) renderIntegration(integrationData);
      })
      .catch(function () {
        /* эхо не обязательно */
      });
  }

  $('#integration-open').addEventListener('click', function () {
    if (!state.slug) return;
    integrationModal.hidden = false;
    tokenShown = false;
    echoEntries = null;
    $('#int-token').textContent = 'подставить токен';
    $('#int-body').innerHTML = '<div class="muted">загружается…</div>';
    api('/api/v1/admin/forms/' + state.slug + '/integration')
      .then(function (data) {
        integrationData = data;
        renderIntegration(data);
        fillLogPages();
        loadLog();
        showEcho();
      })
      .catch(function (err) {
        $('#int-body').innerHTML = '<div class="muted">не загрузилось: ' + escapeHtml(err.message) + '</div>';
      });
  });

  $('#int-echo').addEventListener('click', function () {
    var url = window.location.origin + '/api/v1/echo';
    api('/api/v1/admin/targets/echo', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url: url }),
    })
      .then(function () {
        setStatus('цель «echo» создана — выбери её у кнопки или «Открытия»', 'ok');
        showEcho();
      })
      .catch(function (err) {
        setStatus('не получилось: ' + err.message, 'err');
      });
  });

  $('#int-close').addEventListener('click', function () {
    integrationModal.hidden = true;
  });

  integrationModal.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') integrationModal.hidden = true;
  });

  $('#int-token').addEventListener('click', toggleToken);
  $('#int-http').addEventListener('click', downloadHttp);

  $('#int-log-page').addEventListener('change', loadLog);
  $('#int-log-errors').addEventListener('change', loadLog);
  $('#int-log-refresh').addEventListener('click', loadLog);

  $('#int-mock').addEventListener('click', function () {
    api('/api/v1/admin/mock')
      .then(function (data) {
        if (!data.alive) {
          setStatus('мок не запущен: ' + data.url, 'err');
          return null;
        }
        return api('/api/v1/admin/targets/mock', {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ url: data.url }),
        }).then(function () {
          setStatus('цель «mock» создана — выбери её у элемента', 'ok');
        });
      })
      .catch(function (err) {
        setStatus('мок недоступен: ' + err.message, 'err');
      });
  });

  $('#int-body').addEventListener('click', function (event) {
    var button = event.target.closest('button[data-copy]');
    if (!button) return;
    // кнопка живёт внутри спойлера: не даём клику заодно свернуть/развернуть его
    event.preventDefault();
    event.stopPropagation();
    var node = document.querySelector('#int-body pre[data-body="' + button.dataset.copy + '"]');
    if (!node) return;
    copyText(node.textContent, button.dataset.copy);
  });

  // любое окно закрывается по Esc и по клику на фон, даже если кнопки уехали за экран
  document.addEventListener('keydown', function (event) {
    if (event.key !== 'Escape') return;
    var open = document.querySelector('.modal:not([hidden])');
    if (!open) return;
    open.hidden = true;
    event.preventDefault();
  });

  document.addEventListener('click', function (event) {
    if (event.target && event.target.classList && event.target.classList.contains('modal')) {
      event.target.hidden = true;
    }
  });

  loadSnapSettings();
  syncSnapInputs();

  [
    ['snap-enabled', 'enabled'],
    ['snap-edges', 'edges'],
    ['snap-centers', 'centers'],
    ['snap-canvas', 'canvas'],
    ['snap-resize', 'resize']
  ].forEach(function (pair) {
    $('#' + pair[0]).addEventListener('change', function (event) {
      snapSettings[pair[1]] = event.target.checked;
      saveSnapSettings();
    });
  });

  // --- API-токены ------------------------------------------------------------

  var tokensModal = $('#tokens-modal');
  var tokenFresh = $('#token-fresh');

  function renderTokens(list) {
    var box = $('#token-list');
    if (!list.length) {
      box.innerHTML = '<div class="token-row empty">Токенов пока нет</div>';
      return;
    }
    box.innerHTML = list
      .map(function (item) {
        var created = new Date(item.createdAt).toLocaleDateString();
        var used = item.lastUsedAt ? new Date(item.lastUsedAt).toLocaleString() : 'не использовался';
        return (
          '<div class="token-row">' +
          '<span class="name">' + escapeHtml(item.name) + '</span>' +
          '<span class="meta">создан ' + created + '<br>' + used + '</span>' +
          '<button class="btn danger" data-revoke="' + escapeHtml(item.id) + '">Отозвать</button>' +
          '</div>'
        );
      })
      .join('');
  }

  function loadTokens() {
    return api('/api/v1/admin/tokens')
      .then(function (data) {
        renderTokens(data.tokens || []);
      })
      .catch(function (err) {
        setStatus('токены не загрузились: ' + err.message, 'err');
      });
  }

  $('#tokens-open').addEventListener('click', function () {
    tokenFresh.hidden = true;
    $('#token-name').value = '';
    tokensModal.hidden = false;
    loadTokens();
    api('/api/v1/admin/settings')
      .then(function (data) {
        var field = $('#portal-token');
        field.value = data.portalToken || '';
        field.type = 'password';
        $('#portal-token-reveal').textContent = 'показать';
      })
      .catch(function (err) {
        setStatus('не удалось получить токен бэкенда: ' + err.message, 'err');
      });
  });

  $('#portal-token-reveal').addEventListener('click', function () {
    var field = $('#portal-token');
    var show = field.type === 'password';
    field.type = show ? 'text' : 'password';
    $('#portal-token-reveal').textContent = show ? 'скрыть' : 'показать';
  });

  $('#portal-token-copy').addEventListener('click', function () {
    copyText($('#portal-token').value, 'токен бэкенда');
  });

  $('#token-close').addEventListener('click', function () {
    tokensModal.hidden = true;
  });

  tokensModal.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') tokensModal.hidden = true;
    if (event.key === 'Enter') $('#token-create').click();
  });

  $('#token-create').addEventListener('click', function () {
    var name = $('#token-name').value.trim();
    if (!name) {
      setStatus('нужно имя токена', 'err');
      return;
    }
    api('/api/v1/admin/tokens', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: name })
    })
      .then(function (data) {
        $('#token-value').value = data.token;
        tokenFresh.hidden = false;
        $('#token-name').value = '';
        return loadTokens();
      })
      .catch(function (err) {
        setStatus('токен не создался: ' + err.message, 'err');
      });
  });

  // Буфер обмена: по http:// navigator.clipboard недоступен, поэтому запасной путь.
  function copyText(text, label) {
    function done(ok) {
      setStatus(ok ? 'скопировано: ' + label : 'не удалось скопировать — выдели и нажми Ctrl+C', ok ? 'ok' : 'err');
    }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard
        .writeText(text)
        .then(function () {
          done(true);
        })
        .catch(function () {
          done(legacyCopy(text));
        });
      return;
    }
    done(legacyCopy(text));
  }

  function legacyCopy(text) {
    try {
      var area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', 'readonly');
      area.style.position = 'fixed';
      area.style.top = '-1000px';
      document.body.appendChild(area);
      area.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(area);
      return ok;
    } catch (err) {
      return false;
    }
  }

  $('#token-copy').addEventListener('click', function () {
    copyText($('#token-value').value, 'токен API');
  });

  $('#token-list').addEventListener('click', function (event) {
    var button = event.target.closest('button[data-revoke]');
    if (!button) return;
    if (!window.confirm('Отозвать токен? Скрипты с ним перестанут работать.')) return;
    api('/api/v1/admin/tokens/' + encodeURIComponent(button.dataset.revoke), { method: 'DELETE' })
      .then(loadTokens)
      .catch(function (err) {
        setStatus('не отозвался: ' + err.message, 'err');
      });
  });

  // --- цели событий ----------------------------------------------------------

  var targetsModal = $('#targets-modal');

  function renderTargets(list) {
    var box = $('#target-list');
    if (!list.length) {
      box.innerHTML = '<div class="token-row empty">Целей пока нет</div>';
      return;
    }
    box.innerHTML = list
      .map(function (item) {
        return (
          '<div class="token-row">' +
          '<span class="name">' + escapeHtml(item.name) + '</span>' +
          '<input class="target-url" data-url-for="' + escapeHtml(item.name) + '" value="' + escapeHtml(item.url) + '" style="flex:2;min-width:0">' +
          '<span class="meta">' + item.usedBy + ' элем.<br><span data-test-for="' + escapeHtml(item.name) + '"></span></span>' +
          '<button class="btn" data-target-test="' + escapeHtml(item.name) + '">проверить</button>' +
          '<button class="btn" data-target-save="' + escapeHtml(item.name) + '">сохранить</button>' +
          '<button class="btn danger" data-target-del="' + escapeHtml(item.name) + '">удалить</button>' +
          '</div>'
        );
      })
      .join('');
  }

  function loadTargets() {
    return api('/api/v1/admin/targets')
      .then(function (data) {
        var list = data.targets || [];
        state.targets = list.map(function (item) {
          return item.name;
        });
        renderTargets(list);
        return list;
      })
      .catch(function (err) {
        setStatus('цели не загрузились: ' + err.message, 'err');
      });
  }

  function saveTarget(name, url) {
    return api('/api/v1/admin/targets/' + encodeURIComponent(name), {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url: url })
    });
  }

  $('#targets-open').addEventListener('click', function () {
    targetsModal.hidden = false;
    loadTargets().then(function () {
      renderInspector();
    });
  });

  $('#target-close').addEventListener('click', function () {
    targetsModal.hidden = true;
    renderInspector();
  });

  targetsModal.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') {
      targetsModal.hidden = true;
      renderInspector();
    }
    if (event.key === 'Enter') $('#target-save').click();
  });

  $('#target-save').addEventListener('click', function () {
    var name = $('#target-name').value.trim().toLowerCase();
    var url = $('#target-url').value.trim();
    if (!name || !url) {
      setStatus('нужны имя и адрес цели', 'err');
      return;
    }
    saveTarget(name, url)
      .then(function () {
        $('#target-name').value = '';
        $('#target-url').value = '';
        return loadTargets();
      })
      .then(function () {
        renderInspector();
        setStatus('цель «' + name + '» сохранена', 'ok');
      })
      .catch(function (err) {
        setStatus('не сохранилось: ' + err.message, 'err');
      });
  });

  $('#target-list').addEventListener('click', function (event) {
    var testBtn = event.target.closest('button[data-target-test]');
    if (testBtn) {
      var testName = testBtn.dataset.targetTest;
      var out = $('#target-list [data-test-for="' + testName + '"]');
      if (out) out.textContent = 'проверяю…';
      api('/api/v1/admin/targets/' + encodeURIComponent(testName) + '/test', { method: 'POST' })
        .then(function (result) {
          if (!out) return;
          if (result.ok) out.textContent = 'OK ' + result.status + ' · ' + result.ms + ' мс';
          else if (result.status) out.textContent = 'HTTP ' + result.status + ' · ' + result.ms + ' мс';
          else out.textContent = 'нет ответа: ' + (result.error || 'ошибка');
        })
        .catch(function (err) {
          if (out) out.textContent = 'ошибка: ' + err.message;
        });
      return;
    }
    var saveBtn = event.target.closest('button[data-target-save]');
    if (saveBtn) {
      var name = saveBtn.dataset.targetSave;
      var input = $('#target-list input[data-url-for="' + name + '"]');
      saveTarget(name, input ? input.value.trim() : '')
        .then(loadTargets)
        .then(function () {
          setStatus('адрес цели «' + name + '» обновлён', 'ok');
        })
        .catch(function (err) {
          setStatus('не сохранилось: ' + err.message, 'err');
        });
      return;
    }
    var delBtn = event.target.closest('button[data-target-del]');
    if (!delBtn) return;
    var target = delBtn.dataset.targetDel;
    if (!window.confirm('Удалить цель «' + target + '»? Элементы с этой целью перестанут отправлять события.')) return;
    api('/api/v1/admin/targets/' + encodeURIComponent(target), { method: 'DELETE' })
      .then(loadTargets)
      .then(function () {
        renderInspector();
        setStatus('цель «' + target + '» удалена', 'err');
      })
      .catch(function (err) {
        setStatus('не удалилась: ' + err.message, 'err');
      });
  });

  var modal = $('#modal');
  var newSlug = $('#new-slug');
  var newTitle = $('#new-title');

  $('#new-page').addEventListener('click', function () {
    newSlug.value = '';
    newTitle.value = '';
    modal.hidden = false;
    newSlug.focus();
  });

  $('#new-cancel').addEventListener('click', function () {
    modal.hidden = true;
  });

  modal.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') modal.hidden = true;
    if (event.key === 'Enter') $('#new-create').click();
  });

  $('#new-create').addEventListener('click', function () {
    var slug = newSlug.value.trim().toLowerCase();
    var title = newTitle.value.trim();
    if (!slug || !title) {
      setStatus('нужны slug и заголовок', 'err');
      return;
    }
    api('/api/v1/admin/forms', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ slug: slug, title: title })
    })
      .then(function () {
        modal.hidden = true;
        return loadForms();
      })
      .then(function () {
        select.value = slug;
        return loadForm(slug);
      })
      .then(function () {
        setStatus('страница «' + slug + '» создана · метод ' + slug + '.heading', 'ok');
      })
      .catch(function (err) {
        setStatus('не создалось: ' + err.message, 'err');
      });
  });

  palette.addEventListener('click', function (event) {
    var button = event.target.closest('button[data-kind]');
    if (button) addElement(button.dataset.kind);
  });

  canvas.addEventListener('pointerdown', function (event) {
    if (event.target === canvas) {
      setSelection([]);
    }
  });

  inspector.addEventListener('click', function (event) {
    if (event.target.id === 'delete-el') {
      removeSelected();
      return;
    }
    var clear = event.target.closest('button[data-clear]');
    if (clear) {
      var el = selected();
      if (el) {
        delete el.props[clear.dataset.clear];
        markDirty();
        renderCanvas();
        renderInspector();
      }
      return;
    }
    var copy = event.target.closest('button[data-copy]');
    if (copy) {
      copyText(copy.dataset.copy, 'метод ' + copy.dataset.copy);
    }
  });

  inspector.addEventListener('input', function (event) {
    var input = event.target;
    var prop = input.dataset.prop;
    var el = selected();
    if (!prop || !el || state.dragging) return;
    if (prop === 'id') return;

    if (!armSnapshot) {
      snapshot();
      armSnapshot = true;
    }

    var value;
    if (input.type === 'checkbox') value = input.checked;
    else if (input.type === 'number') value = Math.max(0, Number(input.value) || 0);
    else value = input.value;

    if (prop.indexOf('p:') === 0) {
      var key = prop.slice(2);
      if (key === 'options') {
        var nextOptions = String(value).split('\n').map(function (s) { return s.trim(); }).filter(Boolean);
        el.props.options = nextOptions;
        // Старое значение могло исчезнуть из списка — сразу выбираем допустимое,
        // чтобы форма не падала на сохранении, и обновляем соседний select.
        if (nextOptions.indexOf(el.props.value) < 0) el.props.value = nextOptions[0] || '';
        var valueSelect = inspector.querySelector('select[data-prop="p:value"]');
        if (valueSelect) {
          valueSelect.innerHTML = nextOptions
            .map(function (option) {
              return '<option value="' + escapeHtml(option) + '"' + (option === el.props.value ? ' selected' : '') + '>' + escapeHtml(option) + '</option>';
            })
            .join('');
        }
      } else {
        el.props[key] = value;
      }
    } else {
      el[prop] = value;
    }
    if (prop === 'x' || prop === 'y' || prop === 'w' || prop === 'h') {
      var min = minSize(el);
      el.w = Math.max(min.w, el.w);
      el.h = Math.max(min.h, el.h);
      var maxX = state.form.canvas.width - el.w;
      el.x = Math.min(el.x, Math.max(0, maxX));
    }
    if (prop === 'label') {
      // подпись занимает место — элемент подрастает до своего минимума
      var need = minSize(el);
      el.w = Math.max(el.w, need.w);
      el.h = Math.max(el.h, need.h);
    }
    renderCanvas();
    markDirty();
  });

  inspector.addEventListener('focusin', function (event) {
    if (event.target.dataset && event.target.dataset.prop) armSnapshot = false;
  });

  inspector.addEventListener('focusout', function (event) {
    armSnapshot = true;
    var el = selected();
    var prop = event.target.dataset && event.target.dataset.prop;
    if (!el || (prop !== 'w' && prop !== 'h')) return;
    // размер мог быть поднят до минимума — показываем фактическое значение
    event.target.value = el[prop];
  });

  inspector.addEventListener('change', function (event) {
    var input = event.target;
    if (input.dataset && input.dataset.target) {
      var current = selected();
      if (!current) return;
      snapshot();
      var value = input.value;
      if (value) current.target = value;
      else delete current.target;
      markDirty();
      setStatus(value ? 'событие уходит в цель «' + value + '»' : 'события не отправляются');
      return;
    }
    if (input.dataset.prop !== 'id') return;
    var el = selected();
    if (!el) return;

    var next = String(input.value || '').trim().toLowerCase();
    if (!/^[a-z][a-z0-9_]{0,30}$/.test(next)) {
      setStatus('id: латиница, цифры и _, начинается с буквы', 'err');
      input.value = el.id;
      return;
    }
    if (state.form.elements.some(function (item) { return item !== el && item.id === next; })) {
      setStatus('id «' + next + '» уже занят', 'err');
      input.value = el.id;
      return;
    }
    if (next === el.id) return;

    snapshot();
    var previous = el.id;
    var aliases = state.form.aliases || (state.form.aliases = {});
    Object.keys(aliases).forEach(function (from) {
      if (aliases[from] === previous) aliases[from] = next;
    });
    // имя снова занято элементом — алиас на него больше не нужен
    if (aliases[next] !== undefined) delete aliases[next];
    aliases[previous] = next;
    el.id = next;
    state.selected = next;
    renderCanvas();
    renderInspector();
    markDirty();
    setStatus('переименовано в «' + next + '» · старое имя «' + previous + '» осталось работать');
  });

  document.addEventListener('keydown', function (event) {
    var typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
    if (event.key === 'Delete' && state.selected && !typing) {
      removeSelected();
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && !typing) {
      event.preventDefault();
      if (event.shiftKey) redo();
      else undo();
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y' && !typing) {
      event.preventDefault();
      redo();
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'd' && !typing) {
      event.preventDefault();
      duplicateSelection();
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault();
      save();
    }
  });

  $('#undo').addEventListener('click', undo);
  $('#redo').addEventListener('click', redo);
  $('#zoom-in').addEventListener('click', function () {
    setZoom((state.zoom || 1) + 0.1, true);
  });
  $('#zoom-out').addEventListener('click', function () {
    setZoom((state.zoom || 1) - 0.1, true);
  });

  var resizeTimer = null;
  window.addEventListener('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      if (!state.manualZoom) autoZoom();
    }, 200);
  });
  $('#align-bar').addEventListener('click', function (event) {
    var button = event.target.closest('button[data-align]');
    if (button) alignSelection(button.getAttribute('data-align'));
  });

  window.addEventListener('beforeunload', function (event) {
    if (state.dirty) {
      event.preventDefault();
      event.returnValue = '';
    }
  });

  renderPalette();
  api('/api/v1/admin/settings')
    .then(function (data) {
      state.defaultPage = data.defaultPage || '';
      state.listView = data.listView || 'cards';
      state.indexTitle = data.indexTitle || '';
      state.indexLead = data.indexLead || '';
      state.staleMinutes = data.staleMinutes ?? 30;
      state.canvasPadCells = data.canvasPadCells ?? 2;
    })
    .catch(function () {
      // без настроек живём: галочка просто окажется снятой
    });
  loadTargets()
    .then(loadForms)
    .catch(function (err) {
      setStatus('не загрузилось: ' + err.message, 'err');
    });
})();
