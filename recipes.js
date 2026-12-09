import {initial, storageKey, recipeDraftKey, keys, extras, recipeIngredientRows} from './nutrition-data.js';

const $ = id => document.getElementById(id);
const cards = $('recipe-cards');
const search = $('recipe-search');
const category = $('recipe-category');
const options = $('recipe-options');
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
function copyRecipeButton(recipe, rows, status) {
  const button = element('button','Copy & edit recipe');
  button.type = 'button';
  button.onclick = () => {
    try {
      sessionStorage.setItem(recipeDraftKey,JSON.stringify({
        name:recipe.name.slice(0,153)+' (copy)',kind:'recipe',servings:recipe.servings ?? 1,
        rows,method:recipe.steps?.join('\n').slice(0,4000),sourceUrl:recipe.url,
        needsYield:recipe.needsYield===true
      }));
      location.href = 'diary.html#edit-recipe-copy';
    } catch {
      status.textContent = 'Could not open the recipe copy. Check browser storage permissions.';
    }
  };
  return button;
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
    const rows = recipe.imageRows===2 ? 2 : 4;
    if (recipe.imageGrid===4 && Number.isInteger(recipe.imageTile) && recipe.imageTile>=0 && recipe.imageTile<4*rows) {
      const x = recipe.imageTile % 4;
      const y = Math.floor(recipe.imageTile / 4);
      photo.style.backgroundSize = '400% ' + (rows * 100) + '%';
      photo.style.backgroundPosition = (x * 100 / 3) + '% ' + (y * 100 / (rows - 1)) + '%';
      if (recipe.categoryArt) {
        photo.setAttribute('aria-hidden','true');
        photo.title = 'AI-generated category illustration';
      } else {
        photo.setAttribute('role','img');
        photo.setAttribute('aria-label','AI-generated serving illustration for '+recipe.name);
        photo.title = 'AI-generated serving illustration';
      }
    } else if ([0,1,2].includes(recipe.imageTile)) {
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
    if (Number.isFinite(recipe.nutrition[key])) stats.append(element('li',format.format(recipe.nutrition[key])+' '+names[index]));
  });
  if (Number.isFinite(recipe.nutrition.fiber)) stats.append(element('li',format.format(recipe.nutrition.fiber)+' g fiber'));
  const diet = {vegan:'Vegan',vegetarian:'Vegetarian','non-veg':'Non-veg'}[recipe.diet];
  if (diet) stats.append(element('li',diet));
  body.append(stats,element('small','Estimated per serving · Makes '+recipe.servings));
  if (recipe.nutritionNote) body.append(element('p',recipe.nutritionNote,'recipe-credit'));
  if (recipe.inspiration) {
    const link = element('a','Recipe inspiration','recipe-credit');
    link.href = recipe.inspiration;
    body.append(link);
  }
  const details = element('details');
  details.append(element('summary','Ingredients and method'));
  const ingredients = element('ul');
  for (const row of recipe.rows) ingredients.append(element('li',format.format(row.amount*100)+' g '+row.name));
  const method = element('ol');
  for (const step of recipe.steps) method.append(element('li',step));
  details.append(element('h3','Ingredients'),ingredients,element('h3','Method'),method);
  if (recipe.category==='Rajma') {
    const safety = element('a','FDA kidney-bean preparation guidance','recipe-credit');
    safety.href = 'https://www.fda.gov/media/83271/download';
    details.append(safety);
  }
  body.append(details);
  if (recipe.image) card.append(recipePhoto(recipe));
  else card.classList.add('no-photo');
  card.append(body);
  const controls = element('div',undefined,'recipe-actions');
  const status = element('span');
  status.setAttribute('role','status');
  const draftRows = recipe.rows.map(row=>row.amount>=.01 ? row : {
    ...row, unit:'1 g', amount:row.amount*100,
    ...Object.fromEntries([...keys,...extras].filter(key=>Number.isFinite(row[key])).map(key=>[key,row[key]/100]))
  });
  controls.append(copyRecipeButton(recipe,draftRows,status),status);
  body.append(controls);
  if (!keys.every(key=>Number.isFinite(recipe.nutrition[key]))) {
    body.append(element('small','Complete the missing nutrition in your copy before saving it for logging.'));
    return card;
  }
  const save = element('button','Save to my library','primary');
  const originalId = 'momentum-public:'+recipe.id;
  const saved = () => (savedState().library ?? []).some(item=>item.id===originalId);
  save.disabled = saved();
  if (save.disabled) save.textContent = 'Saved to your library';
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
  controls.prepend(save);
  return card;
}
Promise.all([loadJson('public-recipes.json'),loadJson('catalog.json'),loadJson('rajma-recipes.json')]).then(([published,foods,rajma])=>{
  const catalog=new Map(foods.map(food=>[food.source.split(' · ').at(-1),food]));
  const ids = new Set();
  const recipes = [...published,...rajma].flatMap(recipe=>{
    const text = value=>typeof value==='string' && !!value.trim();
    if (!recipe || !/^[a-z0-9-]{1,80}$/.test(recipe.id) || ids.has(recipe.id) ||
        !['name','description','category','time'].every(key=>text(recipe[key])) || recipe.name.length>160 ||
        !Number.isInteger(recipe.servings) || recipe.servings<1 || recipe.servings>1000 ||
        !Array.isArray(recipe.steps) || !recipe.steps.length || !recipe.steps.every(text) ||
        !Array.isArray(recipe.ingredients) || !recipe.ingredients.length) return [];
    const rows = recipe.ingredients.flatMap(ingredient=>{
      const food = catalog.get(String(ingredient?.fdcId)) ?? ingredient?.per100;
      const {grams,name} = ingredient ?? {};
      if (!food || !text(name) || name.length>500 || !Number.isFinite(grams) || grams<=0 || grams>100000) return [];
      return [{name,unit:'100 g',amount:grams/100,source:food.source ?? 'Vegetarian Rajma Collection estimate',
        ...Object.fromEntries([...keys,...extras].filter(key=>Number.isFinite(food[key]) && food[key]>=0).map(key=>[key,food[key]]))}];
    });
    if (rows.length!==recipe.ingredients.length) return [];
    ids.add(recipe.id);
    const nutrition = Object.fromEntries([...keys,'fiber'].filter(key=>rows.every(row=>Number.isFinite(row[key])))
      .map(key=>[key,rows.reduce((total,row)=>total+row[key]*row.amount,0)/recipe.servings]));
    if (!['kcal','protein','fiber'].every(key=>Number.isFinite(nutrition[key])) && !keys.every(key=>Number.isFinite(nutrition[key]))) return [];
    const steps = recipe.category==='Rajma' ? [
      'Use fully cooked kidney beans, weighed after draining. If starting from dry, soak at least 5 hours, discard the soaking water, then vigorously boil in fresh water for at least 30 minutes and continue cooking until tender. For canned beans, drain and rinse.',
      ...recipe.steps
    ] : recipe.steps;
    return [{...recipe,steps,rows,nutrition}];
  });
  for (const name of [...new Set(recipes.map(recipe=>recipe.category))].sort()) category.append(new Option(name,name));
  function render() {
    const query=search.value.trim().toLowerCase();
    const filters = Object.fromEntries(new FormData(options));
    const matches=recipes.filter(recipe=>{
      const n=recipe.nutrition;
      const dietMatch = !filters.diet || recipe.diet===filters.diet || (filters.diet==='vegetarian' && recipe.diet==='vegan');
      const energyMatch = !filters.energy || (filters.energy==='lighter' && n.kcal<=350) ||
        (filters.energy==='moderate' && n.kcal>350 && n.kcal<=550) || (filters.energy==='higher' && n.kcal>550);
      return dietMatch && energyMatch && (!category.value || recipe.category===category.value) &&
        (!filters.meal || recipe.meal?.toLowerCase()===filters.meal.toLowerCase()) && (!filters.prep || recipe.tags?.includes(filters.prep)) &&
        (!filters.protein || n.protein>=Number(filters.protein)) && (!filters.fiber || n.fiber>=Number(filters.fiber)) &&
        (!filters.carbs || n.carbs<=Number(filters.carbs)) &&
        (!filters.minutes || (recipe.activeMinutes ?? Infinity)<=Number(filters.minutes)) &&
        (!query || [recipe.name,recipe.description,...recipe.rows.map(row=>row.name)].join(' ').toLowerCase().includes(query));
    });
    if (filters.order==='protein') matches.sort((a,b)=>b.nutrition.protein-a.nutrition.protein);
    if (filters.order==='calories') matches.sort((a,b)=>a.nutrition.kcal-b.nutrition.kcal);
    if (filters.order==='fiber') matches.sort((a,b)=>(b.nutrition.fiber ?? -1)-(a.nutrition.fiber ?? -1));
    if (filters.order==='minutes') matches.sort((a,b)=>(a.activeMinutes ?? Infinity)-(b.activeMinutes ?? Infinity));
    $('recipe-status').textContent=matches.length ? matches.length+' '+(matches.length===1?'recipe':'recipes') : 'No recipes match your filters.';
    cards.replaceChildren(...matches.map(displayRecipe));
  }
  search.oninput=category.onchange=render;
  options.oninput=render;
  options.onsubmit=event=>event.preventDefault();
  $('recipe-reset').onclick=()=>{
    options.reset();
    search.value=category.value='';
    render();
  };
  for (const preset of document.querySelectorAll('[data-preset]')) preset.onclick=()=>{
    if (preset.dataset.preset==='fiber') {
      options.elements.fiber.value=8;
      options.elements.order.value='fiber';
    } else {
      options.elements.protein.value=25;
      options.elements.order.value='protein';
      if (preset.dataset.preset==='lighter') options.elements.energy.value='lighter';
    }
    render();
  };
  render();
}).catch(()=>{
  $('recipe-status').textContent='Recipes could not load. Reload the page to try again.';
});
let externalRequest;
$('external-recipes').onsubmit = async event=>{
  event.preventDefault();
  const fields = event.target.elements;
  const query = fields.query.value.trim();
  if (!query) return;
  externalRequest?.abort();
  const controller = externalRequest = new AbortController();
  const status = $('external-recipe-status');
  const results = $('external-recipe-results');
  const params = new URLSearchParams({q:query,limit:'12'});
  if (fields.calories.value) params.set('max_calories',fields.calories.value);
  results.replaceChildren();
  status.textContent='Searching USDA MyPlate Kitchen…';
  try {
    const response = await fetch('https://myplate.food/api/v1/recipes?'+params,
      {credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.any([controller.signal,AbortSignal.timeout(10000)])});
    if (!response.ok) throw Error();
    const payload = await response.json();
    if (controller.signal.aborted) return;
    const matches = payload.results.filter(recipe=>typeof recipe.name==='string' && recipe.name.trim() &&
      /^[a-z0-9-]+$/.test(recipe.slug));
    status.textContent=matches.length ? 'Showing '+matches.length+' of '+payload.total+' USDA results.' : 'No USDA recipes match.';
    results.replaceChildren(...matches.map(recipe=>{
      const item = element('li');
      const link = element('a',recipe.name);
      link.href='https://myplate.food/recipes/'+recipe.slug;
      link.target='_blank';
      link.rel='noopener noreferrer';
      item.append(link);
      if (Number.isFinite(recipe.calories)) item.append(' · '+format.format(recipe.calories)+' kcal/serving');
      const copyStatus = element('span');
      copyStatus.setAttribute('role','status');
      item.append(' ',copyRecipeButton({...recipe,url:link.href,steps:undefined,servings:1},[],copyStatus),copyStatus);
      return item;
    }));
  } catch {
    if (!controller.signal.aborted) status.textContent='USDA recipe search is unavailable. Try again or browse MyPlate.food.';
  }
};

Promise.allSettled([loadJson('verified-recipes.json'),loadJson('bbc-protein-recipes.json'),
  loadJson('source-recipe-ingredients.json')]).then(([original, bbc, ingredients])=>{
  const recipes = [original, bbc].flatMap(result=>result.status==='fulfilled' ? result.value : []);
  if (!recipes.length) throw Error('Source recipes unavailable');
  const source = $('verified-source');
  const protein = $('verified-protein');
  const calories = $('verified-calories');
  const query = $('verified-query');
  const more = $('verified-more');
  let shown = 24;
  for (const name of [...new Set(recipes.map(recipe=>recipe.source))].sort()) source.append(new Option(name,name));
  function renderVerified() {
    const terms = query.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const matches = recipes.filter(recipe=>terms.every(term=>recipe.name.toLowerCase().includes(term)) &&
      (!source.value || recipe.source===source.value) &&
      (!protein.value || recipe.protein>=Number(protein.value)) &&
      (!calories.value || recipe.kcal<=Number(calories.value)));
    $('verified-status').textContent = matches.length ?
      'Showing '+Math.min(shown,matches.length)+' of '+matches.length+' source recipes' :
      'No source recipes match these filters.';
    more.hidden = shown>=matches.length;
    $('verified-list').replaceChildren(...matches.slice(0,shown).map(recipe=>{
      const card = element('article',undefined,'verified-recipe');
      const body = element('div');
      if (recipe.image) card.append(recipePhoto(recipe));
      const approx = recipe.approximate ? 'About ' : '';
      const nutrition = [
        [recipe.kcal,'kcal'],[recipe.protein,'g protein'],[recipe.carbs,'g carbs'],
        [recipe.fat,'g fat'],[recipe.fiber,'g fibre']
      ].filter(([value])=>Number.isFinite(value)).map(([value,label])=>format.format(value)+' '+label);
      body.append(element('h3',recipe.name),element('p',recipe.source+' · '+recipe.serving),
        element('p',approx+nutrition.join(' · ')));
      if (recipe.categoryArt) body.append(element('small','AI-generated category illustration','recipe-credit'));
      const link = element('a','View original recipe');
      link.href=recipe.url;
      link.target='_blank';
      link.rel='noopener noreferrer';
      const save = element('button','Save serving to My Foods');
      save.type='button';
      const id = 'momentum-source:'+recipe.id;
      const status = element('span');
      status.setAttribute('role','status');
      const updateSaved = exists=>{
        save.disabled=exists;
        save.textContent=exists?'Saved to My Foods':'Save serving to My Foods';
      };
      try { updateSaved((savedState().favorites ?? []).some(food=>food.id===id)); } catch {}
      save.onclick=()=>{
        try {
          const state=savedState();
          const favorites=state.favorites ?? [];
          if (!favorites.some(food=>food.id===id)) {
            const serving={id,name:recipe.name,unit:recipe.serving,amount:1,source:recipe.source,sourceUrl:recipe.url,
              ...Object.fromEntries([...keys,...extras].filter(key=>Number.isFinite(recipe[key])).map(key=>[key,recipe[key]]))};
            localStorage.setItem(storageKey,JSON.stringify({...state,favorites:[...favorites,serving]}));
          }
          updateSaved(true);
        } catch { status.textContent='Could not save to My Foods.'; }
      };
      const actions=element('div',undefined,'line verified-actions');
      const publishedServing = {name:recipe.name,unit:recipe.serving,amount:1,source:recipe.source,sourceUrl:recipe.url,
        ...Object.fromEntries([...keys,...extras].filter(key=>Number.isFinite(recipe[key])).map(key=>[key,recipe[key]]))};
      const imported = ingredients.value?.[recipe.id];
      const rows = imported ? recipeIngredientRows(imported.ingredients) : [publishedServing];
      const draft = imported ? {...recipe,servings:imported.recipeServings ?? 1,needsYield:!imported.recipeServings} : recipe;
      actions.append(link,save,copyRecipeButton(draft,rows,status),status);
      body.append(actions);
      card.append(body);
      return card;
    }));
  }
  source.onchange=protein.oninput=calories.oninput=query.oninput=()=>{
    shown=24;
    renderVerified();
  };
  more.onclick=()=>{
    shown+=24;
    renderVerified();
    const firstNew = $('verified-list').children[shown-24]?.querySelector('a');
    if (firstNew) firstNew.focus();
  };
  renderVerified();
}).catch(()=>{ $('verified-status').textContent='Verified recipe finds could not load.'; });
