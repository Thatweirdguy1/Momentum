import {initial, storageKey, keys, extras} from './nutrition-data.js';

const $ = id => document.getElementById(id);
const cards = $('recipe-cards');
const search = $('recipe-search');
const category = $('recipe-category');
const format = new Intl.NumberFormat(undefined,{maximumFractionDigits:1});
const element = (tag,text,className) => {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
};
function savedState() {
  return JSON.parse(localStorage.getItem(storageKey) || 'null') || initial;
}
function loadJson(path) {
  return fetch(path).then(response=>{
    if (!response.ok) throw Error(path);
    return response.json();
  });
}
function recipePhoto(recipe) {
  const photo = element('div',undefined,'recipe-photo');
  const url = new URL(recipe.image,location.href);
  if (url.origin === location.origin && /^[\w/.%-]+$/.test(recipe.image) && recipe.image.startsWith('assets/')) {
    photo.style.backgroundImage = 'url("' + url.href + '")';
    if ([0,1,2].includes(recipe.imageTile)) {
      photo.classList.add('recipe-tile');
      photo.style.backgroundPosition = (recipe.imageTile * 50) + '% center';
    }
  }
  return photo;
}
function displayRecipe(recipe) {
  const card = element('article',undefined,'recipe-card');
  card.id = recipe.id;
  const body = element('div',undefined,'recipe-content');
  body.append(element('p',recipe.category+' · '+recipe.time),element('h2',recipe.name),element('p',recipe.description));
  const stats = element('ul',undefined,'recipe-stats');
  const names = ['kcal','g protein','g carbs','g fat'];
  keys.forEach((key,index)=>{
    const amount=recipe.rows.reduce((total,row)=>total+row[key]*row.amount,0)/recipe.servings;
    stats.append(element('li',format.format(amount)+' '+names[index]));
  });
  body.append(stats,element('small','Estimated per serving · Makes '+recipe.servings));
  const details = element('details');
  details.append(element('summary','Ingredients and method'));
  const ingredients = element('ul');
  for (const row of recipe.rows) ingredients.append(element('li',format.format(row.amount*100)+' g '+row.name));
  const method = element('ol');
  for (const step of recipe.steps) method.append(element('li',step));
  details.append(element('h3','Ingredients'),ingredients,element('h3','Method'),method);
  const controls = element('div',undefined,'recipe-actions');
  const save = element('button','Save to my library','primary');
  const originalId = 'momentum-public:'+recipe.id;
  const saved = () => (savedState().library ?? []).some(item=>item.id===originalId);
  save.disabled = saved();
  if (save.disabled) save.textContent = 'Saved to your library';
  const status = element('span');
  status.setAttribute('role','status');
  save.onclick = ()=>{
    try {
      const state = savedState();
      if (!saved()) {
        const item = {id:originalId,name:recipe.name,kind:'recipe',servings:recipe.servings,rows:recipe.rows,
          method:recipe.steps.join('\n').slice(0,4000)};
        localStorage.setItem(storageKey,JSON.stringify({...state,library:[...(state.library ?? []),item]}));
      }
      save.textContent = 'Saved to your library';
      save.disabled = true;
      status.textContent = 'Open My library to use this recipe.';
    } catch {
      status.textContent = 'Unable to save. Your existing diary was left intact.';
    }
  };
  controls.append(save,status);
  body.append(details,controls);
  card.append(recipePhoto(recipe),body);
  return card;
}
Promise.all([loadJson('public-recipes.json'),loadJson('catalog.json')]).then(([published,foods])=>{
  const catalog=new Map(foods.map(food=>[food.source.split(' · ').at(-1),food]));
  const ids = new Set();
  const recipes = published.flatMap(recipe=>{
    const text = value=>typeof value==='string' && !!value.trim();
    if (!recipe || !/^[a-z0-9-]{1,80}$/.test(recipe.id) || ids.has(recipe.id) ||
        !['name','description','category','time','image'].every(key=>text(recipe[key])) || recipe.name.length>160 ||
        !Number.isInteger(recipe.servings) || recipe.servings<1 || recipe.servings>1000 ||
        !Array.isArray(recipe.steps) || !recipe.steps.length || !recipe.steps.every(text) ||
        !Array.isArray(recipe.ingredients) || !recipe.ingredients.length) return [];
    const rows = recipe.ingredients.flatMap(ingredient=>{
      const food = catalog.get(String(ingredient?.fdcId));
      const {grams,name} = ingredient ?? {};
      if (!food || !text(name) || name.length>500 || !Number.isFinite(grams) || grams<1 || grams>100000) return [];
      return [{name,unit:'100 g',amount:grams/100,source:food.source,
        ...Object.fromEntries([...keys,...extras].filter(key=>Number.isFinite(food[key])).map(key=>[key,food[key]]))}];
    });
    if (rows.length!==recipe.ingredients.length) return [];
    ids.add(recipe.id);
    return [{...recipe,rows}];
  });
  for (const name of [...new Set(recipes.map(recipe=>recipe.category))].sort()) category.append(new Option(name,name));
  function render() {
    const query=search.value.trim().toLowerCase();
    const matches=recipes.filter(recipe=>(!category.value || recipe.category===category.value) &&
      (!query || [recipe.name,recipe.description,...recipe.rows.map(row=>row.name)].join(' ').toLowerCase().includes(query)));
    $('recipe-status').textContent=matches.length ? matches.length+' '+(matches.length===1?'recipe':'recipes') : 'No recipes match your filters.';
    cards.replaceChildren(...matches.map(displayRecipe));
  }
  search.oninput=category.onchange=render;
  render();
}).catch(()=>{
  $('recipe-status').textContent='Recipes could not load. Reload the page to try again.';
});
