const $ = id => document.getElementById(id);
const keys = ['kcal', 'protein', 'carbs', 'fat'];
const labels = ['Calories', 'Protein', 'Carbs', 'Fat'];
const mainMeals = ['Breakfast', 'Lunch', 'Dinner'];
const meals = [...mainMeals, 'Snacks'];
const legacySnacks = mainMeals.map(meal => meal + ' snack');
const normalizeMeals = data => ({...data, entries:data.entries.map(row =>
  legacySnacks.includes(row.meal) ? {...row, meal:'Snacks'} : row
)});
const storageKey = 'momentum-diary-v1';
const defaults = [2000, 120, 230, 65];
const initial = { entries: [], goals: defaults };
let state = normalizeMeals(JSON.parse(localStorage.getItem(storageKey) || 'null') || initial);
let editing, origin, mode, request;
let batch = [];
let libraryOnly = false;
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let speech;
let cameraSession;
const number = n => Number(n.toFixed(1)).toLocaleString();
const date = d => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
$('day').value = date(new Date());
const button = (label, click, cls = '') => Object.assign(document.createElement('button'), {textContent:label, onclick:click, className:cls, type:'button'});
const sum = rows => keys.map(k => rows.reduce((total, row) => total + row[k] * row.amount, 0));
let noticeTimer;
function notice(message) {
  $('notice').textContent = message;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => $('notice').textContent = '', 3800);
}
function save(next) {
  try { localStorage.setItem(storageKey, JSON.stringify(next)); }
  catch { notice('Could not save. Your previous diary is intact.'); return false; }
  state = next;
  render();
  return true;
}
function render() {
  const entries = state.entries.filter(row => row.day === $('day').value);
  const log = state.daily?.[$('day').value];
  const water = log?.water ?? [];
  $('water-total').textContent = number(water.reduce((total, ml) => total + ml, 0)) + ' mL logged';
  $('undo-water').disabled = !water.length;
  const notes = $('note-form').elements.note;
  if (notes.dataset.day !== $('day').value || document.activeElement !== notes) notes.value = log?.note ?? '';
  notes.dataset.day = $('day').value;
  const totals = sum(entries);
  const balance = state.goals[0] - totals[0];
  $('remaining').textContent = number(Math.abs(balance));
  $('energy-label').textContent = balance < 0 ? 'kcal over goal' : 'kcal remaining';
  $('energy-detail').textContent = number(totals[0]) + ' / ' + number(state.goals[0]) + ' kcal logged';
  $('ring').style.setProperty('--progress', Math.min(100, totals[0] / state.goals[0] * 100) + '%');
  $('macros').replaceChildren(...labels.slice(1).map((label, j) => {
    const i = j + 1, row = document.createElement('div');
    row.textContent = label + ' · ' + number(totals[i]) + ' / ' + number(state.goals[i]) + ' g';
    const bar = Object.assign(document.createElement('progress'), {max:state.goals[i], value:totals[i]});
    bar.setAttribute('aria-label', label);
    row.append(bar);
    return row;
  }));
  $('meals').replaceChildren(...meals.map((meal, index) => {
    const rows = entries.filter(row => row.meal === meal).sort((a,b) => (a.time || '99').localeCompare(b.time || '99'));
    const section = document.createElement('section');
    section.className = 'meal-section';
    section.style.setProperty('--meal-order', index);
    const head = document.createElement('div');
    head.className = 'meal-head';
    const title = document.createElement('h2');
    title.textContent = meal + (rows.length ? ' · ' + number(sum(rows)[0]) + ' kcal' : '');
    head.append(title);
    section.append(head);
    if (rows.length) {
      const breakdown = document.createElement('p');
      breakdown.textContent = sum(rows).slice(1).map((value, i) => labels[i + 1] + ' ' + number(value) + ' g').join(' · ');
      section.append(breakdown);
    }
    if (rows.length) section.append(button('Save meal or recipe', () => openTemplate(rows)));
    if (!rows.length) {
      const empty = document.createElement('p');
      empty.textContent = 'Nothing logged yet';
      section.append(empty);
    }
    for (const row of rows) {
      const item = button('', () => open(meal, row), 'food');
      const name = document.createElement('span');
      name.textContent = row.name;
      const detail = document.createElement('small');
      detail.textContent = number(row.amount) + ' × ' + row.unit;
      name.append(detail);
      const time = document.createElement(row.time ? 'time' : 'span');
      time.className = 'food-time';
      if (row.time) {
        time.dateTime = row.time;
        const [hours, minutes] = row.time.split(':').map(Number);
        time.textContent = new Intl.DateTimeFormat(undefined, {hour:'numeric', minute:'2-digit', timeZone:'UTC'}).format(new Date(Date.UTC(2000,0,1,hours,minutes)));
      } else time.textContent = 'Time not set';
      const calories = document.createElement('span');
      calories.textContent = number(row.kcal * row.amount) + ' kcal';
      item.append(name, time, calories);
      section.append(item);
    }
    return section;
  }));
}
$('meal').replaceChildren(...meals.map(meal => new Option(meal, meal)));
for (const [id, minimum] of [['nutrients', 0], ['targets', 1]]) {
  keys.forEach((key, i) => {
    const label = document.createElement('label');
    label.textContent = labels[i] + (i ? ' (g)' : ' (kcal)');
    label.append(Object.assign(document.createElement('input'), {type:'number', name:key, required:true, min:minimum, max:100000, step:'any'}));
    $(id).append(label);
  });
}
function fill(row = {}) {
  origin = row;
  $('entry').hidden = false;
  const fields = $('entry').elements;
  for (const k of ['name', ...keys]) fields.namedItem(k).value = row[k] ?? (k === 'name' ? '' : 0);
  fields.amount.value = row.amount ?? 1;
  fields.time.value = editing ? row.time ?? '' : '';
  fields.favorite.checked = false;
  $('portion-label').firstChild.textContent = 'Portions (' + (row.unit ?? 'serving') + ')';
  const source = $('source');
  source.textContent = row.source || 'Enter nutrition per serving.';
  if (typeof row.sourceUrl === 'string' && /^https:\/\//.test(row.sourceUrl)) {
    const link = document.createElement('a');
    link.href = row.sourceUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = 'Open nutrition PDF';
    source.append(' · ', link);
  }
  $('remove').hidden = !editing;
  $('queue-food').hidden = !!editing;
  renderBatch();
}
function showResults(rows) {
  $('results').replaceChildren(...rows.map(row => button(row.name + ' · ' + number(row.kcal) + ' kcal / ' + row.unit +
    (row.source?.includes('FNDDS') ? ' · USDA survey' : ''), () => {
    fill(row);
    $('entry').elements.amount.focus();
  }, 'food')));
  if (!rows.length) $('results').textContent = 'No matches. Try another term or Quick add.';
}
function setMode(value) {
  request?.abort();
  speech?.abort();
  stopCamera();
  mode = value;
  $('voice').hidden = mode !== 'search' || !SpeechRecognition;
  $('scan-label').hidden = mode !== 'barcode' || !window.BarcodeDetector;
  $('camera').hidden = $('scan-label').hidden || !navigator.mediaDevices?.getUserMedia;
  $('results').replaceChildren();
  $('entry').hidden = true;
  $('lookup').hidden = !['search','barcode'].includes(mode);
  $('query').value = '';
  $('query').inputMode = mode === 'barcode' ? 'numeric' : 'search';
  $('query').pattern = mode === 'barcode' ? '[0-9]{8,14}' : '.+';
  $('query-label').textContent = mode === 'barcode' ? 'Enter package barcode' : 'Search foods by name';
  for (const b of $('modes').querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.mode === mode);
  if (mode === 'manual') fill();
  if (mode === 'library') showLibrary();
  if (mode === 'favorites') {
    showResults(state.favorites ?? []);
    if (!state.favorites?.length) $('results').textContent = 'Choose Keep in My Foods when saving something you log often.';
    for (const [index, result] of [...$('results').querySelectorAll('button')].entries()) {
      const food = state.favorites[index];
      const remove = button('Remove from My Foods', () => {
        if (save({...state, favorites:state.favorites.filter(item => item !== food)})) setMode('favorites');
      });
      remove.setAttribute('aria-label', 'Remove ' + food.name + ' from My Foods');
      result.after(remove);
    }
  }
  if (mode === 'recent') {
    const seen = new Set();
    showResults([...state.entries].reverse().filter(row => {
      const signature = JSON.stringify([row.name, row.unit, ...keys.map(k => row[k])]);
      if (seen.has(signature)) return false;
      seen.add(signature);
      return true;
    }).slice(0, 25));
  }
  renderBatch();
}
function open(meal, row, onlyLibrary = false) {
  libraryOnly = onlyLibrary;
  batch = [];
  renderBatch();
  editing = row?.id;
  $('meal').value = meal;
  $('editor-title').textContent = libraryOnly ? 'Build your library' : row ? 'Edit food' : 'Log food';
  $('meal-field').hidden = libraryOnly;
  $('time-field').hidden = libraryOnly;
  $('favorite-field').hidden = libraryOnly;
  $('queue-food').textContent = libraryOnly ? 'Add ingredient' : 'Add to batch';
  $('modes').hidden = !!row;
  $('library-toggle').hidden = !!row;
  setMode(row ? 'manual' : libraryOnly ? 'library' : 'search');
  if (row) fill(row);
  $('editor').showModal();
}
$('open-food').onclick = () => {
  const hour = new Date().getHours();
  open(mainMeals[hour < 11 ? 0 : hour < 16 ? 1 : 2]);
};
$('open-library').onclick = () => open('Breakfast', undefined, true);
$('modes').onclick = e => { if (e.target.dataset.mode) setMode(e.target.dataset.mode); };
$('library-toggle').onclick = () => setMode('library');
let templateRows = [];
let editingTemplate;
const templateForm = $('template-form');
const templateKind = templateForm.elements.namedItem('kind');
templateKind.onchange = () => $('yield-label').hidden = templateKind.value !== 'recipe';
function openTemplate(rows, saved) {
  templateRows = rows;
  editingTemplate = saved?.id;
  templateForm.reset();
  if (saved) {
    templateForm.elements.namedItem('name').value = saved.name;
    templateKind.value = saved.kind;
    templateForm.elements.namedItem('yield').value = saved.servings;
  }
  templateKind.onchange();
  const fieldset = $('ingredients');
  fieldset.querySelectorAll('label').forEach(label => label.remove());
  rows.forEach((row, index) => {
    const label = document.createElement('label');
    label.className = 'ingredient';
    label.append(Object.assign(document.createElement('input'), {
      type:'checkbox', name:'ingredient', value:index, checked:true
    }), row.name);
    const quantity = document.createElement('label');
    quantity.textContent = 'Portions of ' + row.name + ' (' + row.unit + ')';
    quantity.append(Object.assign(document.createElement('input'), {
      type:'number', name:'ingredient-amount-' + index, value:row.amount, min:.01, max:1000, step:'any', required:true
    }));
    label.firstChild.onchange = () => {
      quantity.hidden = !label.firstChild.checked;
      quantity.lastChild.disabled = quantity.hidden;
    };
    fieldset.append(label, quantity);
  });
  $('template').showModal();
}
templateForm.onsubmit = e => {
  e.preventDefault();
  const form = new FormData(templateForm);
  const name = form.get('name').trim();
  const rows = form.getAll('ingredient').map(index => ({
    ...templateRows[index], amount:Number(form.get('ingredient-amount-' + index))
  }));
  if (!name || !rows.length) { alert('Enter a name and select at least one food.'); return; }
  const item = {id:editingTemplate || crypto.randomUUID(), name, kind:form.get('kind'), servings:Number(form.get('yield')), rows};
  const library = state.library ?? [];
  if (save({...state, library:editingTemplate ? library.map(saved => saved.id === editingTemplate ? item : saved) : [...library, item]})) {
    $('template').close();
    if ($('editor').open && mode === 'library') {
      if (libraryOnly) batch = [];
      $('entry').hidden = true;
      showLibrary();
      renderBatch();
    }
    notice('Saved to library');
  }
};
function updateDay(changes) {
  const day = $('day').value;
  return save({...state, daily:{...state.daily, [day]:{...state.daily?.[day], ...changes}}});
}
$('water-form').onsubmit = event => {
  event.preventDefault();
  const water = state.daily?.[$('day').value]?.water ?? [];
  updateDay({water:[...water, event.target.elements.ml.valueAsNumber]});
};
$('undo-water').onclick = () => {
  const water = state.daily?.[$('day').value]?.water ?? [];
  updateDay({water:water.slice(0, -1)});
};
$('note-form').onsubmit = event => {
  event.preventDefault();
  if (updateDay({note:event.target.elements.note.value})) notice('Notes saved');
};
$('copy-form').onsubmit = event => {
  event.preventDefault();
  const day = event.target.elements.destination.value;
  const from = $('day').value;
  const foods = state.entries.filter(row => row.day === from);
  if (day === from || !foods.length) {
    notice(day === from ? 'Choose a different date.' : 'There are no foods to copy.');
    return;
  }
  const copies = foods.map(row => ({...row, day, id:crypto.randomUUID()}));
  if (save({...state, entries:[...state.entries, ...copies]})) {
    $('day').value = day;
    render();
    notice('Foods copied to ' + day);
  }
};
function showLibrary() {
  const list = $('results');
  list.replaceChildren();
  const library = state.library ?? [];
  if (!library.length) list.textContent = 'Log foods, then select Save meal or recipe in the diary.';
  for (const item of library) {
    const row = document.createElement('div');
    row.className = 'line';
    const add = button(item.name + (item.kind === 'recipe' ? ' · Recipe' : ' · Meal'), () => {
      if (libraryOnly) { openTemplate(item.rows, item); return; }
      if (item.kind === 'recipe') {
        const totals = sum(item.rows);
        fill({name:item.name, unit:'recipe serving', source:'Saved recipe', ...Object.fromEntries(
          keys.map((key, index) => [key, totals[index] / item.servings])
        )});
      } else {
        batch.push(...item.rows.map(food => ({...food, id:crypto.randomUUID(), day:$('day').value, meal:$('meal').value})));
        $('entry').hidden = true;
        renderBatch();
      }
    }, 'food');
    const remove = button('Delete', () => {
      if (confirm('Delete ' + item.name + ' from the library?') &&
          save({...state, library:library.filter(saved => saved.id !== item.id)})) {
        $('entry').hidden = true;
        showLibrary();
          renderBatch();
      }
    });
    remove.setAttribute('aria-label', 'Delete saved ' + item.name);
    row.append(add, button('Edit', () => openTemplate(item.rows, item)), remove);
    list.append(row);
  }
}
$('editor').onclose = () => { request?.abort(); speech?.abort(); stopCamera(); };
function stopCamera() {
  cameraSession?.stream?.getTracks().forEach(track => track.stop());
  cameraSession = undefined;
  $('camera-preview').srcObject = null;
  $('camera-preview').hidden = true;
  $('camera').textContent = 'Use live camera';
}
$('camera').onclick = async () => {
  if (cameraSession) { stopCamera(); return; }
  const session = cameraSession = {};
  $('camera').textContent = 'Stop camera';
  const video = $('camera-preview');
  try {
    const stream = await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}}, audio:false});
    if (cameraSession !== session) { stream.getTracks().forEach(track => track.stop()); return; }
    session.stream = stream;
    video.srcObject = stream;
    video.hidden = false;
    await video.play();
    const detector = new BarcodeDetector();
    while (cameraSession === session) {
      const codes = await detector.detect(video);
      if (cameraSession !== session) return;
      const code = codes.find(item => /^[0-9]{8,14}$/.test(item.rawValue));
      if (code) {
        stopCamera();
        $('query').value = code.rawValue;
        $('lookup').requestSubmit();
        return;
      }
      await new Promise(resolve => setTimeout(resolve, 240));
    }
  } catch {
    if (cameraSession !== session) return;
    stopCamera();
    $('results').textContent = 'Live camera unavailable. Try a package photo or type the barcode.';
  }
};
$('voice').onclick = () => {
  if (speech) return;
  speech = new SpeechRecognition();
  speech.lang = document.documentElement.lang;
  speech.onend = () => { speech = undefined; $('voice').textContent = 'Speak food name'; };
  speech.onerror = event => {
    if (event.error !== 'aborted') $('results').textContent = 'Speech unavailable. Type a food name to search.';
  };
  speech.onresult = event => {
    if (mode !== 'search' || !$('editor').open) return;
    $('query').value = event.results[0][0].transcript.trim().replace(/[.!?]$/, '');
    $('lookup').requestSubmit();
  };
  try { speech.start(); $('voice').textContent = 'Listening…'; }
  catch { speech = undefined; $('results').textContent = 'Could not start speech recognition.'; }
};
$('scan').onchange = async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  const results = $('results');
  results.textContent = 'Reading barcode…';
  try {
    if (file.size > 20_000_000) throw Error();
    const bitmap = await createImageBitmap(file);
    try {
      const codes = await new BarcodeDetector().detect(bitmap);
      if (mode !== 'barcode' || !$('editor').open) return;
      const code = codes.find(item => /^[0-9]{8,14}$/.test(item.rawValue));
      if (!code) throw Error();
      $('query').value = code.rawValue;
      $('lookup').requestSubmit();
    } finally { bitmap.close(); }
  } catch {
    if (mode === 'barcode' && $('editor').open) results.textContent = 'No barcode read. Try a clearer photo or type the code.';
  }
};
$('lookup').onsubmit = async e => {
  e.preventDefault();
  request?.abort();
  const controller = request = new AbortController();
  const query = $('query').value.trim();
  if (!query) return;
  $('entry').hidden = true;
  renderBatch();
  $('results').innerHTML = '<span role="status">Searching…</span><div class="skeleton"></div><div class="skeleton"></div>';
  const timeout = setTimeout(() => controller.abort('timeout'), 12000);
  try {
    let rows;
    if (mode === 'barcode') {
      const response = await fetch('https://world.openfoodfacts.org/api/v3/product/' + encodeURIComponent(query) + '?fields=product_name,nutriments', {signal:controller.signal});
      if (!response.ok && response.status !== 404) throw Error();
      const {product} = response.ok ? await response.json() : {};
      const n = product?.nutriments;
      rows = product?.product_name && n && ['energy-kcal','proteins','carbohydrates','fat'].every(k => Number.isFinite(n[k + '_100g'])) ? [{
        name:product.product_name, unit:'100 g', kcal:n['energy-kcal_100g'], protein:n.proteins_100g, carbs:n.carbohydrates_100g, fat:n.fat_100g, source:'Open Food Facts (ODbL)'
      }] : [];
    } else {
      const load = async path => {
        const response = await fetch(path, {signal:controller.signal});
        if (!response.ok) throw Error();
        return response.json();
      };
      const catalogs = await Promise.allSettled([load('restaurant-catalog.json'), load('catalog.json'), load('survey-catalog.json')]);
      const catalog = catalogs.flatMap(result => result.status === 'fulfilled' ? result.value : []);
      if (!catalog.length) throw Error();
      const phrases = query.toLowerCase().split(/[,;\n]|\s+and\s+/).map(value => value.trim()).filter(Boolean).slice(0, 8);
      const matches = phrase => catalog.filter(row => phrase.split(/\s+/).every(term => row.name.toLowerCase().includes(term)));
      const normalized = query.toLowerCase().replace(/[’']/g, '');
      const direct = catalog.filter(row => normalized.split(/\s+/).every(term =>
        row.name.toLowerCase().replace(/[’']/g, '').includes(term)
      ));
      rows = direct.slice(0, 30);
      if (!rows.length && phrases.length > 1) {
        rows = [...new Set(phrases.flatMap(phrase => matches(phrase).slice(0, 5)))];
      }
    }
    if (!controller.signal.aborted) showResults(rows);
  } catch {
    if (!controller.signal.aborted || controller.signal.reason === 'timeout') $('results').textContent = 'Lookup unavailable. Try again or use Quick add.';
  } finally { clearTimeout(timeout); }
};
function readFood() {
  const form = new FormData($('entry'));
  const name = form.get('name').trim();
  if (!name || !$('day').value) { $('entry').elements.namedItem('name').focus(); return; }
  const row = {id:editing || crypto.randomUUID(), day:$('day').value, meal:$('meal').value, name, amount:Number(form.get('amount')), unit:origin.unit ?? 'serving', source:origin.source ?? 'Manual entry', time:form.get('time')};
  if (origin.sourceUrl) row.sourceUrl = origin.sourceUrl;
  for (const key of keys) row[key] = Number(form.get(key));
  return {...row, favorite:form.has('favorite')};
}
function renderBatch() {
  $('pending').hidden = !batch.length;
  $('save-food').hidden = $('entry').hidden && !batch.length;
  $('save-food').textContent = libraryOnly ? 'Save to library' : 'Save Food';
  $('pending-foods').replaceChildren(...batch.map((row, index) => {
    const item = document.createElement('li');
    item.append(row.name + (libraryOnly ? ' ' : ' · ' + row.meal + ' '), button('Remove', () => {
      batch.splice(index, 1);
      renderBatch();
    }));
    return item;
  }));
}
function saveFoods(rows) {
  const favorites = [...(state.favorites ?? [])];
  const signature = row => JSON.stringify([row.name, row.unit, ...keys.map(key => row[key])]);
  const entries = rows.map(({favorite, ...row}) => {
    if (favorite && !favorites.some(item => signature(item) === signature(row))) favorites.push(row);
    return row;
  });
  const next = editing ? state.entries.map(row => row.id === editing ? entries[0] : row) : [...state.entries, ...entries];
  if (save({...state, entries:next, favorites})) { $('editor').close(); notice('Saved to diary'); }
}
function saveLibraryFoods(rows) {
  if (batch.length) {
    mode = 'library';
    openTemplate(rows);
    return;
  }
  const {name, unit, source, sourceUrl, amount, ...food} = rows[0];
  const saved = {name, unit, source, sourceUrl, amount, ...Object.fromEntries(keys.map(key => [key, food[key]]))};
  const favorites = state.favorites ?? [];
  if (favorites.some(item => item.name === name && item.unit === unit && keys.every(key => item[key] === saved[key]))) {
    setMode('favorites');
  } else if (save({...state, favorites:[...favorites, saved]})) setMode('favorites');
}
$('queue-food').onclick = () => {
  if (!$('entry').reportValidity()) return;
  const food = readFood();
  if (!food) return;
  batch.push(food);
  setMode(mode === 'manual' ? 'search' : mode);
};
$('save-food').onclick = () => {
  if (!$('entry').hidden) $('entry').requestSubmit();
  else if (batch.length) (libraryOnly ? saveLibraryFoods : saveFoods)(batch);
};
$('entry').onsubmit = e => {
  e.preventDefault();
  const food = readFood();
  if (food) (libraryOnly ? saveLibraryFoods : saveFoods)([...batch, food]);
};
$('remove').onclick = () => {
  if (confirm('Delete this diary entry?') && save({...state, entries:state.entries.filter(row => row.id !== editing)})) $('editor').close();
};
$('day').onchange = () => { if (!$('day').value) $('day').value = date(new Date()); render(); };
for (const [id, delta] of [['previous', -1], ['next', 1]]) $(id).onclick = () => {
  const d = new Date($('day').value + 'T12:00:00');
  d.setDate(d.getDate() + delta);
  $('day').value = date(d);
  render();
};
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => $(b.dataset.close).close());
$('settings').onclick = () => {
  keys.forEach((key,i) => $('goals').elements.namedItem(key).value = state.goals[i]);
  $('preferences').showModal();
};
$('goals').onsubmit = e => {
  e.preventDefault();
  if (save({...state, goals:keys.map(key => Number(e.target.elements.namedItem(key).value))})) $('preferences').close();
};
function download(contents, type, extension) {
  const url = URL.createObjectURL(new Blob([contents], {type}));
  Object.assign(document.createElement('a'), {href:url, download:'momentum-' + date(new Date()) + '.' + extension}).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
$('export').onclick = () => download(JSON.stringify(state, null, 2), 'application/json', 'json');
$('export-csv').onclick = () => {
  const cell = value => {
    let text = String(value);
    if (typeof value === 'string' && /^[\s]*[=+@-]|^[\t\r\n]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  };
  const records = [['Date','Meal','Time eaten','Food','Portions','Unit','Calories','Protein (g)','Carbs (g)','Fat (g)','Source']];
  for (const row of state.entries) records.push([row.day,row.meal,row.time ?? '',row.name,row.amount,row.unit,...keys.map(key => row[key] * row.amount),row.source]);
  download('\ufeff' + records.map(row => row.map(cell).join(',')).join('\r\n'), 'text/csv;charset=utf-8', 'csv');
};
$('restore').onchange = async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    if (file.size > 5_000_000) throw Error();
    const backup = JSON.parse(await file.text());
    const ids = new Set();
    const numeric = (n, min, max) => Number.isFinite(n) && n >= min && n <= max;
    if (backup.daily !== undefined && (!backup.daily || typeof backup.daily !== 'object' || Array.isArray(backup.daily) ||
        !Object.entries(backup.daily).every(([day, log]) => /^\d{4}-\d{2}-\d{2}$/.test(day) && log &&
          (log.note === undefined || typeof log.note === 'string' && log.note.length <= 2000) &&
          (log.water === undefined || Array.isArray(log.water) && log.water.every(ml => Number.isInteger(ml) && numeric(ml,1,10000)))))) throw Error();
    const validNutrition = row => row && ['name','unit','source'].every(k => typeof row[k] === 'string' && row[k].length <= 500) &&
      row.name.trim() && numeric(row.amount,.01,1000) && keys.every(k => numeric(row[k],0,100000));
    if (backup.favorites !== undefined && (!Array.isArray(backup.favorites) || !backup.favorites.every(validNutrition))) throw Error();
    const libraryIds = new Set();
    if (backup.library !== undefined && (!Array.isArray(backup.library) || !backup.library.every(item => {
      if (!item || typeof item.id !== 'string' || !item.id || libraryIds.has(item.id) ||
          typeof item.name !== 'string' || !item.name.trim() || item.name.length > 160 ||
          !['meal','recipe'].includes(item.kind) || !Number.isInteger(item.servings) ||
          !numeric(item.servings,1,1000) || !Array.isArray(item.rows) || !item.rows.length ||
          !item.rows.every(validNutrition)) return false;
      libraryIds.add(item.id);
      return true;
    }))) throw Error();
    if (!Array.isArray(backup.goals) || backup.goals.length !== 4 || !backup.goals.every(n => numeric(n,1,100000)) ||
        !Array.isArray(backup.entries) || !backup.entries.every(row => {
          if (!validNutrition(row) || !['id','day','meal'].every(k => typeof row[k] === 'string' && row[k].length <= 500) ||
              !row.id || ids.has(row.id) || !/^\d{4}-\d{2}-\d{2}$/.test(row.day) || ![...meals,...legacySnacks].includes(row.meal) ||
              (row.time && (typeof row.time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(row.time))) ||
              !row.name.trim()) return false;
          ids.add(row.id);
          return true;
        })) throw Error();
    if (confirm('Replace this browser’s diary and goals with this backup?') && save(normalizeMeals(backup))) { $('preferences').close(); notice('Backup restored'); }
  } catch { notice('This is not a valid Momentum backup.'); }
};
const previewPortion = $('preview-portion');
function updatePreview() {
  const grams = previewPortion.valueAsNumber;
  $('preview-energy').value = number(89 * grams / 100);
  $('preview-weight').value = grams + ' g';
  $('preview-dial').style.setProperty('--dial-fill', grams / 2.5 + '%');
}
previewPortion.addEventListener('input', updatePreview);
updatePreview();
render();
