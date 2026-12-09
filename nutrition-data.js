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
