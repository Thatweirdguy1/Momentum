const $ = id => document.getElementById(id);
const form = $('calculator');
const fields = form.elements;
const formatted = (value, digits = 0) => value.toLocaleString(undefined, {
  minimumFractionDigits:digits, maximumFractionDigits:digits
});
const kcal = value => formatted(value) + ' kcal/day';

fields.units.onchange = () => {
  const metric = fields.units.value === 'metric';
  for (const [key, divisor, metricLabel, usLabel, min, max] of [
    ['height',2.54,'Height (cm)','Height (inches)',100,250],
    ['weight',.45359237,'Weight (kg)','Weight (lb)',25,400]
  ]) {
    const field = fields.namedItem(key);
    if (Number.isFinite(field.valueAsNumber)) {
      field.value = +(field.valueAsNumber * (metric ? divisor : 1 / divisor)).toFixed(5);
    }
    const factor = metric ? 1 : 1 / divisor;
    field.min = +(min * factor).toFixed(5);
    field.max = +(max * factor).toFixed(5);
    $(key + '-label').firstChild.textContent = metric ? metricLabel : usLabel;
  }
  $('calc-results').hidden = true;
};
form.addEventListener('input', () => { $('calc-results').hidden = true; });
form.onsubmit = event => {
  event.preventDefault();
  const metric = fields.units.value === 'metric';
  const height = fields.height.valueAsNumber * (metric ? 1 : 2.54);
  const weight = fields.weight.valueAsNumber * (metric ? 1 : .45359237);
  const bmi = weight / (height / 100) ** 2;
  const index = [18.5,25,30,35,40,Infinity].findIndex(max => bmi < max);
  const band = ['Underweight range','Healthy weight range','Overweight range','Obesity, class 1 range',
    'Obesity, class 2 range','Obesity, class 3 range'][index];
  const resting = 10 * weight + 6.25 * height - 5 * fields.age.valueAsNumber + Number(fields.equation.value);
  const maintenance = resting * Number(fields.activity.value);
  const deficit = fields.deficit.valueAsNumber;
  const surplus = fields.surplus.valueAsNumber;
  $('bmi-value').value = formatted(bmi,1) + ' kg/m²';
  $('bmi-band').textContent = band;
  $('resting').textContent = resting > 0 ? kcal(resting) : 'Unavailable for these inputs';
  $('maintenance').textContent = maintenance > 0 ? kcal(maintenance) : 'Unavailable for these inputs';
  $('cut').textContent = !Number.isFinite(deficit) ? 'Enter an adjustment' : bmi < 18.5 || maintenance - deficit < 1000 ?
    'Unavailable for these inputs' : kcal(maintenance - deficit);
  $('bulk').textContent = !Number.isFinite(surplus) ? 'Enter an adjustment' : maintenance > 0 ? kcal(maintenance + surplus) : 'Unavailable for these inputs';
  $('calc-results').hidden = false;
};
$('macro-calculator').onsubmit = event => {
  event.preventDefault();
  const values = event.target.elements;
  const ratios = ['protein','carbs','fat'].map(key => values.namedItem(key).valueAsNumber);
  $('macro-result').textContent = Math.abs(ratios.reduce((a,b) => a + b, 0) - 100) > .001 ?
    'Percentages must total 100%.' : ratios.map((percent, i) =>
      ['Protein','Carbohydrates','Fat'][i] + ': ' + formatted(values.calories.valueAsNumber * percent / 100 / [4,4,9][i],1) + ' g'
    ).join(' · ');
};
