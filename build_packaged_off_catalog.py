"""Select requested brands from Feed Me's ODbL Open Food Facts exports."""
import hashlib
import json
import math
import re
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent
MARKETS = "IN US GB FR DE MX BR AU CA IT ES NL NZ IE PL SE BE CH AT CZ DK FI NO PT RO".split()
FIELDS = ("kcal", "protein", "carbs", "fat", "sugar", "saturatedFat", "fiber", "sodium")
ALTERNATES = {
    "Coca-Cola": ["Coke"], "Haldiram's": ["Haldiram", "Haldiram Snacks"],
    "Mountain Dew": ["MTN DEW"], "Maaza": ["Mazza"], "Thums Up": ["Thum Up"],
    "Frooti": ["Parle Agro Frooti"], "Kellogg's": ["Kellogg", "Kelloggs"],
    "Monster Energy": ["Monster"], "Lotus Biscoff": ["Biscoff", "Lotus Bakeries"],
    "Cadbury": ["Cadbury Dairy Milk"], "La Vache qui rit": ["The Laughing Cow"],
    "Walkers": ["Walkers Crisps"], "Wall's": ["Kwality Wall's", "Wall's Ice Cream"],
    "Ferrero Rocher": ["Rocher"], "Nongshim": ["Nong Shim"], "LU": ["LU Biscuits"],
    "Milo": ["Nestlé Milo"], "Parle": ["Parle-G", "Parle Products"],
    "Häagen-Dazs": ["Haagen Dazs"], "Oriental Leaf": ["东方树叶"], "Nongfu Spring": ["农夫山泉"], "Master Kong": ["康师傅"],
    "Uni-President": ["统一", "統一"], "Wahaha": ["娃哈哈"], "Mengniu": ["蒙牛"],
    "Yili": ["伊利"], "Want Want": ["旺旺"],
}
PRODUCT_CHECKS = {
    "A.1.": r"steak|sauce|marinade",
    "Almond Joy": r"^(?!.*\bmounds\b).*(almond|coconut)",
    "ABC": r"soy|soja|kecap|sambal|chili|chilli|sauce|sardine",
    "Bourbon": r"\balfort\b|\bblanchul\b|\belise\b|\broanne\b|\blumonde\b|アルフォート",
    "Bounty": r"coconut|chocolat|miniatures|bounty",
    "Ciel": r"agua|water|eau",
    "Flora": r"spread|margar|plant b.tter|halvar|bredbart|tartin|original|pro.activ",
    "Mama": r"noodl|ramen|vermicell|soup|mie|nouille|mama",
    "Mars": r"^(?:mars\b|(?:salted caramel|original) mars\b)(?!.*(?:m\s*&\s*m|snickers|twix|skittles|milky way))",
    "Pepsi": r"pepsi|\bcola\b",
    "Pure Life": r"water|eau|agua|wasser",
    "Simply": r"lemon|lime|juice|cranberry|fruit|orange|punch|apple|cider|limon|smoothie",
    "Jolly Rancher": r"^(?!.*\b(?:c4|energy)\b)",
    "Tim Tam": r"tim\s*tam",
}


def key(text):
    text = unicodedata.normalize("NFKD", text).casefold()
    return "".join(c for c in text if c.isalnum())


def download(url):
    with urlopen(Request(url, headers={"User-Agent": "Momentum nutrition catalog import"}), timeout=60) as response:
        return response.read()


def valid(values):
    kcal, protein, carbs, fat = values
    return (all(math.isfinite(n) and n >= 0 for n in values)
            and kcal <= 950 and protein + carbs + fat <= 102
            and (kcal > 0 or protein + carbs + fat == 0)
            and abs(kcal - (4 * protein + 4 * carbs + 9 * fat)) <= max(20, .25 * kcal))


def matches_product(brand, name):
    if brand in PRODUCT_CHECKS and not re.search(PRODUCT_CHECKS[brand], name, re.I):
        return False
    if brand == "Cadbury" and "oreo" in name.casefold() and "dairy milk" not in name.casefold():
        return False
    return True


def valid_barcode(code):
    return (bool(re.fullmatch(r"[0-9]{8}|[0-9]{12,14}", code))
            and sum(int(c) * (1 if i % 2 == 0 else 3) for i, c in enumerate(reversed(code))) % 10 == 0)


def run():
    brands = (ROOT / "docs/sources/packaged-brands.txt").read_text(encoding="utf-8-sig").splitlines()
    lookup = {key(alias): brand for brand in brands for alias in [brand, *ALTERNATES.get(brand, [])]}
    manifest = json.loads(download("https://www.feed-me-app.com/open-food-data/v1/manifest.json"))

    def products(market):
        entry = manifest["countries"][market]
        raw = download(manifest["base"] + entry["file"])
        if hashlib.sha256(raw).hexdigest() != entry["sha256"]:
            raise ValueError(f"Checksum mismatch for {market}")
        return raw.decode().split("#data\n", 1)[1].splitlines()

    foods = []
    seen = set()
    totals = {brand: 0 for brand in brands}
    with ThreadPoolExecutor(max_workers=6) as pool:
        for market, lines in zip(MARKETS, pool.map(products, MARKETS), strict=True):
            market_counts = dict.fromkeys(brands, 0)
            for line in lines:
                row = line.split("\t")
                if len(row) != 14:
                    continue
                code, name, label, _, _, flags, *raw = row
                brand = next((lookup[k] for part in re.split(r"[,;]", label)
                              if (k := key(part)) in lookup), None)
                if not brand or market_counts[brand] >= 3 or totals[brand] >= 18:
                    continue
                if not name.strip() or not valid_barcode(code) or not matches_product(brand, name):
                    continue
                try:
                    values = [float(number) for number in raw[:4]]
                except ValueError:
                    continue
                if code.lstrip("0") in seen or not valid(values):
                    continue
                unit = "100 ml" if "l" in flags else "100 g"
                title = f"{brand} · {name} ({market})"
                if len(title) > 160:
                    continue
                item = dict(name=title, unit=unit, brand=brand, market=market, barcode=code,
                            source="Packaged label · Open Food Facts (ODbL, community data)",
                            sourceUrl=f"https://world.openfoodfacts.org/product/{code}")
                item.update(zip(FIELDS, values))
                foods.append(item)
                seen.add(code.lstrip("0"))
                market_counts[brand] += 1
                totals[brand] += 1
    (ROOT / "packaged-off-catalog.json").write_text(
        json.dumps(foods, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(manifest["exported"], len(foods), sum(count > 0 for count in totals.values()))
    print("Gaps:", ", ".join(brand for brand, count in totals.items() if not count))


if __name__ == "__main__":
    run()
