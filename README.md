# Momentum

A responsive food diary for desktop and mobile browsers.

Run `python -m http.server 8765 --bind 127.0.0.1` in this folder and open http://localhost:8765. Search the bundled catalog, enter a package barcode, reuse a recent food, or enter nutrition manually. A portion of 0.5 for a 100 g food logs 50 g.

Diary data and goals stay in browser storage. Use Goals & backup to export and restore JSON, and save exported backups to the linked private Drive folder. There is currently no automatic Drive sync. Default goals are editable placeholders.

The catalog contains 7,793 USDA FoodData Central SR Legacy records with energy and all three macros. Rebuild it with `python build_catalog.py`. Package barcode lookup uses Open Food Facts (ODbL) and requires a network connection. Verify packaged values against the label.

- [USDA downloads](https://fdc.nal.usda.gov/download-datasets/)
- [Open Food Facts API and license](https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/)
- [MyFitnessPal logging reference](https://support.myfitnesspal.com/hc/en-us/articles/360032622491-Getting-started-with-Quick-Log)
- [Momentum design in Stitch](https://stitch.withgoogle.com/projects/8082779150695448934)

To reuse logged foods, select Save meal or recipe on a meal card and choose the foods to include. A saved meal logs the original entries together. A recipe calculates nutrition per serving from the batch yield. Both are included in diary backups.

Supported browsers can search by a spoken food name or read a barcode from a package photo. Typed lookup works without those browser features. Meal recognition from photos, natural-language multi-food logging, automatic Drive sync, and native iOS integration are still pending.

## Design references

| Momentum flow | One Page Love reference | Adaptation |
| --- | --- | --- |
| Landing, direct diary entry | [Off The Wall](https://onepagelove.com/off-the-wall), [Flow Party](https://onepagelove.com/flow-party-on-demand) | Asymmetrical hero, scroll reveals and a persistent diary link |
| Portions, calories and macros | [Patina](https://onepagelove.com/patina), [Whirly Birdie](https://onepagelove.com/whirly-birdie) | Live portion control and a dial that responds to the value |
| Search, recent, barcode, voice and quick add | [Supaste](https://onepagelove.com/supaste), [Clover](https://onepagelove.com/clover) | Search and mode changes within one focused surface |
| Meal and recipe library | [Addy](https://onepagelove.com/addy) | Separate discovery from the selected item's actions |
| Goals, export and restore | [Luffu](https://onepagelove.com/luffu) | Keep settings clear and outside the main diary flow |

[Editable Figma screens](https://www.figma.com/design/hA8KhcF9wJDZw0l7oDOZUo) · [Stitch redesign project](https://stitch.withgoogle.com/projects/8082779150695448934)
