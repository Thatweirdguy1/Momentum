"""Verify packaged catalog fields and regenerate the requested-brand coverage report."""
import csv
import json
import math

from build_packaged_off_catalog import ROOT, key, matches_product, valid_barcode

CATALOGS = ("packaged-catalog", "packaged-usda-catalog", "packaged-off-catalog")


def run():
    brands = (ROOT / "docs/sources/packaged-brands.txt").read_text(encoding="utf-8-sig").splitlines()
    catalogs = [json.loads((ROOT / (source + ".json")).read_text(encoding="utf-8")) for source in CATALOGS]
    assert len(brands) == len(set(brands)) and len(brands) >= 200
    for catalog in catalogs:
        for row in catalog:
            assert row["source"].startswith("Packaged label")
            assert row["sourceUrl"].startswith("https://")
            assert row["unit"] and 0 < len(row["name"]) <= 160
            assert all(math.isfinite(row[k]) and row[k] >= 0 for k in ("kcal", "protein", "carbs", "fat"))
            if "barcode" in row:
                assert valid_barcode(row["barcode"]), row
                assert row["brand"] in brands and row["market"], row
                label, product = row["name"].split(" · ", 1)
                assert label == row["brand"] and matches_product(label, product), row
    with (ROOT / "docs/sources/packaged-brand-coverage.csv").open("w", encoding="utf-8", newline="") as handle:
        writer = csv.writer(handle)
        writer.writerow(["Brand", "Direct lookup records", "USDA label records", "Open Food Facts records",
                         "Example product", "Example source"])
        for brand in brands:
            groups = [[row for row in catalog if row.get("brand") == brand or (
                "brand" not in row and key(row["name"].split(" ", 1)[0]) == key(brand)
            )] for catalog in catalogs]
            example = next((group[0] for group in groups if group), None)
            assert example and key(brand) in key(example["name"]), brand
            writer.writerow([brand, *map(len, groups), example["name"], example["sourceUrl"]])
    print(f"{len(brands)} brands covered", *(f"{source}: {len(rows)}" for source, rows in zip(CATALOGS, catalogs)))


if __name__ == "__main__":
    run()
