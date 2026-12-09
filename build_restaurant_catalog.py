"""Extract menu nutrition from official PDFs using PyMuPDF.

Pass a folder containing the three PDFs named in SOURCES.
"""
import json
from pathlib import Path
import re
import sys

import pymupdf

SOURCES = {
    "mcdonalds-india": ("McDonald's India (North & East)", "https://mcdindia.com/wp-content/uploads/2025/12/product-nutritional-information-bookletpdf.pdf"),
    "burger-king-india": ("Burger King India (2022)", "https://d1rgpf387mknul.cloudfront.net/1663579454pdfBurgerKingNutritionAllergenChart190922pdf"),
    "taco-bell-india": ("Taco Bell India", "https://www.tacobell.co.in/pub/media/pdf/nutritional-info-new.pdf"),
}
NUM = r"\d+(?:\.\d+)?"

def mcd(page):
    text = page.get_text()
    pattern = rf"\(RDA\)\s+([^\n]+(?:\n(?!\s*Serve Size)[^\n]+){{0,3}}?)\s+Serve Size\s*\((?:g|ml)\)\s*({NUM}\s*(?:g|ml))\s"
    match = re.search(pattern, text, re.I)
    labels = ["Energy", "Protein", "Total carbohydrate", "Total fat"]
    values = [re.search(rf"{key}\s*\((?:kcal|g)\)\s*({NUM})", text, re.I) for key in labels]
    if match and all(values):
        yield (*match.groups(), *(value[1] for value in values))

def numeric_lines(page, count):
    for line in page.get_text(sort=True).splitlines():
        normalized = " ".join(line.split())
        match = re.fullmatch(rf"\d+ (.+?) ((?:{NUM} ){{{count - 1}}}{NUM})", normalized)
        if match:
            yield match[1], match[2].split()

def burger_king(page):
    for name, values in numeric_lines(page, 9):
        portion, kcal, carbs, _, fat, _, _, protein, _ = values
        yield name, portion + " g", kcal, protein, carbs, fat

def taco_bell(page):
    suffix = " ".join([f"({NUM})"] * 10)
    for line in page.get_text(sort=True).splitlines():
        match = re.fullmatch(rf"\d+ (.+?) 1 ({NUM}\s*(?:g|ml)) {suffix}", " ".join(line.split()), re.I)
        if match:
            name, portion, kcal, protein, carbs, _, _, fat, *_ = match.groups()
            yield name, portion, kcal, protein, carbs, fat

def build(folder):
    rows = []
    for (file, (brand, url)), parse in zip(SOURCES.items(), (mcd, burger_king, taco_bell), strict=True):
        records = []
        with pymupdf.open(folder / (file + ".pdf")) as document:
            for index, page in enumerate(document, 1):
                for name, portion, kcal, protein, carbs, fat in parse(page):
                    records.append(dict(name=f"{brand} · {' '.join(name.split())}",
                                        unit=re.sub(r"(?<=\d)\s*(?=[a-z])", " ", portion, flags=re.I),
                                        kcal=float(kcal), protein=float(protein), carbs=float(carbs), fat=float(fat),
                                        source=brand + " nutrition sheet", sourceUrl=f"{url}#page={index}"))
        if len(records) < 20:
            raise ValueError(f"Too few complete rows for {file}: {len(records)}")
        print(f"{file}: {len(records)}")
        rows.extend(records)
    return rows

if __name__ == "__main__":
    target = Path(__file__).with_name("restaurant-catalog.json")
    target.write_text(json.dumps(build(Path(sys.argv[1])), indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
