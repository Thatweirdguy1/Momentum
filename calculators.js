const $ = id => document.getElementById(id);
const tools = {
  bmi:['BMI calculator','Estimate your adult body mass index and see the screening range.'],
  resting:['Resting energy calculator','Estimate energy use at rest from the Mifflin–St Jeor equation.'],
  maintenance:['Maintenance calories','Estimate daily energy use from your measurements and typical activity.'],
  cut:['Cut calories','Explore an adjustment below maintenance.'],
  bulk:['Bulk calories','Explore an adjustment above maintenance.'],
  macros:['Macro split calculator','Turn a daily calorie budget and a percentage split into grams.']
};
const requested = new URLSearchParams(location.search).get('tool');
const tool = Object.hasOwn(tools,requested) ? requested : 'bmi';
const [title,intro] = tools[tool];
document.title = 'Momentum · ' + title;
$('calculator-title').textContent = title;
$('calculator-intro').textContent = intro;
const form = $('guided-calculator');
const fields = form.elements;
for (const element of form.querySelectorAll('[data-flow]')) {
  if (element.dataset.flow.split(' ').includes(tool)) continue;
  element.hidden = true;
  for (const input of element.querySelectorAll('input,select')) input.disabled = true;
}
const num = (value,digits=0) => value.toLocaleString(undefined,{minimumFractionDigits:digits,maximumFractionDigits:digits});
const kcal = value => num(value) + ' kcal/day';
const read = name => fields.namedItem(name).valueAsNumber;
fields.units.onchange = () => {
  const metric = fields.units.value === 'metric';
  for (const [key,divisor,metricLabel,usLabel,min,max] of [
    ['height',2.54,'How tall are you? (cm)','How tall are you? (inches)',100,250],
    ['weight',.45359237,'What is your current weight? (kg)','What is your current weight? (lb)',25,400]
  ]) {
    const field = fields.namedItem(key);
    if (Number.isFinite(field.valueAsNumber)) field.value = +(field.valueAsNumber * (metric ? divisor : 1/divisor)).toFixed(5);
    const factor = metric ? 1 : 1/divisor;
    field.min = +(min * factor).toFixed(5);
    field.max = +(max * factor).toFixed(5);
    $(key+'-label').firstChild.textContent = metric ? metricLabel : usLabel;
  }
};
fields.stable.onchange = () => $('observed-field').hidden = fields.stable.value !== 'yes';
const macroNames = ['protein','carbs','fat'];
fields.preset.onchange = () => {
  if (fields.preset.value) fields.preset.value.split(',').forEach((value,i) => fields.namedItem(macroNames[i]).value = value);
};
form.oninput = event => {
  $('guided-results').hidden = true;
  if (macroNames.includes(event.target.name)) fields.preset.value = '';
};
function display(rows,note) {
  $('guided-values').replaceChildren(...rows.map(([label,value]) => {
    const group = document.createElement('div');
    const term = document.createElement('dt');
    const detail = document.createElement('dd');
    term.textContent = label;
    detail.textContent = value;
    group.append(term,detail);
    return group;
  }));
  $('guided-note').textContent = note;
  $('guided-results').hidden = false;
  $('guided-results').scrollIntoView({block:'nearest'});
}
form.onsubmit = event => {
  event.preventDefault();
  if (tool === 'macros') {
    const ratios = macroNames.map(read);
    if (Math.abs(ratios.reduce((a,b)=>a+b,0)-100) > .001) {
      display([], 'Your percentages must total 100%.');
      return;
    }
    const names = ['Protein','Carbohydrates','Fat'];
    display(ratios.map((pct,i) => [names[i],num(read('calories') * pct / 100 / [4,4,9][i],1)+' g']),
      'Energy factors: 4 kcal/g for protein and carbohydrates, 9 kcal/g for fat.');
    return;
  }
  const metric = fields.units.value === 'metric';
  const height = read('height') * (metric ? 1 : 2.54);
  const weight = read('weight') * (metric ? 1 : .45359237);
  const bmi = weight / (height/100)**2;
  if (tool === 'bmi') {
    const band = ['Underweight range','Healthy weight range','Overweight range','Obesity class 1 range',
      'Obesity class 2 range','Obesity class 3 range'][[18.5,25,30,35,40,Infinity].findIndex(max=>bmi<max)];
    display([['BMI',num(bmi,1)+' kg/m²'],['CDC screening range',band]],
      'BMI is a screening measure. It does not distinguish muscle mass from body fat.');
    return;
  }
  const resting = 10*weight + 6.25*height - 5*read('age') + Number(fields.equation.value);
  if (resting <= 0) { display([], 'These inputs did not produce a usable estimate. Check your measurements and units.'); return; }
  if (tool === 'resting') {
    display([['Resting energy',kcal(resting)]], 'This estimate excludes walking, training, and other daily activity.');
    return;
  }
  const band = Math.min(4,Number(fields.movement.value)+Number(fields.training.value));
  const factor = [1.20,1.375,1.55,1.725,1.90][band];
  const maintenance = resting*factor;
  const rows = [['Estimated maintenance',kcal(maintenance)],['Resting energy',kcal(resting)],['Activity multiplier','× '+factor]];
  const observed = fields.stable.value === 'yes' ? read('observed') : NaN;
  if (Number.isFinite(observed)) rows.push(['Your logged intake while stable',kcal(observed)]);
  if (tool === 'cut' || tool === 'bulk') {
    const adjustment = read('adjustment');
    const baseline = Number.isFinite(observed) ? observed : maintenance;
    const result = baseline + (tool === 'cut' ? -adjustment : adjustment);
    rows.unshift([tool === 'cut' ? 'Cut scenario' : 'Bulk scenario',
      tool === 'cut' && (bmi < 18.5 || result < 1000) ? 'Unavailable for these inputs' : kcal(result)]);
  }
  display(rows,'Treat this as a starting estimate. A scenario uses your logged intake when you report stable weight and give an average, otherwise it uses the activity estimate.');
};
