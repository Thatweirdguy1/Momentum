"""Build the additional reference-food catalog from the Food Info and CNF archives."""
from collections import Counter, defaultdict
import csv
import io
import json
import math
from pathlib import Path
import sys
from zipfile import ZipFile

ROOT = Path(__file__).parent
FOOD_INFO = "https://doi.org/10.5281/zenodo.21527348"
CNF = "https://open.canada.ca/data/en/dataset/1b6139bd-ed7e-4043-bc28-ff00e10f3109"
MACROS = ("kcal", "protein", "carbs", "fat")
EXTRA = {
    ("Fiber, total dietary", "G"): "fiber",
    ("Total Sugars", "G"): "sugar",
    ("Fatty acids, total saturated", "G"): "saturatedFat",
    ("Sodium, Na", "MG"): "sodium",
    ("Calcium, Ca", "MG"): "calcium",
    ("Iron, Fe", "MG"): "iron",
    ("Potassium, K", "MG"): "potassium",
    ("Vitamin C, total ascorbic acid", "MG"): "vitaminC",
}

def read(archive, name):
    member = next(file for file in archive.namelist() if file.rsplit("/", 1)[-1] == name)
    with io.TextIOWrapper(archive.open(member), encoding="utf-8-sig", newline="") as stream:
        yield from csv.DictReader(stream)

def add(target, key, value):
    try:
        n = float(value)
    except (ValueError, TypeError):
        return
    if math.isfinite(n) and n >= 0:
        target[key] = n

def complete(name, values, source, url):
    if name.strip() and all(key in values for key in MACROS):
        return dict(name=name, unit="100 g", **values, source=source, sourceUrl=url)

def food_info(path):
    existing = set()
    for filename in ("catalog.json", "survey-catalog.json", "foundation-catalog.json"):
        if not (ROOT / filename).is_file():
            continue
        existing.update(row["source"].rsplit(" · ", 1)[-1]
                        for row in json.loads((ROOT / filename).read_text(encoding="utf-8")))
    mapping = {
        ("Energy", "KCAL"): "kcal",
        ("Energy", "kJ"): "kilojoules",
        ("Energy (Atwater General Factors)", "KCAL"): "atwater",
        ("Energy (Atwater Specific Factors)", "KCAL"): "specific",
        ("Protein", "G"): "protein",
        ("Carbohydrate, by difference", "G"): "carbs",
        ("Carbohydrate, by summation", "G"): "available",
        ("Total lipid (fat)", "G"): "fat",
        **EXTRA,
    }
    with ZipFile(path) as archive:
        facts = defaultdict(dict)
        for row in read(archive, "food_nutrients.csv"):
            key = mapping.get((row["nutrient_name"], row["unit"]))
            if key:
                add(facts[row["food_id"]], key, row["amount_per_100g"])
        for row in read(archive, "foods.csv"):
            source, code = row["source_database"], row["food_id"]
            if source == "USDA FoodData Central" and code in existing:
                continue
            nutrients = facts.get(code, {})
            energy_key = next((key for key in ("kcal", "specific", "atwater") if key in nutrients), None)
            if energy_key:
                nutrients["kcal"] = nutrients[energy_key]
            elif "kilojoules" in nutrients:
                nutrients["kcal"] = round(nutrients["kilojoules"] / 4.184, 2)
            available = "carbs" not in nutrients and "available" in nutrients
            if available:
                nutrients["carbs"] = nutrients["available"]
            suffix = " · available carbohydrate" if available else ""
            result = complete(row["food_name"], {k:v for k,v in nutrients.items() if k in MACROS or k in EXTRA.values()},
                              source + " via Food Info" + suffix, FOOD_INFO)
            if result:
                yield result

def canadian(path):
    mapping = {"208":"kcal", "203":"protein", "205":"carbs", "204":"fat", "291":"fiber", "269":"sugar",
               "606":"saturatedFat", "307":"sodium", "301":"calcium", "303":"iron", "306":"potassium", "401":"vitaminC"}
    with ZipFile(path) as archive:
        facts = defaultdict(dict)
        for row in read(archive, "Nutrient_Amount.csv"):
            if row["Nutrient_Code"] in mapping:
                add(facts[row["Food_Code"]], mapping[row["Nutrient_Code"]], row["Nutrient_Amount"])
        for row in read(archive, "Food_Name.csv"):
            result = complete(row["Food_Description_EN"], facts.get(row["Food_Code"], {}),
                              "Health Canada · Canadian Nutrient File 2026", CNF)
            if result:
                yield result

if __name__ == "__main__":
    folder = Path(sys.argv[1])
    rows = [*food_info(folder / "harmonized.zip"), *canadian(folder / "cnf2026.zip")]
    counts = Counter(row["source"].split(" · available")[0] for row in rows)
    assert len(counts) == 5 and all(count > 0 for count in counts.values())
    assert all(count > 2500 for name, count in counts.items() if not name.startswith("USDA"))
    (ROOT / "international-catalog.json").write_text(
        json.dumps(rows, ensure_ascii=False, separators=(",", ":")), encoding="utf-8"
    )
    print(dict(counts), "total:", len(rows))
