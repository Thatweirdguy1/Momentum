import {keys, labels, extraNutrients, extras, mainMeals, meals, macroEnergy, legacySnacks, normalizeMeals, storageKey, recipeDraftKey, initial, goalsFor, energyGoal, mealName, netCarbEstimate, newId, recipeIngredientRows, waterUnits, waterAmountMl} from './nutrition-data.js';
const $ = id => document.getElementById(id);
const weekdays = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const measurementTypes = {weight:['Weight','kg'], waist:['Waist','cm'], hips:['Hips','cm'], neck:['Neck','cm']};
let state = normalizeMeals(JSON.parse(localStorage.getItem(storageKey) || 'null') || initial);
let editing, origin, mode, request;
let editingFavorite;
let batch = [];
let libraryOnly = false;
let creatingRecipe = false;
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let speech;
let spokenQuery;
let cameraSession;
let barcodeLibrary;
let searchTimer;
let catalogCache;
const number = n => Number(n.toFixed(1)).toLocaleString();
const date = d => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
$('day').value = date(new Date());
const linkedDate = new URLSearchParams(location.search).get('date');
if (linkedDate && /^\d{4}-\d{2}-\d{2}$/.test(linkedDate)) {
  $('day').value = linkedDate;
  if (!$('day').value) $('day').value = date(new Date());
}
const button = (label, click, cls = '') => Object.assign(document.createElement('button'), {textContent:label, onclick:click, className:cls, type:'button'});
const sum = rows => keys.map(k => rows.reduce((total, row) => total + row[k] * row.amount, 0));
let noticeTimer;
function notice(message) {
  $('notice').textContent = message;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => $('notice').textContent = '', 3800);
}
function save(next) {
  if (next.daily && next.daily === state.daily && next.entries !== state.entries) {
    const before = new Set(state.entries);
    const after = new Set(next.entries);
    const changed = [...state.entries.filter(row=>!after.has(row)), ...next.entries.filter(row=>!before.has(row))];
    const dates = new Set(changed.map(row=>row.day).filter(day=>next.daily[day]?.completed === true));
    if (dates.size) {
      next = {...next, daily:{...next.daily}};
      for (const day of dates) next.daily[day] = {...next.daily[day], completed:false};
    }
  }
  try { localStorage.setItem(storageKey, JSON.stringify(next)); }
  catch { notice('Could not save. Your previous diary is intact.'); return false; }
  state = next;
  render();
  return true;
}
function render() {
  $('open-nutrition').href = 'nutrition.html?date=' + encodeURIComponent($('day').value);
  const entries = state.entries.filter(row => row.day === $('day').value);
  renderNutrients(entries);
  const log = state.daily?.[$('day').value];
  const completed = log?.completed === true && entries.length > 0;
  $('finish-diary').textContent = completed ? 'Reopen diary' : 'Complete diary';
  $('finish-diary').disabled = !completed && (!entries.length || $('day').value > date(new Date()));
  $('diary-completion').textContent = completed ? 'Diary complete. Editing food reopens this date.' : '';
  renderWater(log?.water ?? []);
  const notes = $('note-form').elements.note;
  if (notes.dataset.day !== $('day').value || document.activeElement !== notes) notes.value = log?.note ?? '';
  notes.dataset.day = $('day').value;
  renderHistory();
  renderActivity();
  renderPlan();
  const totals = sum(entries);
  const weekday = new Date($('day').value + 'T12:00:00').getDay();
  const targets = state.goalDays?.[weekday];
  const goals = goalsFor(state, $('day').value);
  const calorieGoal = energyGoal(state, $('day').value);
  for (const select of [$('meal'), $('plan-form').elements.meal]) {
    for (const option of select.options) option.text = mealName(state,option.value);
  }
  const mealGoals = targets?.meals ?? state.mealGoals ?? {};
  const balance = calorieGoal - totals[0];
  $('remaining').textContent = number(Math.abs(balance));
  $('energy-label').textContent = balance < 0 ? 'kcal over goal' : 'kcal remaining';
  $('energy-detail').textContent = number(totals[0]) + ' / ' + number(calorieGoal) + ' kcal logged';
  $('ring').style.setProperty('--progress', Math.min(100, totals[0] / calorieGoal * 100) + '%');
  $('macros').replaceChildren(...labels.slice(1).map((label, j) => {
    const i = j + 1, row = document.createElement('div');
    row.textContent = label + ' · ' + number(totals[i]) + ' / ' + number(goals[i]) + ' g';
    const bar = Object.assign(document.createElement('progress'), {max:goals[i] || 1, value:totals[i]});
    bar.setAttribute('aria-label', label);
    row.append(bar);
    return row;
  }));
  const dashboard = state.dashboardMode;
  const supplemental = dashboard === 'heart' ? ['sodium','saturatedFat'] : dashboard === 'carb' ? ['fiber','sugar'] : [];
  for (const key of supplemental) {
    const [label,unit] = extraNutrients[key];
    const known = entries.filter(row=>Number.isFinite(row[key]));
    const line = document.createElement('p');
    line.textContent = label + ' · ' + (known.length ? number(known.reduce((total,row)=>total+row[key]*row.amount,0))+' '+unit : 'No data') +
      (known.length<entries.length ? ' ('+known.length+'/'+entries.length+' foods)' : '');
    $('macros').append(line);
  }
  if (dashboard === 'carb') {
    const estimate = netCarbEstimate(entries);
    const line = document.createElement('p');
    line.textContent = estimate.count ? 'Carbs minus fiber · '+number(estimate.grams)+' g ('+estimate.count+'/'+entries.length+' foods)' : 'Carbs minus fiber · No comparable data';
    $('macros').append(line);
  }
  $('meals').replaceChildren(...meals.map((meal, index) => {
    const rows = entries.filter(row => row.meal === meal).sort((a,b) => (a.time || '99').localeCompare(b.time || '99'));
    const section = document.createElement('section');
    section.className = 'meal-section';
    section.style.setProperty('--meal-order', index);
    const head = document.createElement('div');
    head.className = 'meal-head';
    const title = document.createElement('h2');
    const calories = sum(rows)[0];
    title.textContent = mealName(state,meal) + (rows.length || mealGoals[meal] ?
      ' · ' + number(calories) + (mealGoals[meal] ? ' / ' + number(mealGoals[meal]) : '') + ' kcal' : '');
    head.append(title);
    section.append(head);
    if (rows.length) {
      const breakdown = document.createElement('p');
      breakdown.textContent = sum(rows).slice(1).map((value, i) => labels[i + 1] + ' ' + number(value) + ' g').join(' · ');
      section.append(breakdown);
    }
    if (rows.length) {
      const actions = document.createElement('div');
      actions.className='line meal-actions';
      actions.append(button('Save meal or recipe', () => openTemplate(rows)),button('Copy meal',()=>openMealCopy(meal,rows)));
      section.append(actions);
    }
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
let mealCopy;
function openMealCopy(meal,rows) {
  const form = $('copy-meal-form');
  mealCopy = {day:$('day').value,meal,rows};
  form.elements.day.value = mealCopy.day;
  form.elements.meal.replaceChildren(...meals.map(value=>new Option(mealName(state,value),value)));
  form.elements.meal.value = meal;
  $('copy-meal-status').textContent = '';
  $('copy-meal').showModal();
}
$('copy-meal-form').onsubmit = event => {
  event.preventDefault();
  const day = event.target.elements.day.value;
  const meal = event.target.elements.meal.value;
  if (day===mealCopy.day && meal===mealCopy.meal) {
    $('copy-meal-status').textContent = 'Choose a different date or meal.';
    return;
  }
  const entries = mealCopy.rows.map(row=>({...row, id:newId(), day, meal}));
  if (save({...state, entries:[...state.entries,...entries]})) {
    $('copy-meal').close();
    notice('Meal copied');
  }
};
function renderActivity() {
  const day = $('day').value;
  const activities = state.exercise?.[day] ?? [];
  const minutes = activities.reduce((total, row) => total + row.minutes, 0);
  const recorded = activities.filter(row => Number.isFinite(row.kcal));
  const kcal = recorded.reduce((total, row) => total + row.kcal, 0);
  $('exercise-total').textContent = minutes + ' min logged' + (recorded.length ? ' · ' + number(kcal) + ' kcal reported' : '');
  $('exercise-list').replaceChildren(...activities.map((row, index) => {
    const item = document.createElement('li');
    item.append(row.name + ' · ' + row.minutes + ' min ', button('Remove', () => save({...state,
      exercise:{...state.exercise,[day]:activities.filter((_,i) => i !== index)}
    })));
    return item;
  }));
  const kind = $('measurement-form').elements.kind.value;
  const [label, unit] = measurementTypes[kind];
  const history = Object.entries(state.measurements ?? {}).filter(([,values]) => Number.isFinite(values[kind]))
    .sort(([a],[b]) => b.localeCompare(a)).slice(0, 8);
  $('measurement-history').replaceChildren(...history.map(([loggedDay, values]) => {
    const item = document.createElement('li');
    item.append(loggedDay + ' · ' + label + ' ' + number(values[kind]) + ' ' + unit + ' ', button('Remove', () => {
      const next = {...values};
      delete next[kind];
      save({...state, measurements:{...state.measurements,[loggedDay]:next}});
    }));
    return item;
  }));
}
function renderPlan() {
  const day = $('day').value;
  const library = state.library ?? [];
  const select = $('plan-form').elements.namedItem('item');
  const previous = select.value;
  select.replaceChildren(new Option(library.length ? 'Choose from your library' : 'Save a meal or recipe first', ''),
    ...library.map(item => new Option(item.name, item.id)));
  if (library.some(item => item.id === previous)) select.value = previous;
  const plans = state.plans?.[day] ?? [];
  $('plan-list').replaceChildren(...plans.map((plan, index) => {
    const item = document.createElement('li');
    const removePlan = () => ({...state.plans,[day]:plans.filter((_,i)=>i!==index)});
    item.append(mealName(state,plan.meal) + ' · ' + plan.name + ' × ' + number(plan.servings) + ' ', button('Log planned meal',()=>{
      const scaled = plan.rows.map(food=>({...food,day,meal:plan.meal,time:'',
        amount:food.amount * plan.servings / plan.yield}));
      // Split very large quantities so diary entries stay within backup validation bounds.
      const entries = scaled.flatMap(food=>{
        const count = Math.ceil(food.amount/1000);
        return Array.from({length:count},()=>({...food,id:newId(),amount:food.amount/count}));
      });
      if (entries.some(row=>row.amount<.01)) {notice('A planned portion is below the minimum loggable amount.');return;}
      if (save({...state,plans:removePlan(),entries:[...state.entries,...entries]})) notice('Planned meal logged');
    }), ' ', button('Remove', () => save({
      ...state, plans:removePlan()
    })));
    return item;
  }));
  const last = new Date(day + 'T12:00:00');
  last.setDate(last.getDate() + 6);
  const end = date(last);
  const shopping = new Map();
  for (const [plannedDay, scheduled] of Object.entries(state.plans ?? {})) {
    if (plannedDay < day || plannedDay > end) continue;
    for (const plan of scheduled) for (const food of plan.rows) {
      const key = food.name + ' · ' + food.unit;
      shopping.set(key, (shopping.get(key) ?? 0) + food.amount * plan.servings / plan.yield);
    }
  }
  const listState = state.daily?.[day];
  const checked = listState?.shoppingChecked ?? [];
  const custom = listState?.shoppingExtras ?? [];
  const rows = [...shopping].sort().map(([name,quantity])=>({key:'plan:'+name,title:name+' × '+number(quantity)}));
  rows.push(...custom.map(({id,name})=>({key:'extra:'+id,title:name,id})));
  $('shopping-list').replaceChildren(...rows.map(({key,title,id}) => {
    const item = document.createElement('li');
    const label = document.createElement('label');
    label.className = 'ingredient';
    const input = Object.assign(document.createElement('input'),{type:'checkbox',checked:checked.includes(key)});
    input.onchange = () => {
      if (updateDay({shoppingChecked:input.checked ? [...checked,key] : checked.filter(value=>value!==key)})) {
        $('shopping-list').querySelectorAll('input')[rows.findIndex(row=>row.key===key)]?.focus();
      }
    };
    label.append(input,title);
    item.append(label);
    if (id) item.append(button('Remove',()=>updateDay({
      shoppingExtras:custom.filter(extra=>extra.id!==id),shoppingChecked:checked.filter(value=>value!==key)
    })));
    return item;
  }));
  if (!rows.length) $('shopping-list').append(Object.assign(document.createElement('li'),{textContent:'Nothing on this list yet.'}));
  $('shopping-export').disabled = !rows.length;
  $('shopping-export').onclick = () => download('Shopping list · '+day+' to '+end+'\n\n'+
    rows.map(({key,title})=>(checked.includes(key)?'[x] ':'[ ] ')+title).join('\n'),'text/plain;charset=utf-8','txt','momentum-shopping');
}
$('shopping-add').onsubmit = event => {
  event.preventDefault();
  const name = event.target.elements.namedItem('itemName').value.trim();
  const items = state.daily?.[$('day').value]?.shoppingExtras ?? [];
  if (!name || items.length>=100) return;
  if (updateDay({shoppingExtras:[...items,{id:newId(),name}]})) event.target.reset();
};
$('plan-form').elements.meal.replaceChildren(...meals.map(meal => new Option(meal,meal)));
$('plan-form').onsubmit = event => {
  event.preventDefault();
  const day = $('day').value;
  const fields = event.target.elements;
  const item = (state.library ?? []).find(saved => saved.id === fields.namedItem('item').value);
  if (!item) return;
  const plan = {name:item.name, meal:fields.meal.value, servings:fields.servings.valueAsNumber,
    yield:item.kind === 'recipe' ? item.servings : 1, rows:item.rows};
  if (save({...state, plans:{...state.plans,[day]:[...(state.plans?.[day] ?? []),plan]}})) event.target.reset();
};
$('exercise-form').onsubmit = event => {
  event.preventDefault();
  const fields = event.target.elements;
  const day = $('day').value;
  const name = fields.namedItem('name').value.trim();
  if (!name) { fields.namedItem('name').focus(); return; }
  const entry = {name, minutes:fields.minutes.valueAsNumber};
  if (fields.kcal.value !== '') entry.kcal = fields.kcal.valueAsNumber;
  const rows = state.exercise?.[day] ?? [];
  if (save({...state, exercise:{...state.exercise,[day]:[...rows,entry]}})) event.target.reset();
};
$('measurement-form').elements.kind.onchange = renderActivity;
$('measurement-form').onsubmit = event => {
  event.preventDefault();
  const fields = event.target.elements;
  const day = $('day').value;
  const kind = fields.kind.value;
  if (save({...state, measurements:{...state.measurements,[day]:{
    ...state.measurements?.[day], [kind]:fields.namedItem('value').valueAsNumber
  }}})) fields.namedItem('value').value = '';
};
function renderNutrients(entries) {
  $('nutrient-report').replaceChildren(...extras.map(key => {
    const [label, unit] = extraNutrients[key];
    const known = entries.filter(row => Number.isFinite(row[key]));
    const details = document.createElement('details');
    const heading = document.createElement('summary');
    const amount = row => row[key] * row.amount;
    const total = known.reduce((sum, row) => sum + amount(row), 0);
    heading.textContent = label + ' · ' + (known.length ? number(total) + ' ' + unit : 'No data') +
      (known.length < entries.length ? ' · ' + known.length + '/' + entries.length + ' entries' : '');
    details.append(heading);
    if (known.length) {
      const list = document.createElement('ul');
      for (const row of known.sort((a,b) => amount(b) - amount(a)).slice(0, 5)) {
        const item = document.createElement('li');
        item.textContent = row.name + ' · ' + number(amount(row)) + ' ' + unit;
        list.append(item);
      }
      details.append(list);
    } else {
      const note = document.createElement('p');
      note.textContent = 'Values appear when a food record supplies this nutrient.';
      details.append(note);
    }
    return details;
  }));
}
const fastingDuration = ms => {
  const minutes = Math.floor(Math.max(0, ms) / 60000);
  return Math.floor(minutes / 60) + ' h ' + minutes % 60 + ' min';
};
function renderHistory() {
  const end = new Date($('day').value + 'T12:00:00');
  const week = Array.from({length:7}, (_, index) => {
    const day = new Date(end);
    day.setDate(end.getDate() - (6 - index));
    const foods = state.entries.filter(row => row.day === date(day));
    return {day, foods, totals:sum(foods)};
  });
  const logged = week.filter(({foods}) => foods.length);
  const averages = keys.map((_, i) => logged.reduce((total, row) => total + row.totals[i], 0) / (logged.length || 1));
  $('week-average').textContent = logged.length ?
    'Average on ' + logged.length + ' logged days: ' + number(averages[0]) + ' kcal · ' +
    labels.slice(1).map((label, i) => number(averages[i + 1]) + ' g ' + label.toLowerCase()).join(' · ') :
    'No food logged in these seven days.';
  $('week-history').replaceChildren(...week.map(({day, foods, totals}) => {
    const item = document.createElement('li');
    item.textContent = day.toLocaleDateString(undefined, {weekday:'short', month:'short', day:'numeric'}) +
      ' · ' + (foods.length ? number(totals[0]) + ' kcal' : 'No entries') +
      (foods.length && state.daily?.[date(day)]?.completed === true ? ' · Complete' : '');
    return item;
  }));
  renderFastStatus();
  $('fast-history').replaceChildren(...(state.fasts ?? []).slice(-7).reverse().map(({start, end:stop}) => {
    const item = document.createElement('li');
    item.textContent = new Date(start).toLocaleString() + ' · ' + fastingDuration(stop - start);
    return item;
  }));
}
function renderFastStatus() {
  const active = !!state.fastStart;
  $('start-fast').hidden = active;
  $('end-fast').hidden = !active;
  $('fast-status').textContent = active ?
    'Started ' + new Date(state.fastStart).toLocaleString() + ' · ' + fastingDuration(Date.now() - state.fastStart) + ' elapsed' :
    'No active fast.';
}
$('start-fast').onclick = () => { if (!state.fastStart) save({...state, fastStart:Date.now()}); };
$('end-fast').onclick = () => {
  if (!state.fastStart) return;
  save({...state, fastStart:null, fasts:[...(state.fasts ?? []), {start:state.fastStart, end:Math.max(state.fastStart, Date.now())}]});
};
setInterval(renderFastStatus, 60000);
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
  for (const key of extras) fields.namedItem(key).value = row[key] ?? '';
  $('extra-details').open = false;
  fields.amount.value = row.amount ?? 1;
  $('portion-measure').value = 'portion';
  $('portion-measure').parentNode.hidden = !gramsPerPortion();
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
    link.textContent = row.sourceUrl.includes('#page=') ? 'Open nutrition PDF' : 'Open nutrition source';
    source.append(' · ', link);
  }
  $('remove').hidden = !editing;
  $('queue-food').hidden = !!editing || !!editingFavorite;
  updatePortion();
  renderBatch();
}
for (const [key,[label,unit]] of Object.entries(extraNutrients)) {
  const field = document.createElement('label');
  field.textContent = label + ' (' + unit + ')';
  field.append(Object.assign(document.createElement('input'), {type:'number', name:key, min:0, max:100000, step:'any'}));
  $('extra-nutrients').append(field);
}
function gramsPerPortion() {
  const grams = Number(/^(\d+(?:\.\d+)?) g$/.exec(origin?.unit)?.[1]);
  return grams > 0 ? grams : 0;
}
function portionAmount() {
  const value = $('entry').elements.amount.valueAsNumber;
  return value / ($('portion-measure').value === 'grams' ? gramsPerPortion() : 1);
}
function updatePortion() {
  const grams = $('portion-measure').value === 'grams';
  const unit = origin?.unit ?? 'serving';
  $('portion-label').firstChild.textContent = grams ? 'Amount eaten (g)' : 'Portions (' + unit + ')';
  const field = $('entry').elements.amount;
  field.min = grams ? gramsPerPortion() * .01 : .01;
  field.max = grams ? gramsPerPortion() * 1000 : 1000;
  const calories = portionAmount() * $('entry').elements.namedItem('kcal').valueAsNumber;
  $('portion-total').textContent = Number.isFinite(calories) && calories >= 0 ? number(calories) + ' kcal at this amount' : '';
}
$('portion-measure').onchange = () => {
  const field = $('entry').elements.amount;
  if (Number.isFinite(field.valueAsNumber)) field.value = +(
    $('portion-measure').value === 'grams' ? field.valueAsNumber * gramsPerPortion() : field.valueAsNumber / gramsPerPortion()
  ).toFixed(8);
  updatePortion();
};
$('entry').addEventListener('input', updatePortion);
function showResults(rows) {
  $('search-status').textContent = rows.length ?
    'Showing ' + rows.length + (rows.length === 1 ? ' match' : ' matches') :
    'No matches. Try a shorter name, pick another source, or use Quick add.';
  $('results').replaceChildren(...rows.map((row, index) => {
    const item = button('', () => {
      $('results').hidden = true;
      $('search-status').hidden = true;
      $('back-results').hidden = false;
      $('query').blur();
      fill(row);
      $('entry').elements.amount.focus();
    }, 'food search-result');
    const badge = document.createElement('span');
    badge.className = 'result-icon';
    badge.textContent = row.source?.includes('nutrition sheet') ? '▤' : '◈';
    badge.setAttribute('aria-hidden','true');
    const body = document.createElement('span');
    const name = document.createElement('strong');
    name.textContent = row.name;
    const source = document.createElement('small');
    source.textContent = row.unit + ' · ' + (row.source ?? 'Manual entry') +
      (row.suggested ? ' · Suggested ' + number(row.amount) + ' portions' : '');
    body.append(name,source);
    const energy = document.createElement('span');
    energy.className = 'result-energy';
    energy.textContent = number(row.kcal) + ' kcal';
    item.append(badge, body, energy);
    item.style.setProperty('--row', Math.min(index, 7));
    if (libraryOnly) return item;
    const group = document.createElement('div');
    group.className = 'quick-result';
    const quick = button('Quick log',()=>{
      const {suggested,...food} = row;
      const entry = {...food, id:newId(), day:$('day').value, meal:$('meal').value,
        amount:row.amount ?? 1, time:''};
      if (save({...state,entries:[...state.entries,entry]})) {
        notice('Logged '+row.name+' to '+mealName(state,entry.meal));
      }
    });
    quick.setAttribute('aria-label','Quick log '+row.name+' ('+number(row.amount ?? 1)+' × '+row.unit+')');
    group.append(item,quick);
    return group;
  }));
}
function setMode(value) {
  clearTimeout(searchTimer);
  request?.abort();
  speech?.abort();
  stopCamera();
  editingFavorite = undefined;
  $('favorite-field').hidden = libraryOnly;
  mode = value;
  $('library-search-label').hidden = mode !== 'library';
  $('library-search').value = '';
  $('voice').hidden = mode !== 'search' || !SpeechRecognition;
  $('scan-label').hidden = mode !== 'barcode';
  $('camera').hidden = $('scan-label').hidden || !navigator.mediaDevices?.getUserMedia;
  $('results').replaceChildren();
  $('search-status').textContent = '';
  showResultList();
  $('entry').hidden = true;
  $('lookup').hidden = !['search','barcode'].includes(mode);
  $('catalog-field').hidden = mode !== 'search';
  $('query').value = '';
  $('query').placeholder = mode === 'barcode' ? 'Enter 8–14 digits' : 'Try banana, paneer, or Burger King';
  $('query').inputMode = mode === 'barcode' ? 'numeric' : 'search';
  $('query').pattern = mode === 'barcode' ? '[0-9]{8,14}' : '.+';
  $('query-label').textContent = mode === 'barcode' ? 'Enter package barcode' : 'Search foods by name';
  for (const b of $('modes').querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset.mode === mode);
  if (mode === 'manual') fill();
  if (mode === 'library') showLibrary();
  if (mode === 'favorites') {
    showResults(state.favorites ?? []);
    if (!state.favorites?.length) $('search-status').textContent = 'Use Keep in My Foods to save foods you log often.';
    for (const [index, result] of [...$('results').querySelectorAll('.search-result')].entries()) {
      const food = state.favorites[index];
      const edit = button('Edit in My Foods', () => {
        editingFavorite = food;
        $('favorite-field').hidden = true;
        $('results').hidden = true;
        $('back-results').hidden = false;
        fill(food);
        $('entry').elements.namedItem('name').focus();
      });
      edit.setAttribute('aria-label','Edit '+food.name+' in My Foods');
      const remove = button('Remove from My Foods', () => {
        if (save({...state, favorites:state.favorites.filter(item => item !== food)})) setMode('favorites');
      });
      remove.setAttribute('aria-label', 'Remove ' + food.name + ' from My Foods');
      const actions = document.createElement('div');
      actions.className = 'line';
      actions.append(edit,remove);
      (result.closest('.quick-result') ?? result).after(actions);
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
  if (mode === 'frequent') {
    const meal = $('meal').value;
    const grouped = new Map();
    for (const row of [...state.entries].reverse()) {
      if (!libraryOnly && row.meal!==meal) continue;
      const signature = JSON.stringify([row.name,row.unit,...keys.map(key=>row[key])]);
      if (grouped.has(signature)) grouped.get(signature).count++;
      else grouped.set(signature,{row,count:1});
    }
    const ranked = [...grouped.values()].sort((a,b)=>b.count-a.count).slice(0,25);
    showResults(ranked.map(({row})=>row));
    $('search-status').textContent = ranked.length ?
      'Most logged foods' + (libraryOnly ? '.' : ' for '+mealName(state,meal)+'.') :
      'Foods appear here after you log them.';
  }
  if (mode === 'search') $('search-status').textContent = 'Search foods, packaged products, and restaurant menus.';
  renderBatch();
}
function showResultList() {
  $('results').hidden = false;
  $('search-status').hidden = false;
  $('back-results').hidden = true;
}
$('back-results').onclick = () => {
  if (editingFavorite) { setMode('favorites'); return; }
  $('entry').hidden = true;
  showResultList();
  renderBatch();
  $('results').querySelector('button')?.focus();
};
function open(meal, row, onlyLibrary = false, recipe = false) {
  creatingRecipe = recipe;
  libraryOnly = onlyLibrary;
  batch = [];
  renderBatch();
  editing = row?.id;
  $('meal').value = meal;
  $('editor-title').textContent = recipe ? 'Create your own recipe' : libraryOnly ? 'Build your library' : row ? 'Edit food' : 'Log food';
  $('meal-field').hidden = libraryOnly;
  $('time-field').hidden = libraryOnly;
  $('favorite-field').hidden = libraryOnly;
  $('queue-food').textContent = libraryOnly ? 'Add ingredient' : 'Add to batch';
  $('modes').hidden = !!row;
  $('library-toggle').hidden = !!row;
  $('import-recipe').hidden = !libraryOnly;
  $('browse-recipes').hidden = !libraryOnly;
  $('library-import-label').hidden = !libraryOnly;
  $('meal-photo-label').hidden = !!row || libraryOnly || !['localhost','127.0.0.1'].includes(location.hostname);
  setMode(row ? 'manual' : libraryOnly && !recipe ? 'library' : 'search');
  if (recipe) $('search-status').textContent = 'Search for an ingredient or use Quick add. Review servings and cooking steps before saving.';
  if (row) fill(row);
  const route = recipe ? '#create-recipe' : libraryOnly ? '#food-library' : '#save-food';
  if (location.hash !== route) history.pushState({foodPage:true}, '', route);
  showFoodPage();
}
function foodPageOpen() { return !$('editor').hidden; }
function showFoodPage() {
  $('diary').hidden = true;
  $('editor').hidden = false;
  window.scrollTo({top:0, behavior:'instant'});
  $('editor-title').focus();
}
function hideFoodPage() {
  if (!foodPageOpen()) return;
  clearTimeout(searchTimer);
  request?.abort();
  speech?.abort();
  stopCamera();
  $('editor').hidden = true;
  $('diary').hidden = false;
}
function routeFoodPage() {
  if (location.hash === '#edit-recipe-copy') {
    history.replaceState(null,'','#food-library');
    open('Breakfast',undefined,true);
    try {
      const draft = JSON.parse(sessionStorage.getItem(recipeDraftKey) || 'null');
      sessionStorage.removeItem(recipeDraftKey);
      if (!draft || draft.kind !== 'recipe' || typeof draft.name !== 'string' || !draft.name.trim() || draft.name.length>160 ||
          !Number.isInteger(draft.servings) || draft.servings<1 || draft.servings>1000 ||
          !Array.isArray(draft.rows) || draft.rows.length>500 || !draft.rows.every(row=>validIngredient(row,true)) ||
          (draft.sourceUrl!==undefined && !validRecipeUrl(draft.sourceUrl))) throw Error();
      openTemplate(draft.rows,{...draft,id:undefined,method:String(draft.method ?? '').slice(0,4000)});
    } catch { notice('Recipe copy unavailable. Open it again from Momentum Recipes.'); }
    return;
  }
  if ($('template').open) $('template').close();
  if (['#save-food','#food-library','#create-recipe'].includes(location.hash)) {
    const recipe = location.hash === '#create-recipe';
    const library = location.hash !== '#save-food';
    if (!foodPageOpen() || creatingRecipe !== recipe || libraryOnly !== library) open('Breakfast', undefined, library, recipe);
  } else {
    hideFoodPage();
    if (location.hash === '#diary') $('diary').scrollIntoView();
  }
}
function closeFoodPage() {
  history.replaceState(null, '', '#diary');
  routeFoodPage();
  $('open-food').focus({preventScroll:true});
}
$('back-diary').onclick = event => { event.preventDefault(); closeFoodPage(); };
window.addEventListener('hashchange', routeFoodPage);
window.addEventListener('pagehide', stopCamera);
$('open-food').onclick = () => {
  const hour = new Date().getHours();
  open(mainMeals[hour < 11 ? 0 : hour < 16 ? 1 : 2]);
};
$('open-library').onclick = () => open('Breakfast', undefined, true);
$('print-diary').onclick = () => window.print();
$('modes').onclick = e => { if (e.target.dataset.mode) setMode(e.target.dataset.mode); };
$('meal').onchange = () => { if (mode==='frequent' && $('entry').hidden) setMode('frequent'); };
$('library-toggle').onclick = () => setMode('library');
$('import-recipe').onclick = () => {
  $('import-recipe-form').reset();
  $('recipe-import-status').textContent = '';
  $('recipe-import').showModal();
};
function structuredRecipe(text) {
  const embedded = [...text.matchAll(/<script\b[^>]*\btype\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script\s*>/gi)];
  const candidates = embedded.length ? embedded.map(match => match[1]) : [text];
  for (const candidate of candidates) {
    let pending;
    try { pending = [JSON.parse(candidate)]; } catch { continue; }
    while (pending.length) {
      const value = pending.pop();
      if (Array.isArray(value)) pending.push(...value);
      else if (value && typeof value === 'object') {
        if ([value['@type']].flat().some(type => typeof type === 'string' && /(?:^|\/)Recipe$/.test(type))) return value;
        if (value['@graph']) pending.push(value['@graph']);
        if (value.mainEntity) pending.push(value.mainEntity);
      }
    }
  }
}
$('import-recipe-form').onsubmit = async event => {
  event.preventDefault();
  const status = $('recipe-import-status');
  const form = event.target;
  if (form.querySelector('button[type=submit], button.primary').disabled) return;
  const submit = form.querySelector('button.primary');
  let text = form.elements.data.value.trim();
  let sourceUrl;
  if (!text) {
    try {
      const url = new URL(form.elements.url.value.trim());
      if (url.protocol !== 'https:' || url.username || url.password) throw Error();
      sourceUrl = url.href;
    } catch {
      status.textContent = 'Enter a public HTTPS recipe URL or paste recipe data.';
      return;
    }
    status.textContent = 'Fetching recipe…';
    submit.disabled = true;
    try {
      const response = await fetch(sourceUrl,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(10000)});
      if (!response.ok || !response.body) throw Error();
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let size = 0;
      for (;;) {
        const {value,done} = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 2000000) { await reader.cancel(); throw Error(); }
        text += decoder.decode(value,{stream:true});
      }
      text += decoder.decode();
    } catch {
      status.textContent = 'Could not read that URL. If the site blocks browser access, paste its recipe data instead.';
      form.querySelector('details').open = true;
      return;
    } finally { submit.disabled = false; }
  }
  const recipe = structuredRecipe(text);
  const name = typeof recipe?.name === 'string' ? recipe.name.trim().slice(0,160) : '';
  const row = {name, unit:'published serving', amount:1, source:'Imported recipe nutrition', sourceUrl};
  const data = recipe?.nutrition;
  const fields = [['kcal','calories','kcal|calories?'],['protein','proteinContent','g|grams?'],
    ['carbs','carbohydrateContent','g|grams?'],['fat','fatContent','g|grams?']];
  for (const [key, field, units] of fields) {
    const value = data?.[field];
    const suffix = {protein:'protein',carbs:'carbs|carbohydrates?',fat:'fat'}[key];
    row[key] = typeof value === 'number' ? value :
      Number(new RegExp('^\\s*(\\d+(?:\\.\\d+)?)\\s*(?:' + units + ')' +
        (suffix ? '(?:\\s+(?:of\\s+)?(?:'+suffix+'))?' : '') + '\\s*$', 'i').exec(String(value))?.[1] ??
        (/^\d+(?:\.\d+)?$/.test(String(value).trim()) ? value : undefined));
  }
  const useIngredients = form.elements.ingredients.checked || !validNutrition(row);
  const rows = useIngredients ? recipeIngredientRows(recipe?.recipeIngredient) : [row];
  if (!name || !rows.length) {
    status.textContent = 'No usable nutrition or ingredient list found. Try another recipe.';
    return;
  }
  const publishedYield = recipe.recipeYield;
  const yieldMatch = /^(?:(?:serves|makes)\s+)?(\d{1,3})(?:\s+(?:servings?|portions?))?$/i
    .exec(String(Array.isArray(publishedYield) ? publishedYield[0] : publishedYield).trim());
  const servings = useIngredients ? Number(yieldMatch?.[1]) || 1 : 1;
  if (!$('recipe-import').open) return;
  $('recipe-import').close();
  openTemplate(rows, {name, kind:'recipe', servings, sourceUrl, needsYield:useIngredients && !Number(yieldMatch?.[1])});
};
let templateRows = [];
let editingTemplate;
let templateSource;
const templateForm = $('template-form');
const templateKind = templateForm.elements.namedItem('kind');
templateKind.onchange = () => {
  const recipe = templateKind.value === 'recipe';
  $('yield-label').hidden = !recipe;
  $('method-label').hidden = !recipe;
  updateRecipePreview();
};
function selectedIngredients() {
  const form = new FormData(templateForm);
  return form.getAll('ingredient').map(index => ({
    ...templateRows[index], amount:Number(form.get('ingredient-amount-' + index))
  }));
}
function updateRecipePreview() {
  const rows = selectedIngredients();
  const servings = templateKind.value === 'recipe' ? templateForm.elements.namedItem('yield').valueAsNumber : 1;
  const ready = rows.length > 0 && rows.every(validNutrition);
  const validYield = Number.isInteger(servings) && servings>=1 && servings<=1000;
  $('save-template').disabled = !ready || !validYield;
  $('recipe-preview').textContent = !rows.length ? 'Add at least one ingredient.' : !ready ?
    'Complete nutrition for every selected ingredient before saving.' : !validYield ?
    'Enter the number of servings this recipe makes.' :
    sum(rows).map((value,i)=>number(value/servings)+(i ? ' g '+labels[i].toLowerCase() : ' kcal')).join(' · ') + ' per serving';
}
templateForm.oninput = updateRecipePreview;
function openTemplate(rows, saved) {
  templateRows = [...rows];
  editingTemplate = saved?.id;
  templateSource = validRecipeUrl(saved?.sourceUrl) ? saved.sourceUrl : undefined;
  const link = $('template-source');
  link.hidden = !templateSource;
  if (templateSource) link.href = templateSource;
  else link.removeAttribute('href');
  $('template-source-note').textContent = templateSource ?
    (rows.some(row=>row.sourceUrl===templateSource) ? 'This copy starts with the publisher’s whole serving. Replace it with individual ingredients to make substitutions.' :
      rows.length ? 'Match the listed ingredients to foods or enter their nutrition, then review the batch yield.' :
        'Use the original recipe to add ingredients and quantities.') : '';
  templateForm.reset();
  if (saved) {
    templateForm.elements.namedItem('name').value = saved.name;
    templateKind.value = saved.kind;
    templateForm.elements.namedItem('yield').value = saved.needsYield ? '' : saved.servings;
    templateForm.elements.namedItem('method').value = saved.method ?? '';
  }
  closeIngredientPicker();
  renderTemplateRows();
  templateKind.onchange();
  $('template').showModal();
}
function renderTemplateRows(drafts = []) {
  const fieldset = $('ingredient-rows');
  fieldset.replaceChildren();
  templateRows.forEach((row, index) => {
    const label = document.createElement('label');
    label.className = 'ingredient';
    label.append(Object.assign(document.createElement('input'), {
      type:'checkbox', name:'ingredient', value:index, checked:drafts[index]?.checked ?? true
    }), row.name);
    const quantity = document.createElement('label');
    quantity.textContent = 'Portions of ' + row.name + ' (' + row.unit + ')';
    quantity.append(Object.assign(document.createElement('input'), {
      type:'number', name:'ingredient-amount-' + index, value:drafts[index]?.amount ?? row.amount, min:.01, max:1000, step:'any', required:true
    }));
    label.firstChild.onchange = () => {
      quantity.hidden = !label.firstChild.checked;
      quantity.lastChild.disabled = quantity.hidden;
    };
    label.firstChild.onchange();
    const replace = button('Replace',()=>openIngredientPicker(index));
    replace.setAttribute('aria-label','Replace '+row.name);
    const remove = button('Remove',()=>{
      const pending = ingredientDrafts();
      pending.splice(index,1);
      templateRows.splice(index,1);
      renderTemplateRows(pending);
      closeIngredientPicker();
      $('add-template-ingredient').focus();
    });
    remove.setAttribute('aria-label','Remove '+row.name);
    const group = document.createElement('div');
    group.className='recipe-ingredient';
    const actions = document.createElement('div');
    actions.className='line';
    actions.append(replace,remove);
    if (keys.some(key=>row[key]===undefined)) {
      actions.prepend(button('Complete nutrition',()=>openIngredientPicker(index,true)));
    }
    group.append(label,quantity,actions);
    fieldset.append(group);
  });
  updateRecipePreview();
}
function ingredientDrafts() {
  return templateRows.map((_,index)=>({
    checked:$('ingredient-rows').querySelectorAll('input[type=checkbox]')[index].checked,
    amount:templateForm.elements.namedItem('ingredient-amount-'+index).value
  }));
}
let pickerIndex = null;
let pickerVersion = 0;
function closeIngredientPicker() {
  pickerVersion++;
  $('ingredient-picker').hidden = true;
  $('ingredient-matches').replaceChildren();
  $('custom-ingredient').hidden = $('custom-ingredient').disabled = true;
}
function openIngredientPicker(index, custom = false) {
  closeIngredientPicker();
  pickerIndex = index;
  pickerVersion++;
  $('ingredient-picker').hidden = false;
  $('ingredient-query').value = '';
  $('ingredient-matches').replaceChildren();
  $('ingredient-status').textContent = index === null ? 'Choose an ingredient to add.' : 'Replacing '+templateRows[index].name;
  if (custom) $('ingredient-custom-open').click();
  else $('ingredient-query').focus();
}
$('add-template-ingredient').onclick = ()=>openIngredientPicker(null);
$('ingredient-cancel').onclick = closeIngredientPicker;
const customIngredient = $('custom-ingredient');
const customFields = ['name','unit',...keys];
$('ingredient-custom-open').onclick = () => {
  customIngredient.hidden = customIngredient.disabled = false;
  const row = templateRows[pickerIndex];
  for (const key of customFields) templateForm.elements.namedItem('custom-'+key).value = row?.[key] ?? '';
  templateForm.elements.namedItem('custom-name').focus();
};
function putIngredient(food) {
  const drafts = ingredientDrafts();
  const index = pickerIndex ?? templateRows.length;
  const keepAmount = pickerIndex !== null && templateRows[index].unit===food.unit;
  templateRows[index] = {...food,amount:1};
  drafts[index] = {checked:true,amount:keepAmount ? drafts[index].amount : '1'};
  closeIngredientPicker();
  renderTemplateRows(drafts);
  templateForm.elements.namedItem('ingredient-amount-'+index).focus();
}
$('ingredient-custom-use').onclick = () => {
  const fields = customFields.map(key=>templateForm.elements.namedItem('custom-'+key));
  if (!fields.every(field=>field.reportValidity())) return;
  const [name,unit,...nutrients] = fields;
  if (!name.value.trim() || !unit.value.trim() || nutrients.some(field=>!Number.isFinite(field.valueAsNumber))) {
    $('ingredient-status').textContent = 'Enter a name, a unit and all four nutrition values. Enter 0 for a known zero.';
    return;
  }
  const row = {name:name.value.trim(),unit:unit.value.trim(),source:'Custom ingredient',
    ...Object.fromEntries(keys.map((key,index)=>[key,nutrients[index].valueAsNumber]))};
  putIngredient(row);
};
$('ingredient-query').onkeydown = event => {
  if (event.key==='Enter') {
    event.preventDefault();
    $('ingredient-find').click();
  }
};
$('ingredient-find').onclick = async ()=>{
  const query = searchText($('ingredient-query').value);
  const status = $('ingredient-status');
  const results = $('ingredient-matches');
  results.replaceChildren();
  if (query.length<2) {status.textContent='Enter at least two characters.';return;}
  const version = ++pickerVersion;
  status.textContent='Searching…';
  try {
    const favorites = (state.favorites ?? []).map(food=>({food,name:searchText(food.name)}));
    const catalog = [...favorites,...await foodCatalog()];
    if (version!==pickerVersion || !$('template').open) return;
    const terms = query.split(' ');
    const matches = catalog.filter(row=>terms.every(term=>row.name.includes(term)))
      .sort((a,b)=>Number(b.name.startsWith(query))-Number(a.name.startsWith(query)) || a.name.length-b.name.length)
      .slice(0,12);
    status.textContent = matches.length ? 'Choose an ingredient below.' : 'No matches. Try a different name.';
    results.replaceChildren(...matches.map(({food})=>button(food.name+' · '+food.unit+' · '+food.source,()=>{
      putIngredient(food);
    },'food')));
  } catch {
    if (pickerVersion===version) status.textContent='Catalog unavailable. Try again.';
  }
};
templateForm.onsubmit = e => {
  e.preventDefault();
  const form = new FormData(templateForm);
  const name = form.get('name').trim();
  const rows = selectedIngredients();
  if (!name || !rows.length || !rows.every(validNutrition)) return;
  const item = {id:editingTemplate || newId(), name, kind:form.get('kind'), servings:Number(form.get('yield')), rows};
  if (item.kind === 'recipe' && form.get('method').trim()) item.method = form.get('method').trim();
  if (item.kind === 'recipe' && templateSource) item.sourceUrl = templateSource;
  const library = state.library ?? [];
  if (save({...state, library:editingTemplate ? library.map(saved => saved.id === editingTemplate ? item : saved) : [...library, item]})) {
    $('template').close();
    if (foodPageOpen() && mode === 'library') {
      if (libraryOnly) batch = [];
      if (creatingRecipe) {
        creatingRecipe = false;
        history.replaceState(null,'','#food-library');
        $('editor-title').textContent = 'Build your library';
      }
      $('library-search-label').hidden = false;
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
$('finish-diary').onclick = () => {
  const day = $('day').value;
  const completed = state.daily?.[day]?.completed === true;
  if ($('finish-diary').disabled) return;
  if (updateDay({completed:!completed})) notice(completed ? 'Diary reopened' : 'Diary complete');
};
function renderWater(water) {
  const [factor,unit,presets] = waterUnits[state.waterUnit] ?? waterUnits.ml;
  const format = ml => number(ml/factor)+' '+unit;
  const total = water.reduce((sum,ml)=>sum+ml,0);
  const goal = state.waterGoal;
  $('water-total').textContent = format(total) + (goal ? ' of '+format(goal) : ' logged');
  const progress = $('water-progress');
  progress.hidden = !goal;
  if (goal) {
    progress.max = goal;
    progress.value = total;
  }
  const amount = $('water-form').elements.ml;
  if (amount.dataset.unit!==unit) {
    amount.dataset.unit = unit;
    amount.min = factor===1 ? 1 : .1;
    amount.max = Math.floor(100000/factor)/10;
    amount.step = amount.min;
    amount.value = presets[1];
    $('water-presets').replaceChildren(...presets.map(value=>
      button('+ '+value+' '+unit,()=>addWater(value))));
  }
  $('water-unit').textContent = unit;
  $('water-entries').replaceChildren(...water.map((ml,index)=>{
    const row = document.createElement('li');
    const remove = button('Remove',()=>updateDay({water:water.filter((_,i)=>i!==index)}));
    remove.setAttribute('aria-label','Remove water entry '+(index+1)+' ('+format(ml)+')');
    row.append(format(ml),' ',remove);
    return row;
  }));
  $('undo-water').disabled = !water.length;
}
function addWater(amount) {
  const ml = waterAmountMl(amount,state.waterUnit);
  if (ml===undefined) return;
  const water = state.daily?.[$('day').value]?.water ?? [];
  updateDay({water:[...water,ml]});
}
$('water-form').onsubmit = event => {
  event.preventDefault();
  addWater(event.target.elements.ml.valueAsNumber);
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
  const from = $('day').value;
  const days = [...new Set(new FormData(event.target).getAll('destination'))];
  const foods = state.entries.filter(row => row.day === from);
  if (days.includes(from) || !foods.length) {
    notice(days.includes(from) ? 'Choose dates other than the source date.' : 'There are no foods to copy.');
    return;
  }
  const copies = days.flatMap(day => foods.map(row => ({...row, day, id:newId()})));
  if (save({...state, entries:[...state.entries, ...copies]})) {
    for (const label of $('copy-dates').querySelectorAll('[data-extra]')) label.remove();
    event.target.reset();
    $('day').value = days[0];
    render();
    notice(days.length === 1 ? 'Foods copied to ' + days[0] : 'Foods copied to ' + days.length + ' dates');
  }
};
$('add-copy-date').onclick = () => {
  const group = $('copy-dates');
  if (group.children.length >= 31) return;
  const label = document.createElement('label');
  label.dataset.extra = '';
  label.append('Additional date ', Object.assign(document.createElement('input'), {
    type:'date', name:'destination', required:true
  }), button('Remove date', () => label.remove()));
  group.append(label);
  label.querySelector('input').focus();
};
function showLibrary() {
  const list = $('results');
  list.replaceChildren();
  const library = state.library ?? [];
  if (!library.length) list.textContent = 'Log foods, then select Save meal or recipe in the diary.';
  const query = searchText($('library-search').value);
  const matches = query ? library.filter(item=>searchText([item.name,...item.rows.map(row=>row.name)].join(' ')).includes(query)) : library;
  if (library.length && !matches.length) list.textContent = 'No meals or recipes match this search.';
  for (const item of matches) {
    const row = document.createElement('div');
    row.className = 'line';
    const add = button(item.name + (item.kind === 'recipe' ? ' · Recipe' : ' · Meal'), () => {
      if (libraryOnly) { openTemplate(item.rows, item); return; }
      if (item.kind === 'recipe') {
        const totals = sum(item.rows);
        fill({name:item.name, unit:'recipe serving', source:'Saved recipe', sourceUrl:item.sourceUrl, ...Object.fromEntries(
          keys.map((key, index) => [key, totals[index] / item.servings])
        ), ...Object.fromEntries(extras.filter(key => item.rows.every(row => Number.isFinite(row[key]))).map(key => [
          key, item.rows.reduce((total,row) => total + row[key] * row.amount, 0) / item.servings
        ]))});
      } else {
        batch.push(...item.rows.map(food => ({...food, id:newId(), day:$('day').value, meal:$('meal').value})));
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
    row.append(add, button('Edit', () => openTemplate(item.rows, item)));
    if (item.kind === 'recipe') row.append(button('Copy & edit',()=>openTemplate(item.rows,{
      ...item,id:undefined,name:(item.name+' (copy)').slice(0,160)
    })));
    if (libraryOnly) {
      const share = button('Download',()=>download(JSON.stringify({format:'momentum-meal-v1',item:shareableMeal(item)},null,2),
        'application/json','json','momentum-meal'));
      share.setAttribute('aria-label','Download '+item.name);
      row.append(share);
    }
    row.append(remove);
    list.append(row);
  }
}
$('library-search').oninput = () => {
  if (mode === 'library') showLibrary();
};
function shareableMeal(item) {
  return {
    name:item.name, kind:item.kind, servings:item.servings,
    ...(typeof item.method === 'string' ? {method:item.method} : {}),
    ...(validRecipeUrl(item.sourceUrl) ? {sourceUrl:item.sourceUrl} : {}),
    rows:item.rows.map(row=>Object.fromEntries(['name','unit','source','amount',...keys,...extras]
      .filter(key=>row[key]!==undefined).map(key=>[key,row[key]])))
  };
}
function validRecipeUrl(value) {
  if (typeof value!=='string' || value.length>2000) return false;
  try {
    const url = new URL(value);
    return url.protocol==='https:' && !url.username && !url.password;
  } catch { return false; }
}
const validIngredient = (row, partial=false) => row && ['name','unit','source'].every(k=>typeof row[k]==='string' && row[k].length<=500) &&
  row.name.trim() && Number.isFinite(row.amount) && row.amount>=.01 && row.amount<=1000 &&
  keys.every(key=>partial && row[key]===undefined || Number.isFinite(row[key]) && row[key]>=0 && row[key]<=100000) &&
  extras.every(key=>row[key]===undefined || Number.isFinite(row[key]) && row[key]>=0 && row[key]<=100000);
const validNutrition = row => validIngredient(row);
$('library-import').onchange = async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  try {
    if (file.size > 2000000) throw Error();
    const {format,item} = JSON.parse(await file.text());
    if (format!=='momentum-meal-v1' || !item || typeof item.name!=='string' || !item.name.trim() || item.name.length>160 ||
        !['meal','recipe'].includes(item.kind) || !Number.isInteger(item.servings) || item.servings<1 || item.servings>1000 ||
        !Array.isArray(item.rows) || !item.rows.length || item.rows.length>500 || !item.rows.every(validNutrition) ||
        (item.method !== undefined && (typeof item.method !== 'string' || item.method.length>4000)) ||
        (item.sourceUrl!==undefined && !validRecipeUrl(item.sourceUrl))) throw Error();
    if (libraryOnly && foodPageOpen()) {
      const shared = shareableMeal(item);
      setMode('library');
      openTemplate(shared.rows, shared);
    }
  } catch { $('search-status').textContent = 'That file is not a valid Momentum meal or recipe.'; }
};
function stopCamera() {
  cameraSession?.stream?.getTracks().forEach(track => track.stop());
  cameraSession = undefined;
  $('camera-preview').srcObject = null;
  $('camera-preview').hidden = true;
  $('camera').textContent = 'Use live camera';
}
async function makeBarcodeDetector() {
  const formats = ['ean_13','ean_8','upc_a','upc_e'];
  if (window.BarcodeDetector) {
    try {
      return new BarcodeDetector({formats});
    } catch { /* Some browsers expose the API without these formats. */ }
  }
  barcodeLibrary ??= new Promise((resolve,reject) => {
    const script = document.createElement('script');
    script.src = new URL('./vendor/zxing-0.23.0.min.js', import.meta.url);
    script.onload = () => window.ZXing ? resolve(window.ZXing) : reject(Error('Barcode decoder unavailable'));
    script.onerror = () => { script.remove(); reject(Error('Barcode decoder unavailable')); };
    document.head.append(script);
  }).catch(error => { barcodeLibrary = undefined; throw error; });
  const zxing = await barcodeLibrary;
  const reader = new zxing.MultiFormatReader();
  reader.setHints(new Map([[zxing.DecodeHintType.POSSIBLE_FORMATS, formats.map(format => zxing.BarcodeFormat[format.toUpperCase()])]]));
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', {willReadFrequently:true});
  if (!context) throw Error('Canvas unavailable');
  return {
    detect(input) {
      const width = input.videoWidth || input.naturalWidth || input.width;
      const height = input.videoHeight || input.naturalHeight || input.height;
      if (!width || !height) return [];
      const scale = Math.min(1, 1400 / Math.max(width,height));
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      context.drawImage(input,0,0,canvas.width,canvas.height);
      const bitmap = new zxing.BinaryBitmap(new zxing.HybridBinarizer(new zxing.HTMLCanvasElementLuminanceSource(canvas)));
      try {
        return [{rawValue:reader.decodeWithState(bitmap).getText()}];
      } catch (error) {
        if (error instanceof zxing.ReaderException) return [];
        throw error;
      }
    }
  };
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
    const detector = await makeBarcodeDetector();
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
    if (mode !== 'search' || !foodPageOpen()) return;
    $('query').value = event.results[0][0].transcript.trim().replace(/[.!?]$/, '');
    spokenQuery = $('query').value;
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
    const detector = await makeBarcodeDetector();
    const url = URL.createObjectURL(file);
    try {
      const picture = new Image();
      picture.src = url;
      await picture.decode();
      const codes = await detector.detect(picture);
      if (mode !== 'barcode' || !foodPageOpen()) return;
      const code = codes.find(item => /^[0-9]{8,14}$/.test(item.rawValue));
      if (!code) throw Error();
      $('query').value = code.rawValue;
      $('lookup').requestSubmit();
    } finally { URL.revokeObjectURL(url); }
  } catch {
    if (mode === 'barcode' && foodPageOpen()) results.textContent = 'No barcode read. Try a clearer photo or type the code.';
  }
};
const searchText = value => value.normalize('NFKD').replace(/\p{M}|[’']/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const spokenNumbers = {a:1, an:1, one:1, two:2, three:3, four:4, five:5, six:6, seven:7, eight:8, nine:9, ten:10, half:.5};
function describedFoods(text) {
  return text.toLowerCase().replace(/^(?:i (?:ate|had)|log)\s+/,'').split(/[,;]|\s+and\s+/).slice(0,8).map(part => {
    const phrase = part.trim().replace(/\s+for (?:breakfast|lunch|dinner|a snack)$/,'');
    const result = /^(\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten|half|an?)\s+(?:(grams?|g|kilograms?|kg|ounces?|oz|servings?|portions?)\s+(?:of\s+)?)?(.+)$/.exec(phrase);
    if (!result) return {name:searchText(phrase)};
    const [,count,unit,name] = result;
    const amount = spokenNumbers[count] ?? Number(count);
    const weight = /^(?:gram|g$)/.test(unit ?? '') ? amount :
      /^(?:kilogram|kg$)/.test(unit ?? '') ? amount * 1000 :
      /^(?:ounce|oz$)/.test(unit ?? '') ? amount * 28.349523125 : undefined;
    return {name:searchText(name), amount, weight, unit};
  }).filter(item => item.name);
}
function foodCatalog() {
  if (!catalogCache) {
    const load = async path => {
      const response = await fetch(path, {signal:AbortSignal.timeout(12000)});
      if (!response.ok) throw Error();
      return response.json();
    };
    catalogCache = Promise.allSettled(['restaurant-catalog.json','chain-catalog.json','packaged-catalog.json',
      'packaged-usda-catalog.json','packaged-off-catalog.json','catalog.json','survey-catalog.json',
      'international-catalog.json','foundation-catalog.json'].map(load))
      .then(results => {
        const foods = results.flatMap(result => result.status === 'fulfilled' ? result.value : []);
        if (results.some(result => result.status === 'rejected')) catalogCache = undefined;
        if (!foods.length) throw Error();
        return foods.map(food => ({food, name:searchText(food.name)}));
      });
  }
  return catalogCache;
}
$('meal-photo').onchange = async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  setMode('search');
  const controller = request = new AbortController();
  const status = $('search-status');
  status.textContent = 'Identifying foods with local Ollama…';
  try {
    if (!file.type.startsWith('image/') || file.size > 12000000) {
      status.textContent = 'Choose an image under 12 MB.';
      return;
    }
    const image = await createImageBitmap(file);
    let encoded;
    try {
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 900 / Math.max(image.width,image.height));
      canvas.width = Math.max(1,Math.round(image.width * scale));
      canvas.height = Math.max(1,Math.round(image.height * scale));
      canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);
      encoded = canvas.toDataURL('image/jpeg',.8).split(',')[1];
    } finally { image.close(); }
    const response = await fetch('http://127.0.0.1:11434/api/chat',{
      method:'POST',headers:{'Content-Type':'application/json'}, signal:AbortSignal.any([controller.signal,AbortSignal.timeout(90000)]),
      body:JSON.stringify({model:'gemma3:4b',stream:false,format:'json',messages:[{role:'user',images:[encoded],
        content:'Identify visibly recognizable foods. Return only JSON as {"foods":["short plain food name"]}. Do not guess serving size, calories, or concealed ingredients.'}]})
    });
    if (!response.ok) throw Error();
    const {message} = await response.json();
    const {foods} = JSON.parse(message.content);
    if (controller.signal.aborted || !foodPageOpen()) return;
    const names = Array.isArray(foods) ? foods.filter(name => typeof name === 'string' && name.length <= 60).slice(0,5) : [];
    if (!names.length) {
      status.textContent = 'No foods identified. Try searching by name.';
      return;
    }
    status.textContent = 'Possible foods. Choose one to find a catalog match, then check its portion.';
    $('results').replaceChildren(...names.map(name => button(name, () => {
      $('query').value = name;
      $('lookup').requestSubmit();
    },'food search-result')));
  } catch {
    if (!controller.signal.aborted) status.textContent = 'Photo recognition needs local Ollama with the gemma3:4b model. Search by name if it is unavailable.';
  }
};
function queueSearch() {
  if (mode !== 'search') return;
  clearTimeout(searchTimer);
  request?.abort();
  if ($('query').value.trim().length < 2) {
    $('entry').hidden = true;
    showResultList();
    renderBatch();
    $('results').replaceChildren();
    $('search-status').textContent = 'Enter at least two characters.';
    return;
  }
  searchTimer = setTimeout(() => $('lookup').requestSubmit(), 180);
}
$('query').addEventListener('input', queueSearch);
$('catalog-filter').onchange = queueSearch;
$('lookup').onsubmit = async e => {
  e.preventDefault();
  clearTimeout(searchTimer);
  request?.abort();
  const controller = request = new AbortController();
  const query = $('query').value.trim();
  const fromSpeech = query === spokenQuery;
  spokenQuery = undefined;
  const sourceFilter = $('catalog-filter').value;
  if (!query) return;
  $('entry').hidden = true;
  showResultList();
  renderBatch();
  $('search-status').textContent = 'Searching…';
  $('results').innerHTML = '<div class="skeleton"></div><div class="skeleton"></div>';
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
      if (rows.length) {
        for (const [key, apiKey, factor] of [['fiber','fiber',1],['sugar','sugars',1],['saturatedFat','saturated-fat',1],
            ['polyunsaturatedFat','polyunsaturated-fat',1],['monounsaturatedFat','monounsaturated-fat',1],['transFat','trans-fat',1],
            ['sodium','sodium',1000],['calcium','calcium',1000],['iron','iron',1000],['potassium','potassium',1000],['vitaminC','vitamin-c',1000]]) {
          const value = n[apiKey + '_100g'];
          if (Number.isFinite(value) && value >= 0) rows[0][key] = value * factor;
        }
      }
    } else {
      const all = await foodCatalog();
      const catalog = sourceFilter ? all.filter(row => row.food.source.includes(sourceFilter)) : all;
      const phrases = query.split(/[,;\n]|\s+and\s+/i).map(searchText).filter(Boolean).slice(0, 8);
      const matches = (phrase, limit) => {
        if (!phrase) return [];
        const terms = phrase.split(' ');
        const score = name => name === phrase ? 0 : name.startsWith(phrase + ' ') ? 1 : name.includes(phrase) ? 2 : 3;
        return catalog.filter(row => terms.every(term => row.name.includes(term)))
          .sort((a,b) => score(a.name) - score(b.name) || a.name.length - b.name.length)
          .slice(0, limit).map(row => row.food);
      };
      rows = matches(searchText(query), 30);
      if (fromSpeech) {
        rows = describedFoods(query).flatMap(({name, amount, weight, unit}) => {
          const shorter = name.endsWith('s') ? name.slice(0,-1) : name;
          const found = matches(name, 5);
          return (found.length ? found : matches(shorter,5)).map(food => {
            const grams = Number(/^(\d+(?:\.\d+)?) g$/.exec(food.unit)?.[1]);
            const portions = weight !== undefined ? weight / grams : unit ? amount : undefined;
            return Number.isFinite(portions) && portions >= .01 && portions <= 1000 ?
              {...food, amount:+portions.toFixed(8), suggested:true} : food;
          });
        });
      }
      if (!rows.length && phrases.length > 1) {
        rows = [...new Set(phrases.flatMap(phrase => matches(phrase, 5)))];
      }
    }
    if (!controller.signal.aborted) {
      showResults(rows);
      if (fromSpeech && rows.length) $('search-status').textContent += ' · Review foods and amounts before saving.';
    }
  } catch {
    if ((!controller.signal.aborted || controller.signal.reason === 'timeout') && request === controller) {
      $('results').replaceChildren();
      $('search-status').textContent = 'Lookup unavailable. Try again or use Quick add.';
    }
  } finally { clearTimeout(timeout); }
};
function readFood() {
  const form = new FormData($('entry'));
  const name = form.get('name').trim();
  if (!name || !$('day').value) { $('entry').elements.namedItem('name').focus(); return; }
  const row = {id:editing || newId(), day:$('day').value, meal:$('meal').value, name, amount:portionAmount(), unit:origin.unit ?? 'serving', source:origin.source ?? 'Manual entry', time:form.get('time')};
  if (origin.sourceUrl) row.sourceUrl = origin.sourceUrl;
  for (const key of keys) row[key] = Number(form.get(key));
  for (const key of extras) if (form.get(key) !== '') row[key] = Number(form.get(key));
  return {...row, favorite:form.has('favorite')};
}
function renderBatch() {
  $('pending').hidden = !batch.length;
  $('save-bar').hidden = $('entry').hidden && !batch.length;
  $('save-food').textContent = editingFavorite ? 'Save food changes' : creatingRecipe ? 'Review recipe' : libraryOnly ? 'Save to library' : 'Log Food';
  $('pending-foods').replaceChildren(...batch.map((row, index) => {
    const item = document.createElement('li');
    item.append(row.name + (libraryOnly ? ' ' : ' · ' + mealName(state,row.meal) + ' '), button('Remove', () => {
      batch.splice(index, 1);
      renderBatch();
    }));
    return item;
  }));
}
function saveFoods(rows) {
  const favorites = [...(state.favorites ?? [])];
  const signature = row => JSON.stringify([row.name, row.unit, ...[...keys,...extras].map(key => row[key])]);
  const entries = rows.map(({favorite, ...row}) => {
    if (favorite && !favorites.some(item => signature(item) === signature(row))) favorites.push(row);
    return row;
  });
  const next = editing ? state.entries.map(row => row.id === editing ? entries[0] : row) : [...state.entries, ...entries];
  if (save({...state, entries:next, favorites})) { closeFoodPage(); notice('Saved to diary'); }
}
function saveLibraryFoods(rows) {
  if (batch.length || creatingRecipe) {
    mode = 'library';
    openTemplate(rows, creatingRecipe ? {name:'',kind:'recipe',servings:1} : undefined);
    return;
  }
  const {name, unit, source, sourceUrl, amount, ...food} = rows[0];
  const saved = {name, unit, source, sourceUrl, amount, ...Object.fromEntries([...keys,...extras]
    .filter(key => Number.isFinite(food[key])).map(key => [key, food[key]]))};
  const favorites = state.favorites ?? [];
  if (favorites.some(item => item.name === name && item.unit === unit && [...keys,...extras].every(key => item[key] === saved[key]))) {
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
  if (food && editingFavorite) {
    const updated = {id:editingFavorite.id,name:food.name,unit:food.unit,amount:food.amount,source:'Edited in My Foods',
      ...Object.fromEntries([...keys,...extras].filter(key=>food[key]!==undefined).map(key=>[key,food[key]]))};
    if (save({...state, favorites:state.favorites.map(item=>item===editingFavorite ? updated : item)})) {
      setMode('favorites');
      notice('Saved food updated');
    }
    return;
  }
  if (food) (libraryOnly ? saveLibraryFoods : saveFoods)([...batch, food]);
};
$('remove').onclick = () => {
  if (confirm('Delete this diary entry?') && save({...state, entries:state.entries.filter(row => row.id !== editing)})) closeFoodPage();
};
$('day').onchange = () => { if (!$('day').value) $('day').value = date(new Date()); render(); };
for (const [id, delta] of [['previous', -1], ['next', 1]]) $(id).onclick = () => {
  const d = new Date($('day').value + 'T12:00:00');
  d.setDate(d.getDate() + delta);
  $('day').value = date(d);
  render();
};
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => $(b.dataset.close).close());
$('goal-day').replaceChildren(new Option('Every day (default)', ''), ...weekdays.map((name, index) => new Option(name, index)));
for (const meal of meals) {
  const label = document.createElement('label');
  label.textContent = meal + ' (kcal)';
  label.append(Object.assign(document.createElement('input'), {name:'meal-' + meal, type:'number', min:0, max:100000, step:'any'}));
  $('meal-goals').append(label);
  const name = document.createElement('label');
  name.textContent = meal;
  name.append(Object.assign(document.createElement('input'), {name:meal, maxLength:40, placeholder:meal}));
  $('meal-names').append(name);
}
function fillGoals() {
  const day = $('goal-day').value;
  const override = day === '' ? undefined : state.goalDays?.[day];
  const values = override?.values ?? state.goals;
  const mealsForDay = override?.meals ?? state.mealGoals ?? {};
  const percent = $('goal-unit').value === 'percentage';
  const fields = $('goals').elements;
  keys.forEach((key, i) => {
    const field = fields.namedItem(key);
    field.min = i ? 0 : 1;
    field.max = i && percent ? 100 : 100000;
    field.value = i && percent ? +(100 * values[i] * macroEnergy[i - 1] / values[0]).toFixed(4) : values[i];
    field.parentNode.firstChild.textContent = labels[i] + (i ? percent ? ' (%)' : ' (g)' : ' (kcal)');
  });
  for (const meal of meals) {
    const field = fields.namedItem('meal-' + meal);
    field.value = mealsForDay[meal] ?? '';
    field.parentNode.firstChild.textContent = mealName(state,meal) + ' (kcal)';
  }
  $('reset-day-goals').hidden = !override;
}
$('settings').onclick = () => {
  $('goal-day').value = '';
  $('goal-unit').value = 'grams';
  fillGoals();
  for (const meal of meals) $('diary-preferences').elements.namedItem(meal).value = state.mealNames?.[meal] ?? '';
  $('exercise-goal').checked = !!state.includeExerciseCalories;
  $('dashboard-mode').value = state.dashboardMode ?? 'macros';
  $('water-display-unit').value = state.waterUnit ?? 'ml';
  $('water-goal').value = state.waterGoal ?? '';
  $('preferences').showModal();
};
$('diary-preferences').onsubmit = event => {
  event.preventDefault();
  const mealNames = Object.fromEntries(meals.map(meal=>[meal,event.target.elements.namedItem(meal).value.trim()]).filter(([,name])=>name));
  if (save({...state, mealNames, includeExerciseCalories:$('exercise-goal').checked, dashboardMode:$('dashboard-mode').value,
    waterUnit:$('water-display-unit').value,waterGoal:$('water-goal').valueAsNumber || undefined})) {
    $('preferences').close();
    notice('Diary preferences saved');
  }
};
$('goal-day').onchange = $('goal-unit').onchange = fillGoals;
$('reset-day-goals').onclick = () => {
  const goalDays = {...state.goalDays};
  delete goalDays[$('goal-day').value];
  if (save({...state, goalDays})) fillGoals();
};
$('goals').onsubmit = e => {
  e.preventDefault();
  const fields = e.target.elements;
  const day = $('goal-day').value;
  const values = keys.map(key => fields.namedItem(key).valueAsNumber);
  if ($('goal-unit').value === 'percentage') {
    if (Math.abs(values.slice(1).reduce((total, value) => total + value, 0) - 100) > .001) {
      fields.namedItem('protein').setCustomValidity('Macro percentages must total 100%.');
      fields.namedItem('protein').reportValidity();
      fields.namedItem('protein').setCustomValidity('');
      return;
    }
    macroEnergy.forEach((energy, i) => values[i + 1] *= values[0] / 100 / energy);
  }
  const mealGoals = Object.fromEntries(meals.map(meal => [meal, fields.namedItem('meal-' + meal).valueAsNumber])
    .filter(([, target]) => Number.isFinite(target) && target > 0));
  const next = day === '' ? {...state, goals:values, mealGoals} :
    {...state, goalDays:{...state.goalDays, [day]:{values, meals:mealGoals}}};
  if (save(next)) $('preferences').close();
};
function download(contents, type, extension, name = 'momentum') {
  const url = URL.createObjectURL(new Blob([contents], {type}));
  Object.assign(document.createElement('a'), {href:url, download:name + '-' + date(new Date()) + '.' + extension}).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
$('export').onclick = () => download(JSON.stringify(state, null, 2), 'application/json', 'json');
function exportCsv(records,name) {
  const cell = value => {
    let text = String(value);
    if (typeof value === 'string' && /^[\s]*[=+@-]|^[\t\r\n]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  };
  download('\ufeff' + records.map(row => row.map(cell).join(',')).join('\r\n'), 'text/csv;charset=utf-8', 'csv', name);
}
$('export-csv').onclick = () => {
  const records = [['Date','Meal','Time eaten','Food','Portions','Unit','Calories','Protein (g)','Carbs (g)','Fat (g)',
    ...Object.values(extraNutrients).map(([name,unit]) => name + ' (' + unit + ')'),'Source']];
  for (const row of state.entries) records.push([row.day,mealName(state,row.meal),row.time ?? '',row.name,row.amount,row.unit,
    ...[...keys,...extras].map(key => Number.isFinite(row[key]) ? row[key] * row.amount : ''),row.source]);
  exportCsv(records,'momentum-food');
};
$('water-csv').onclick = () => exportCsv([['Date','Water (mL)'],
  ...Object.entries(state.daily ?? {}).sort().flatMap(([day,log])=>(log.water ?? []).map(ml=>[day,ml]))
],'momentum-water');
$('exercise-csv').onclick = () => exportCsv([['Date','Activity','Minutes','Reported calories burned'],
  ...Object.entries(state.exercise ?? {}).sort().flatMap(([day,rows])=>rows.map(row=>[day,row.name,row.minutes,row.kcal ?? '']))
],'momentum-exercise');
$('measurements-csv').onclick = () => exportCsv([['Date','Measurement','Value','Unit'],
  ...Object.entries(state.measurements ?? {}).sort().flatMap(([day,values])=>Object.entries(values).map(([key,value])=>[
    day, measurementTypes[key][0],value,measurementTypes[key][1]
  ]))
],'momentum-measurements');
$('restore').onchange = async e => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    if (file.size > 5_000_000) throw Error();
    const backup = JSON.parse(await file.text());
    const ids = new Set();
    const numeric = (n, min, max) => Number.isFinite(n) && n >= min && n <= max;
    if (backup.waterUnit!==undefined && (typeof backup.waterUnit!=='string' || !Object.hasOwn(waterUnits,backup.waterUnit)) ||
        backup.waterGoal!==undefined && (!Number.isInteger(backup.waterGoal) || !numeric(backup.waterGoal,1,10000))) throw Error();
    if (backup.includeExerciseCalories !== undefined && typeof backup.includeExerciseCalories !== 'boolean') throw Error();
    if (backup.dashboardMode !== undefined && !['macros','heart','carb'].includes(backup.dashboardMode)) throw Error();
    if (backup.mealNames !== undefined && (!backup.mealNames || typeof backup.mealNames !== 'object' ||
        Array.isArray(backup.mealNames) || !Object.entries(backup.mealNames).every(([meal,name]) =>
          meals.includes(meal) && typeof name === 'string' && name.trim() && name.length <= 40))) throw Error();
    if (backup.nutrientGoals !== undefined && (!backup.nutrientGoals || typeof backup.nutrientGoals !== 'object' ||
        Array.isArray(backup.nutrientGoals) || !Object.entries(backup.nutrientGoals).every(([key,value]) =>
          extras.includes(key) && numeric(value,.01,100000)))) throw Error();
    const datedRecords = (records, valid) => records === undefined ||
      (records && typeof records === 'object' && !Array.isArray(records) &&
       Object.entries(records).every(([day, value]) => /^\d{4}-\d{2}-\d{2}$/.test(day) && valid(value)));
    if (!datedRecords(backup.exercise, rows => Array.isArray(rows) && rows.every(row =>
      row && typeof row.name === 'string' && row.name.trim() && row.name.length <= 100 && numeric(row.minutes,1,1440) &&
      (row.kcal === undefined || numeric(row.kcal,0,10000)))) ||
        !datedRecords(backup.measurements, values => values && typeof values === 'object' && !Array.isArray(values) &&
          Object.entries(values).every(([kind,value]) => Object.hasOwn(measurementTypes,kind) && numeric(value,.1,1000)))) throw Error();
    const validTimestamp = value => Number.isSafeInteger(value) && value > 0 && value <= 8640000000000000;
    if ((backup.fastStart != null && !validTimestamp(backup.fastStart)) ||
        (backup.fasts !== undefined && (!Array.isArray(backup.fasts) || !backup.fasts.every(fast =>
          fast && validTimestamp(fast.start) && validTimestamp(fast.end) && fast.end >= fast.start)))) throw Error();
    if (!datedRecords(backup.daily, log => log && typeof log === 'object' && !Array.isArray(log) &&
          (log.completed === undefined || typeof log.completed === 'boolean') &&
          (log.note === undefined || typeof log.note === 'string' && log.note.length <= 2000) &&
          (log.water === undefined || Array.isArray(log.water) && log.water.every(ml => Number.isInteger(ml) && numeric(ml,1,10000))) &&
          (log.shoppingChecked === undefined || Array.isArray(log.shoppingChecked) &&
            log.shoppingChecked.every(key => typeof key === 'string' && key.length <= 1010)) &&
          (log.shoppingExtras === undefined || Array.isArray(log.shoppingExtras) && log.shoppingExtras.length <= 100 &&
            log.shoppingExtras.every(item => item && /^[0-9a-f-]{36}$/i.test(item.id) &&
              typeof item.name === 'string' && item.name.trim() && item.name.length <= 100)))) throw Error();
    if (!datedRecords(backup.plans, plans => Array.isArray(plans) && plans.every(plan => plan &&
        typeof plan.name === 'string' && plan.name.length <= 160 && meals.includes(plan.meal) &&
        numeric(plan.servings,.25,100) && Number.isInteger(plan.yield) && numeric(plan.yield,1,1000) &&
        Array.isArray(plan.rows) && plan.rows.length && plan.rows.every(validNutrition)))) throw Error();
    if (backup.favorites !== undefined && (!Array.isArray(backup.favorites) || !backup.favorites.every(validNutrition))) throw Error();
    const libraryIds = new Set();
    if (backup.library !== undefined && (!Array.isArray(backup.library) || !backup.library.every(item => {
      if (!item || typeof item.id !== 'string' || !item.id || libraryIds.has(item.id) ||
          typeof item.name !== 'string' || !item.name.trim() || item.name.length > 160 ||
          !['meal','recipe'].includes(item.kind) || !Number.isInteger(item.servings) ||
          !numeric(item.servings,1,1000) || !Array.isArray(item.rows) || !item.rows.length ||
          !item.rows.every(validNutrition) ||
          (item.method !== undefined && (typeof item.method !== 'string' || item.method.length>4000)) ||
          (item.sourceUrl!==undefined && !validRecipeUrl(item.sourceUrl))) return false;
      libraryIds.add(item.id);
      return true;
    }))) throw Error();
    const validGoals = goals => Array.isArray(goals) && goals.length === 4 && goals.every((n,i) => numeric(n,i ? 0 : 1,100000));
    const validMealGoals = goals => goals && typeof goals === 'object' && !Array.isArray(goals) &&
      Object.entries(goals).every(([meal, value]) => meals.includes(meal) && numeric(value,1,100000));
    if (!validGoals(backup.goals) || (backup.mealGoals !== undefined && !validMealGoals(backup.mealGoals)) ||
        (backup.goalDays !== undefined && (!backup.goalDays || typeof backup.goalDays !== 'object' || Array.isArray(backup.goalDays) ||
          !Object.entries(backup.goalDays).every(([day, goal]) => /^[0-6]$/.test(day) && goal && validGoals(goal.values) && validMealGoals(goal.meals)))) ||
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
render();
routeFoodPage();
