export const keys = ['kcal', 'protein', 'carbs', 'fat'];
export const labels = ['Calories', 'Protein', 'Carbs', 'Fat'];
export const extraNutrients = {
  fiber:['Fiber','g'], sugar:['Total sugar','g'], saturatedFat:['Saturated fat','g'],
  polyunsaturatedFat:['Polyunsaturated fat','g'], monounsaturatedFat:['Monounsaturated fat','g'], transFat:['Trans fat','g'],
  sodium:['Sodium','mg'], calcium:['Calcium','mg'], iron:['Iron','mg'],
  potassium:['Potassium','mg'], vitaminC:['Vitamin C','mg']
};
export const extras = Object.keys(extraNutrients);
export const mainMeals = ['Breakfast', 'Lunch', 'Dinner'];
export const meals = [...mainMeals, 'Snacks'];
export const macroEnergy = [4, 4, 9];
export const legacySnacks = mainMeals.map(meal => meal + ' snack');
export const normalizeMeals = data => ({...data, entries:data.entries.map(row =>
  legacySnacks.includes(row.meal) ? {...row, meal:'Snacks'} : row
)});
export const storageKey = 'momentum-diary-v1';
export const mlPerFluidOunce = 29.5735295625;
export const waterUnits = {ml:[1,'mL',[150,250,500]],oz:[mlPerFluidOunce,'US fl oz',[4,8,16]],
  cup:[8*mlPerFluidOunce,'US cups',[.5,1,2]]};
export function waterAmountMl(amount, unit) {
  if (!Number.isFinite(amount)) return undefined;
  const ml = Math.round(amount * (Object.hasOwn(waterUnits,unit) ? waterUnits[unit][0] : 1));
  return ml >= 1 && ml <= 10000 ? ml : undefined;
}
export function recipeIngredientRows(lines) {
  if (!Array.isArray(lines)) return [];
  return lines.filter(line=>typeof line==='string' && line.trim()).slice(0,500).map(line=>{
    const name = line.trim().slice(0,160);
    const grams = Number(/^(\d+(?:\.\d+)?)\s*g\b/i.exec(name)?.[1]);
    const weighed = Number.isFinite(grams) && grams>=1 && grams<=100000;
    return {name,unit:weighed ? '100 g' : 'listed quantity',amount:weighed ? grams/100 : 1,
      source:'Published ingredient list'};
  });
}
export const recipeDraftKey = 'momentum-recipe-draft-v1';
// getRandomValues is also available on the local HTTP iPhone trial.
export function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, value => value.toString(16).padStart(2,'0')).join('');
  return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}
const defaults = [2000, 120, 230, 65];
export const initial = { entries: [], goals: defaults };
export const goalsFor = (state, date) => state.goalDays?.[new Date(date + "T12:00:00").getDay()]?.values ?? state.goals;
export const mealName = (state, meal) => state.mealNames?.[meal] || meal;
export const exerciseCalories = (state, day) => (state.exercise?.[day] ?? [])
  .reduce((total, row) => total + (Number.isFinite(row.kcal) ? row.kcal : 0), 0);
export function energyGoal(state, day) {
  return goalsFor(state, day)[0] + (state.includeExerciseCalories ? exerciseCalories(state, day) : 0);
}
export function netCarbEstimate(rows) {
  const eligible = rows.filter(row => row.source?.startsWith('USDA FoodData Central ') &&
    !row.source.includes('via Food Info') && Number.isFinite(row.carbs) && Number.isFinite(row.fiber) &&
    row.carbs >= row.fiber);
  return {count:eligible.length, grams:eligible.reduce((total,row)=>total+(row.carbs-row.fiber)*row.amount,0)};
}
