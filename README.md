# Momentum

**A food diary for the meals you actually eat.** Search foods, track calories and macros, and keep the recipes worth making again.

![Momentum landing page with the live portion dial](docs/screenshots/landing.png)

[Run locally](#run-locally) · [Feature coverage](#feature-coverage) · [Figma design](https://www.figma.com/design/hA8KhcF9wJDZw0l7oDOZUo) · [Stitch concepts](https://stitch.withgoogle.com/projects/8082779150695448934)

## From plate to diary

| | |
| --- | --- |
| **Find foods** | Search foods, restaurant menus, and packaged products across 346 brands. Enter a packaged barcode, reuse recent foods, or enter calories and macros directly. |
| **Log your day** | Use one Log Food button for breakfast, lunch, dinner, and one Snacks section. Track meal macros, water, and notes, or copy foods to another date. |
| **Save what you cook** | Build foods, meals, and recipes directly in the library without logging them. Reuse meals or scale a recipe by servings. |
| **Keep your data** | Export food entries as CSV, or export and restore a complete JSON backup including saved meals and recipes. |

| Desktop diary | Mobile food search |
| --- | --- |
| ![Desktop diary with calorie ring and meal macro totals](docs/screenshots/diary.png) | ![Mobile food search with stacked result cards](docs/screenshots/mobile-logging.png) |

![Full-page food search on desktop](docs/screenshots/search.png)

[See the nutrition calculators](docs/screenshots/calculators.png)

## Run locally

```sh
python -m http.server 49183 --bind 127.0.0.1
```

Open [localhost:49183](http://localhost:49183), or bookmark [the direct diary view](http://localhost:49183/#diary). Open **Log Food** for the dedicated search page. Results update as you type, and weight-based foods accept grams or portions with a live calorie preview. Diary data stays in browser storage. Use **Goals & backup** to export before clearing browser data. Packaged barcode lookup needs an internet connection. Live scanning and speech require compatible browser APIs and device permissions. Use typed entry wherever those APIs are absent.

The homepage links to the separate diary, food logger, library, progress, meal planner, and calculator menu. Use **Print diary** for a printable view.

## Calculators

Open **Calculators** and choose a dedicated page for BMI, resting energy, maintenance, cut, bulk, or macros. Maintenance and calorie scenarios ask about movement outside workouts, weekly exercise, and observed intake during stable weight. Estimates are independent of diary goals.

## Feature coverage

Momentum is working toward the features described in the [MyFitnessPal plan comparison](https://support.myfitnesspal.com/hc/en-us/articles/34889191368077-The-difference-between-Free-Premium-and-Premium) and its [Premium feature guide](https://support.myfitnesspal.com/hc/en-us/articles/360032625951-MyFitnessPal-Premium-features).

| Area | Working in Momentum | Still open |
| --- | --- | --- |
| Food logging | Search, typed barcode, compatible live barcode camera and photo scanning, optional local photo identification, spoken multi-food suggestions, edit/delete, quick add, recent and frequent foods, editable My Foods, timestamps, and batch logging | Hosted photo identification, broader natural-language quantity parsing, and physical-device camera validation |
| Diary and goals | Daily calories and macros, per-meal macros, water, notes, complete or reopen a diary date, copy food to another date, gram or percentage targets, weekday and meal calorie goals, copy to multiple dates, seven-day nutrition summary, fasting history, nutrient breakdown with contributors, exercise and measurements | Five-week completion projection, expanded net-carb coverage, exercise-device integrations |
| Meals and recipes | Save logged foods as meals or recipes, copy and customize recipe cards, match or enter ingredients, import Recipe JSON-LD ingredients or nutrition, browse discovery sources, schedule meals and generate shopping quantities | Broader URL import on sites that restrict browser requests, automated meal plans, and dietary preferences |
| Data and progress | Local storage, food CSV, JSON backup and restore | Automatic Drive sync, richer progress reports, diary sharing and partner integrations |

## Design references

The current design uses olive ink, warm paper, and citron. The landing page includes a live portion dial and motion that respects reduced-motion preferences.

| Flow | One Page Love reference |
| --- | --- |
| Landing and navigation | [Off The Wall](https://onepagelove.com/off-the-wall), [Flow Party](https://onepagelove.com/flow-party-on-demand) |
| Interactive portion preview | [Patina](https://onepagelove.com/patina), [Whirly Birdie](https://onepagelove.com/whirly-birdie) |
| Search and entry modes | [Supaste](https://onepagelove.com/supaste), [Clover](https://onepagelove.com/clover) |
| Library and settings | [Addy](https://onepagelove.com/addy), [Luffu](https://onepagelove.com/luffu) |

## Nutrition sources

### Packaged foods

Select **Packaged labels** in Log Food and search for a brand or product. The [coverage report](docs/sources/packaged-brand-coverage.csv) lists source counts and a linked example for all 346 audited brands. The catalog has 6,561 records, including new protein, dairy, beverage, pantry and snack brands. Results show the market and serving basis where provided by the source. Compare the flavour, preparation, package and serving with your label. An item can appear in more than one source.

- [Direct product lookups](packaged-catalog.json) include manufacturers, public nutrition-label databases and identified secondary listings.
- The [USDA branded selection](packaged-usda-catalog.json) comes from the October 2026 [FoodData Central Branded Foods JSON download](https://fdc.nal.usda.gov/download-datasets/). These rows use the published label serving. To rebuild, install `ijson` and run `python build_packaged_usda_catalog.py PATH_TO_BRANDED_JSON_ZIP`.
- The [community catalog](packaged-off-catalog.json) contains information from [Open Food Facts](https://world.openfoodfacts.org/data), made available under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) with individual contents under [DbCL 1.0](https://opendatacommons.org/licenses/dbcl/1-0/). Momentum selects brand matches from the [Feed Me country export](https://www.feed-me-app.com/open-data.html), adds source links and market labels, and keeps calories and core macros per 100 g or 100 mL. Run `python build_packaged_off_catalog.py` to rebuild. These are community transcriptions.

Run `python check_packaged_coverage.py` to check the catalog fields and regenerate the coverage report.

### Rajma recipe collection

Open **Momentum Recipes** and choose **Rajma**. Thirteen supplied recipes use the collection’s ingredient assumptions for calories, protein and fibre. The importer checks each displayed ingredient row, recalculates serving totals from unrounded inputs, and tests the collection’s targets on each recipe and the optional sesame variant. The calculation can be rerun with `python build_rajma_recipes.py PATH_TO_Vegetarian_Rajma_Recipe_Collection.md`.

Three original adaptations inspired by the [NHS rajma curry](https://www.nhs.uk/healthier-families/recipes/kidney-bean-rajma-curry/), [Usha Cook’s kidney-bean salad](https://www.ushacook.com/en/recipes/kidney-beans-rajma-salad), and [Ishri’s rajma chaat](https://www.ishrikitchen.com/post/rajma-chaat) use USDA SR Legacy ingredient records. The three adaptations can be saved, copied, and edited. All Rajma cards include [FDA kidney-bean preparation guidance](https://www.fda.gov/media/83271/download). The figures are recipe estimates and the recipes have not been kitchen-tested.

The searchable catalog includes 7,793 USDA SR Legacy foods, 5,431 [USDA FNDDS 2021–23 survey foods](https://fdc.nal.usda.gov/download-datasets/), 374 USDA Foundation Foods, and 236 restaurant items. Run `python build_catalog.py` for SR Legacy and `python build_catalog.py --survey` for FNDDS. Use the same builder with `--foundation` for the October 2026 USDA Foundation release. Barcode results come from [Open Food Facts](https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/) under ODbL. Verify packaged foods against the product label. Default goals are editable placeholders.


The restaurant catalog includes complete rows extracted from official nutrition PDFs for [McDonald's India (North & East)](https://mcdindia.com/wp-content/uploads/2025/12/product-nutritional-information-bookletpdf.pdf), [Burger King India (2022)](https://d1rgpf387mknul.cloudfront.net/1663579454pdfBurgerKingNutritionAllergenChart190922pdf), and [Taco Bell India](https://www.tacobell.co.in/pub/media/pdf/nutritional-info-new.pdf). Values are per published serving and apply to the listed market. Results link to their source PDF page. With PyMuPDF installed, run python build_restaurant_catalog.py PATH_TO_PDFS to rebuild the catalog.
### International reference data

The source selector can restrict a search to a national database or restaurant menus.

| Added source | Searchable records |
| --- | ---: |
| Health Canada Canadian Nutrient File 2026 | 5,993 |
| Australia AUSNUT | 3,735 |
| France ANSES Ciqual | 3,315 |
| UK CoFID | 2,852 |
| USDA records beyond the existing catalog | 55 |

Canadian data comes from [Health Canada](https://open.canada.ca/data/en/dataset/1b6139bd-ed7e-4043-bc28-ff00e10f3109) under the Open Government Licence – Canada. The other tables are adapted from Peter Carter’s [Food Info Harmonized Food Composition Dataset v1](https://doi.org/10.5281/zenodo.21527348), CC BY 4.0. The importer selects energy and macros, converts published kJ to kcal when needed, removes USDA IDs already bundled, and preserves database attribution. Values are per 100 g and national carbohydrate definitions can differ.

To rebuild, place the Food Info ZIP as `harmonized.zip` and the Canadian archive as `cnf2026.zip` in a folder and pass it to `python build_international_catalog.py`.
The diary's nutrient breakdown distinguishes missing values from measured zeroes. Exercise calories are shown separately from food goals. Published recipe imports use structured per-serving nutrition and do not infer ingredient quantities.

The barcode fallback bundles [ZXing JS 0.23.0](https://www.npmjs.com/package/@zxing/library/v/0.23.0), under [Apache 2.0](vendor/zxing-LICENSE.txt). Camera access still depends on browser permissions and a secure origin.

Feature design references include [Cronometer’s daily nutrient report](https://support.cronometer.com/hc/en-us/articles/32689033683220-Mobile-Daily-Report) for nutrient contributors and [MacroFactor’s food timeline](https://macrofactor.com/timeline-based-food-logger/) for reviewing a batch before logging.
### More Indian restaurant data

The searchable restaurant expansion adds 804 [Starbucks India](https://www.starbucks.in/assets/pdf/TATA%20Starbucks_NI_Guide_Food_and_Bev.pdf) entries, 241 [Pizza Hut India](https://www.pizzahut.co.in/nutrition) entries, 164 [Blue Tokai](https://nutritionalvalue.bluetokaicoffee.com/btc/) entries, 45 [California Burrito](https://trans.californiaburrito.in/nutrition) calculator components, and 54 [Domino's India](https://m.dominos.co.in/jfl-discovery-ui/en/pwa/nutritional-info) pizza variants. Domino's entries use the slice count printed for each size and crust. California Burrito entries represent individual components, so build an order by adding what you selected. Blue Tokai rows with macros inconsistent with their published gram serving were omitted. The earlier McDonald’s, Burger King and Taco Bell India records remain searchable.

The homepage and calculator index draw on [The Drake’s boxed navigation](https://maxibestof.one/sections/the-drake-section-header-u3fp8c) and [MaxiBestOf’s food and drink collection](https://maxibestof.one/websites/food-drink), alongside the earlier One Page Love references.
To rebuild the additional restaurant catalog, provide the official Pizza Hut and Starbucks India PDFs as pizza-hut-india.pdf and starbucks-india.pdf, and the Blue Tokai public all-menu response as blue-tokai-3.json. Run python build_chain_catalog.py with that folder path. The reviewed Domino’s and California Burrito records are stored in docs/sources.

No complete, serving-specific macro table was verified for Sagar Ratna or Third Wave Coffee in this pass.

Recipe URL import works with public HTTPS pages that allow cross-origin browser requests and publish Recipe JSON-LD nutrition or ingredients. The paste option covers pages that restrict browser access. Choose **Build from the ingredient list** to match the ingredients to catalog foods or enter their nutrition manually.

For optional local meal photo recognition, run Ollama on the same computer as the browser and install the vision model with ollama pull gemma3:4b. Open Momentum on localhost or 127.0.0.1 to see the photo option. Photos are sent to Ollama on that computer. The resulting names suggest catalog searches and require a portion and confirmation before logging.

Automatic Google Drive sync is pending. The available Drive workflow uses JSON backup and restore.

## Nutrition reports

Open Nutrition from the homepage or the diary. Switch between Calories, Nutrients, and Macros for a day or seven days ending on the selected date. Reports include meal calorie shares, net calories after recorded exercise, macro energy shares versus goals, nutrient coverage, leading food contributors, and CSV export. Optional nutrient goals are included in JSON backups.
![Momentum nutrient report](docs/screenshots/nutrition.png)

In Goals & backup, rename any of the four meal slots while keeping existing food in its original slot. You can opt in to adding reported exercise calories to the daily calorie goal. Macro goals do not change. Exercise and measurements each have a separate CSV export.

Quick Log adds the displayed default portion directly from search results. The diary can copy one meal to another date or meal, and scheduled meals can be logged with their planned quantities. In Goals & backup, choose a dashboard focused on macros, heart nutrients, or carb nutrients. Nutrition reports include a net-carbohydrate estimate for comparable USDA entries with fiber data and show coverage for partial totals.

Use **Complete diary** below the meal sections to mark a logged day as complete. Completed dates appear in the seven-day nutrition history and persist in JSON backups. Select **Reopen diary** to undo completion, or add, edit or delete food to reopen the date automatically.

In **Goals & backup**, choose mL, US fluid ounces, or US cups and set an optional daily water goal. The diary offers quick amounts, custom amounts, individual removal, and undo. **Water CSV** exports each entry in mL.

In Food library, search saved meals and recipes by name or ingredient. Download a single meal or recipe as a Momentum JSON file, or import one and review it before adding it to your library. Shared files contain the recipe and its nutrition, without diary history or timestamps. The seven-day shopping list supports checkboxes, extra items, and downloadable text.

## Momentum Recipes

[Momentum Recipes](recipes.html) is the public collection. Visitors can browse 22 pictured Momentum recipes and eight pictured source recipes without an account. The Rajma and source-recipe images are AI-generated serving illustrations. Food quantities and nutrition come from the listed ingredients or the linked publisher.

**Verified recipe finds** also includes 174 dishes from [Good Food](https://www.bbcgoodfood.com/recipes/collection/high-protein-recipes) and [BBC Food](https://www.bbc.co.uk/food/collections/power_up_on_protein). Search by name, publisher, minimum protein or maximum calories. Cards show publisher nutrition and the published serving basis, link to the original ingredients and method, and can save a serving to My Foods. The collection uses AI-generated category images in Momentum's visual style.

The [recipe audit](docs/sources/bbc-protein-recipe-audit.csv) records all 182 links reviewed. Good Food core values were cross-checked against both its visible table and structured data. BBC Food values came from explicit serving notes. The importer preserves preparation exclusions and checks that calories are broadly consistent with the macros. When a publisher reports salt instead of sodium, 1 g of salt is recorded as 400 mg of sodium. Three exact or close duplicates were excluded. Five recipes with incomplete or inconsistent nutrition are listed in the audit for review.

To rerun the import, install Scrapling and run `python audit_bbc_recipes.py PATH_TO_TEMP_AUDIT_JSON` followed by `python build_bbc_recipe_cards.py PATH_TO_TEMP_AUDIT_JSON`.

To post as the owner, [edit the public recipe collection on GitHub](https://github.com/Thatweirdguy1/Momentum/edit/main/public-recipes.json). Copy an existing recipe object and give it a new lowercase hyphenated ID. Include a name, category, prep time, number of servings, method, and ingredients with weights in grams and USDA FoodData Central IDs from catalog.json. Upload your image under assets/ and reference that path in image. Omit imageTile for an ordinary single photo. Commit the change to the branch your site serves. GitHub write access controls publishing. Readers can change their own saved copy without editing the public collection.

On Momentum Recipes, choose **Create your own recipe** to build a private recipe from catalog foods or custom ingredients. Review the serving yield and live nutrition per serving, and add optional cooking steps. Saved and shared recipes preserve the method. The button does not publish to the public collection or log a meal.

**Copy & edit recipe** opens a separate draft on every recipe card, including MyPlate search results. All 182 built-in source recipes include the publisher's ingredient list. Live MyPlate results open a draft with the original link. Select or enter complete nutrition for each ingredient before saving. The published serving remains available through **Save serving to My Foods**. Run `python build_source_recipe_ingredients.py` to refresh the built-in lists with Scrapling.

In **Log Food → Frequent**, Momentum ranks repeated foods for the selected meal. In **My Foods**, edit a saved food for future use. Earlier diary entries retain the nutrition recorded at the time.

Recipe finder filters can be combined by diet, meal, category, calories, minimum protein or fiber, maximum carbohydrates, active time, and preparation style. Vegetarian includes vegan recipes. Nutrition values are per serving and filters are browsing criteria. Public recipe editors can set diet, meal, activeMinutes, and tags alongside the existing recipe fields.

The page also offers live, user-initiated lookup of the USDA MyPlate Kitchen collection through [MyPlate.food](https://myplate.food/recipes). Its search supports a calorie cap and opens the original recipe details. The site does not bulk-republish the third-party API feed. Good Food's lighter-meal and high-protein collections are linked as additional resources.

Choose **Copy & edit recipe** on a public recipe card or **Copy & edit** on a saved recipe. Replace an ingredient by searching the catalog or My Foods, remove it, or add another. When a substitute uses the same serving unit, the old quantity carries over. The nutrition preview updates while you edit, and saving creates a separate library entry.

Verified recipe finds are dated, linked nutrition records from MedlinePlus/Food Hero, the American Heart Association, HHS Real Food Show and USDA MyPlate Kitchen via MyPlate.food. The serving size comes from the publisher and estimates retain that label. Directions stay on the source sites. Saving one adds the published serving to My Foods for later logging.
