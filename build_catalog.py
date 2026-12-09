"""Build the bundled food catalog from USDA FoodData Central SR Legacy."""
import io
import json
from pathlib import Path
from urllib.request import urlopen
from zipfile import ZipFile

url = "https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_json_2018-04.zip"
with urlopen(url, timeout=60) as response, ZipFile(io.BytesIO(response.read())) as archive:
    source = next(name for name in archive.namelist() if name.endswith(".json"))
    foods = json.loads(archive.read(source))["SRLegacyFoods"]
rows = []
for food in foods:
    values = {item["nutrient"]["id"]: item["amount"] for item in food["foodNutrients"] if "amount" in item}
    if all(key in values for key in (1008, 1003, 1005, 1004)):
        rows.append(dict(name=food["description"], unit="100 g", kcal=values[1008],
                         protein=values[1003], carbs=values[1005], fat=values[1004],
                         source=f"USDA FoodData Central SR Legacy · {food['fdcId']}"))
assert len(rows) > 7000
Path(__file__).with_name("catalog.json").write_text(
    json.dumps(rows, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
)
print(f"Built {len(rows):,} food records")
