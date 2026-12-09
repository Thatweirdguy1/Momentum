"""Select recent, complete label servings from a USDA branded JSON ZIP."""
import json
import sys
import zipfile
from datetime import datetime

import ijson

from build_packaged_off_catalog import ALTERNATES, ROOT, key, matches_product, valid, valid_barcode

LABEL_FIELDS = dict(kcal="calories", protein="protein", carbs="carbohydrates", fat="fat",
                    sugar="sugars", fiber="fiber", sodium="sodium", saturatedFat="saturatedFat")


def run(path):
    brands = (ROOT / "docs/sources/packaged-brands.txt").read_text(encoding="utf-8-sig").splitlines()
    lookup = {key(alias): brand for brand in brands for alias in [brand, *ALTERNATES.get(brand, [])]}
    # Keep the newest USDA snapshot for each barcode, including incomplete snapshots.
    latest = {}
    with zipfile.ZipFile(path) as archive, archive.open(next(n for n in archive.namelist() if n.endswith(".json"))) as source:
        for item in ijson.items(source, "BrandedFoods.item", use_float=True):
            barcode = item.get("gtinUpc", "")
            if not valid_barcode(barcode):
                continue
            brand = next((lookup[k] for field in ("brandName", "subbrandName", "brandOwner")
                          if (k := key(item.get(field) or "")) in lookup), None)
            if not brand or not matches_product(brand, item["description"]):
                continue
            market = item.get("marketCountry")
            if not market:
                continue
            index = (barcode.lstrip("0"), market)
            date = datetime.strptime(item["publicationDate"], "%m/%d/%Y").date()
            rank = (date, item["fdcId"])
            if index not in latest or rank > latest[index][0]:
                latest[index] = (rank, brand, item)

    foods = []
    totals = dict.fromkeys(brands, 0)
    seen = set()
    for _, brand, item in sorted(latest.values(), key=lambda row: row[0], reverse=True):
        if totals[brand] >= 10:
            continue
        size, unit = item.get("servingSize"), (item.get("servingSizeUnit") or "").lower()
        if not isinstance(size, (int, float)) or not .1 <= size <= 2000 or unit not in ("g", "ml"):
            continue
        nutrients = item.get("labelNutrients", {})
        values = {name: nutrients.get(field, {}).get("value") for name, field in LABEL_FIELDS.items()}
        core = [values[field] for field in ("kcal", "protein", "carbs", "fat")]
        market = item["marketCountry"]
        description = item["description"].strip()
        if description.isupper():
            description = description.title()
        title = f"{brand} · {description} ({market})"
        index = key(title), size, unit
        if (len(title) > 160 or index in seen or any(v is None for v in core)
                or not valid([v * 100 / size for v in core])):
            continue
        fdc_id = item["fdcId"]
        foods.append(dict(name=title, unit=f"{size:g} {'mL' if unit == 'ml' else unit}", brand=brand,
                          market=market, barcode=item["gtinUpc"],
                          source=f"Packaged label · USDA FoodData Central Branded · {fdc_id}",
                          sourceUrl=f"https://fdc.nal.usda.gov/food-details/{fdc_id}/nutrients",
                          **{k: v for k, v in values.items() if v is not None and v >= 0}))
        seen.add(index)
        totals[brand] += 1
    (ROOT / "packaged-usda-catalog.json").write_text(
        json.dumps(foods, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(len(foods), sum(n > 0 for n in totals.values()))


if __name__ == "__main__":
    run(sys.argv[1])
