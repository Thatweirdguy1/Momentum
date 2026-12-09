"""Build the USDA catalog. Use --survey for FNDDS or --foundation for Foundation Foods."""
import io
import json
from pathlib import Path
import sys
from urllib.request import urlopen
from zipfile import ZipFile

survey = "--survey" in sys.argv
foundation = "--foundation" in sys.argv
archive_name, root, dataset, filename, minimum = (
    ("foundation_food_json_2026-10-29", "FoundationFoods", "Foundation October 2026", "foundation-catalog.json", 200)
    if foundation else
    ("survey_food_json_2024-10-31", "SurveyFoods", "FNDDS 2021–23", "survey-catalog.json", 5000)
    if survey else
    ("sr_legacy_food_json_2018-04", "SRLegacyFoods", "SR Legacy", "catalog.json", 7000)
)
url = f"https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_{archive_name}.zip"
with urlopen(url, timeout=60) as response, ZipFile(io.BytesIO(response.read())) as archive:
    source = next(name for name in archive.namelist() if name.endswith(".json"))
    foods = json.loads(archive.read(source))[root]
rows = []
extra = {1079:"fiber", 1093:"sodium", 1087:"calcium", 1089:"iron", 1092:"potassium", 1162:"vitaminC", 1258:"saturatedFat"}
for food in foods:
    values = {item["nutrient"]["id"]: item["amount"] for item in food["foodNutrients"] if "amount" in item}
    if foundation and 1008 not in values:
        energy = values.get(2048, values.get(2047))
        if energy is not None:
            values[1008] = energy
    if all(key in values for key in (1008, 1003, 1005, 1004)):
        nutrients = {key: values[code] for code, key in extra.items() if code in values}
        sugar = values.get(2000, values.get(1063))
        if sugar is not None:
            nutrients["sugar"] = sugar
        rows.append(dict(name=food["description"], unit="100 g", kcal=values[1008],
                         protein=values[1003], carbs=values[1005], fat=values[1004],
                         source=f"USDA FoodData Central {dataset} · {food['fdcId']}", **nutrients))
assert len(rows) > minimum
Path(__file__).with_name(filename).write_text(
    json.dumps(rows, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
)
print(f"Built {len(rows):,} food records")
