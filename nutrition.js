import {keys, extraNutrients, meals, macroEnergy, storageKey, initial, normalizeMeals, goalsFor, energyGoal, exerciseCalories, mealName, netCarbEstimate} from './nutrition-data.js';
const $ = id => document.getElementById(id);
const dayField = $('nutrition-date');
const rangeField = $('nutrition-range');
const num = value => new Intl.NumberFormat(undefined,{maximumFractionDigits:1}).format(value);
const colors = ['#d9fa57','#e6a561','#a9bded','#a9d4a0'];
const nutrients = {protein:['Protein','g'],carbs:['Carbohydrates','g'],fat:['Fat','g'],...extraNutrients};
const macroKeys = Object.keys(nutrients).slice(0,3);
const localDate = value => [value.getFullYear(),String(value.getMonth()+1).padStart(2,'0'),String(value.getDate()).padStart(2,'0')].join('-');
const shift = (day, delta) => {
  const value = new Date(day+'T12:00:00');
  value.setDate(value.getDate()+delta);
  return localDate(value);
};
const today = () => localDate(new Date());
dayField.value = new URLSearchParams(location.search).get('date') || today();
if (!dayField.value) dayField.value = today();

function node(tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  return element;
}
function readState() {
  try { return normalizeMeals(JSON.parse(localStorage.getItem(storageKey) || 'null') || initial); }
  catch { return initial; }
}
function summarize() {
  const state = readState();
  const count = Number(rangeField.value);
  const end = dayField.value;
  const start = shift(end,1-count);
  const days = Array.from({length:count},(_,i)=>shift(start,i));
  const rows = state.entries.filter(row=>row.day>=start && row.day<=end);
  const goals = Object.fromEntries(keys.map((key,i)=>[key,days.reduce((total,day)=>total+goalsFor(state,day)[i],0)]));
  goals.kcal = days.reduce((total,day)=>total+energyGoal(state,day),0);
  for (const [key,value] of Object.entries(state.nutrientGoals ?? {})) goals[key] = value * count;
  const totals = {};
  const coverage = {};
  for (const key of ['kcal',...Object.keys(nutrients)]) {
    const known = rows.filter(row=>Number.isFinite(row[key]));
    coverage[key] = known.length;
    totals[key] = known.reduce((total,row)=>total+row[key]*row.amount,0);
  }
  const exercise = days.reduce((total,day)=>total+exerciseCalories(state,day),0);
  return {rows, goals, totals, coverage, start, end, count, exercise, state};
}
function card(title) {
  const section = node('section');
  section.append(node('h2',title));
  $('nutrition-report').append(section);
  return section;
}
function table(section, headers, rows) {
  const t = node('table',undefined,'nutrition-table');
  const head = t.createTHead().insertRow();
  for (const name of headers) head.append(node('th',name));
  const body = t.createTBody();
  for (const values of rows) {
    const row = body.insertRow();
    const heading = node('th');
    if (values[0] instanceof Node) heading.append(values[0]);
    else heading.textContent = values[0];
    heading.scope = 'row';
    row.append(heading);
    for (const value of values.slice(1)) {
      const cell = row.insertCell();
      if (value instanceof Node) cell.append(value);
      else cell.textContent = value;
    }
  }
  section.append(t);
}
function ring(section, values, total, label) {
  const chart = node('div',undefined,'nutrition-ring');
  chart.setAttribute('aria-hidden','true');
  const center = node('div');
  center.append(node('strong',total),node('small',label));
  chart.append(center);
  let position = 0;
  const sum = values.reduce((a,b)=>a+b,0);
  if (sum) chart.style.background = 'conic-gradient(' + values.map((value,i)=>{
    const start = position;
    position += value / sum * 100;
    return colors[i]+' '+start+'% '+position+'%';
  }).join(',') + ')';
  section.append(chart);
}
const percentage = (value,total) => total > 0 ? Math.round(100*value/total)+'%' : '—';
function legend(label,index) {
  const text = node('span',undefined,'nutrition-legend');
  const swatch = node('span');
  swatch.style.backgroundColor = colors[index];
  swatch.setAttribute('aria-hidden','true');
  text.append(swatch,label);
  return text;
}
function contributor(section, title, key, unit, rows) {
  const details = node('details',undefined,'nutrition-contributors');
  details.append(node('summary',title));
  const combined = new Map();
  for (const row of rows) {
    const value = row[key] * row.amount;
    if (Number.isFinite(value) && value > 0) combined.set(row.name,(combined.get(row.name) ?? 0)+value);
  }
  const matches = [...combined].sort((a,b)=>b[1]-a[1]).slice(0,5);
  if (!matches.length) details.append(node('p','No contributing entries in this period.'));
  else {
    const list = node('ol');
    for (const [name,value] of matches) list.append(node('li',name+' · '+num(value)+' '+unit));
    details.append(list);
  }
  section.append(details);
}
function calorieView(report) {
  const mealTotals = meals.map(meal=>report.rows.filter(row=>row.meal===meal).reduce((n,row)=>n+row.kcal*row.amount,0));
  const section = card('Calories by meal');
  ring(section,mealTotals,num(report.totals.kcal),'kcal logged');
  table(section,['Meal','Calories','Share'],meals.map((meal,i)=>[legend(mealName(report.state,meal),i),num(mealTotals[i])+' kcal',percentage(mealTotals[i],report.totals.kcal)]));
  const balance = card('Calorie balance');
  table(balance,['Measure','Energy'],[
    ['Total calories',num(report.totals.kcal)+' kcal'],['Exercise calories recorded',num(report.exercise)+' kcal'],
    ['Net calories',num(report.totals.kcal-report.exercise)+' kcal'],['Calorie goal',num(report.goals.kcal)+' kcal']
  ]);
  contributor(card('Top contributors'),'Foods highest in calories','kcal','kcal',report.rows);
}
function macroView(report) {
  const energy = macroKeys.map((key,i)=>report.totals[key]*macroEnergy[i]);
  const goalEnergy = macroKeys.map((key,i)=>report.goals[key]*macroEnergy[i]);
  const sum = values=>values.reduce((a,b)=>a+b,0);
  const section = card('Macro balance');
  ring(section,energy,num(sum(energy)),'kcal from macros');
  table(section,['Macro','Grams','Actual','Goal'],macroKeys.map((key,i)=>[
    legend(nutrients[key][0],i),num(report.totals[key])+' g',percentage(energy[i],sum(energy)),percentage(goalEnergy[i],sum(goalEnergy))
  ]));
  section.append(node('p','Shares use 4 kcal/g for protein and carbs and 9 kcal/g for fat.'));
  const highest = card('Top contributors');
  for (const key of macroKeys) contributor(highest,'Foods highest in '+nutrients[key][0].toLowerCase(),key,'g',report.rows);
}
function nutrientView(report) {
  const section = card('Nutrient totals');
  table(section,['Nutrient','Total','Goal','Left'],Object.entries(nutrients).map(([key,[label,unit]])=>{
    const goal = report.goals[key];
    const known = report.coverage[key];
    const total = report.totals[key];
    const value = node('div',known ? num(total)+' '+unit : '—');
    if (known < report.rows.length) value.append(node('small',known+'/'+report.rows.length+' foods'));
    if (known && goal) {
      const bar = node('progress');
      bar.max = goal;
      bar.value = total;
      bar.setAttribute('aria-label',label+' progress');
      value.append(bar);
    }
    return [label,value,goal ? num(goal)+' '+unit : '—',
      known && goal ? num(Math.abs(goal-total))+' '+unit+(total>goal?' over':'') : '—'];
  }));
  section.append(node('p','A dash indicates missing data or an unset goal. Partial totals may be lower than actual intake.'));
  const net = netCarbEstimate(report.rows);
  const netCard = card('Net carb estimate');
  netCard.append(node('p',net.count ? num(net.grams)+' g · '+net.count+'/'+report.rows.length+' foods with comparable data' :
    'No foods with comparable total carbohydrate and fiber data.'));
  netCard.append(node('small','Total carbohydrate minus fiber for supported USDA entries. Sugar alcohols are not subtracted.'));
  const highest = card('Food contributors');
  for (const [key,[label,unit]] of Object.entries(nutrients)) contributor(highest,label,key,unit,report.rows);
  const settings = card('Daily nutrient goals');
  const form = node('form',undefined,'fields');
  const state = readState();
  for (const [key,[label,unit]] of Object.entries(extraNutrients)) {
    const field = node('label',label+' ('+unit+')');
    field.append(Object.assign(node('input'),{name:key,type:'number',min:'.01',max:100000,step:'any',value:state.nutrientGoals?.[key] ?? ''}));
    form.append(field);
  }
  form.append(node('button','Save nutrient goals','primary'));
  form.onsubmit = event => {
    event.preventDefault();
    const nutrientGoals = Object.fromEntries([...new FormData(form)].filter(([,value])=>value!=='').map(([key,value])=>[key,Number(value)]));
    try { localStorage.setItem(storageKey,JSON.stringify({...readState(),nutrientGoals})); render('Nutrient goals saved.'); }
    catch { settings.append(node('p','Unable to save nutrient goals.')); }
  };
  settings.append(node('p','Leave a field blank if you do not want a target.'),form);
}
const views = {calories:calorieView,nutrients:nutrientView,macros:macroView};
function render(message) {
  if (!dayField.value) dayField.value = today();
  const report = summarize();
  const hash = location.hash.slice(1);
  const view = Object.hasOwn(views,hash) ? hash : 'calories';
  for (const link of document.querySelectorAll('.nutrition-views a')) {
    if (link.hash === '#'+view) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  $('nutrition-period').textContent = (report.count===1 ? report.end : report.start+' to '+report.end) +
    ' · '+report.rows.length+' food '+(report.rows.length===1?'entry':'entries');
  $('nutrition-diary').href = 'diary.html?date='+encodeURIComponent(report.end);
  $('nutrition-report').replaceChildren();
  if (typeof message === 'string') {
    const status = node('p',message);
    status.setAttribute('role','status');
    $('nutrition-report').append(status);
  }
  views[view](report);
}
dayField.onchange = rangeField.onchange = render;
for (const [id,direction] of [['nutrition-prev',-1],['nutrition-next',1]]) $(id).onclick = ()=>{
  dayField.value = shift(dayField.value || today(),direction*Number(rangeField.value));
  render();
};
$('nutrition-today').onclick = ()=>{dayField.value=today();render();};
window.addEventListener('hashchange',render);
window.addEventListener('storage',event=>{if(event.key===storageKey)render();});
$('nutrition-export').onclick = ()=>{
  const report = summarize();
  const rows = [['Start','End','Nutrient','Unit','Total','Goal','Entries with data','Food entries']];
  for (const [key,[label,unit]] of Object.entries({kcal:['Calories','kcal'],...nutrients})) rows.push([
    report.start,report.end,label,unit,key==='kcal'||report.coverage[key] ? report.totals[key] : '',
    report.goals[key] ?? '',report.coverage[key],report.rows.length
  ]);
  rows.push([report.start,report.end,'Exercise calories recorded','kcal',report.exercise,'','',''],
    [report.start,report.end,'Net calories','kcal',report.totals.kcal-report.exercise,'','','']);
  const url=URL.createObjectURL(new Blob([rows.map(row=>row.join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
  Object.assign(node('a'),{href:url,download:'momentum-nutrition-'+report.end+'.csv'}).click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
};
render();
