"""Build the USDA catalog. Pass --survey to build FNDDS 2021–23 instead."""
import io
import json
from pathlib import Path
import sys
from urllib.request import urlopen
from zipfile import ZipFile

survey = "--survey" in sys.argv
archive_name, root, dataset, filename, minimum = (
    ("survey_food_json_2024-10-31", "SurveyFoods", "FNDDS 2021–23", "survey-catalog.json", 5000)
    if survey else
    ("sr_legacy_food_json_2018-04", "SRLegacyFoods", "SR Legacy", "catalog.json", 7000)
)
url = f"https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_{archive_name}.zip"
with urlopen(url, timeout=60) as response, ZipFile(io.BytesIO(response.read())) as archive:
    source = next(name for name in archive.namelist() if name.endswith(".json"))
    foods = json.loads(archive.read(source))[root]
rows = []
for food in foods:
    values = {item["nutrient"]["id"]: item["amount"] for item in food["foodNutrients"] if "amount" in item}
    if all(key in values for key in (1008, 1003, 1005, 1004)):
        rows.append(dict(name=food["description"], unit="100 g", kcal=values[1008],
                         protein=values[1003], carbs=values[1005], fat=values[1004],
                         source=f"USDA FoodData Central {dataset} · {food['fdcId']}"))
assert len(rows) > minimum
Path(__file__).with_name(filename).write_text(
    json.dumps(rows, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
)
print(f"Built {len(rows):,} food records")
