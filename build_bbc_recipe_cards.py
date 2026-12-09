"""Publish source recipe cards from a Scrapling audit and record editorial exclusions."""
import csv
import json
import re
import sys
import unicodedata
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent
NEAR_DUPLICATES = {
    "good-food-easy-protein-pancakes": (
        "Same banana, oat, egg and protein-powder batter; kept Protein pancakes with banana."
    ),
    "bbc-food-tuna-bean-salad-54783": (
        "Overlaps the tuna-and-bean salads; kept Lemon tuna and chickpea salad and the butter-bean parsley version."
    ),
}
ART = [
    (3, r"chicken.*noodle|noodle.*chicken"),
    (1, r"chicken.*(?:curry|stroganoff|dhansak|korma|stew)|(?:curry|stew).*chicken"),
    (0, r"chicken.*(?:bowl|salad|rice|quinoa|jambalaya|pot)|(?:rice|quinoa).*chicken"),
    (2, r"chicken|(?:turkey.*steak)"),
    (4, r"salmon|trout"),
    (6, r"tuna|prawn|mussels|seafood|paella"),
    (5, r"cod|hake|haddock|pollack|basa|sea bass|monkfish|fish"),
    (13, r"pancake"),
    (15, r"shake|pudding|protein balls"),
    (12, r"eggs?|omelette|frittata|breakfast"),
    (10, r"tofu|paneer|seitan|halloumi"),
    (11, r"falafel|lentil.*salad|chickpea.*salad"),
    (9, r"veggie.*chilli|bean|lentil|chickpea|chana|hummus"),
    (7, r"stew|chilli|bolognese|lamb tagine|cassoulet|turkey|hotpot"),
    (8, r"beef|lamb|steak|pork|bacon|sausage|meatball"),
]


def title_key(name):
    ascii_text = unicodedata.normalize("NFKD", name).encode("ascii", errors="ignore").decode()
    return tuple(re.findall(r"[a-z0-9]+", ascii_text.lower().replace("&", " and ")))


def url_key(url):
    value = urlsplit(url)
    return value.netloc.lower().removeprefix("www."), value.path.rstrip("/")


def publish(audit):
    current = [row for stem in ("public-recipes", "rajma-recipes", "verified-recipes")
               for row in json.loads((ROOT / f"{stem}.json").read_text(encoding="utf-8"))]
    titles = {title_key(row["name"]): row["name"] for row in current}
    urls = {url_key(row["url"]) for row in current if row.get("url")}
    imported, findings = [], []
    for row in audit["recipes"]:
        title, url = title_key(row["name"]), url_key(row["url"])
        if url in urls:
            reason = "Source URL already covered."
        elif title in titles:
            reason = f"Matching recipe title; kept {titles[title]}."
        else:
            reason = NEAR_DUPLICATES.get(row["id"])
        if reason:
            findings.append((row["url"], row["name"], "Duplicate or close variant", reason))
            continue
        assert all(row[k] >= 0 for k in ("kcal", "protein", "carbs", "fat"))
        assert row["serving"].startswith("1 ")
        titles[title] = row["name"]
        urls.add(url)
        tile = next((i for i, pattern in ART if re.search(pattern, row["name"], re.I)), 14)
        imported.append(dict(row, image="assets/bbc-protein-recipe-photos.png", imageGrid=4,
                             imageTile=tile, categoryArt=True))
        findings.append((row["url"], row["name"], "Added", row["serving"]))
    findings.extend((row["url"], "", "Nutrition review", row["reason"]) for row in audit["skipped"])
    assert len(findings) == len({url_key(row[0]) for row in findings})
    assert {row["source"] for row in imported} == {"Good Food", "BBC Food"}
    (ROOT / "bbc-protein-recipes.json").write_text(
        json.dumps(imported, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
    with (ROOT / "docs/sources/bbc-protein-recipe-audit.csv").open("w", encoding="utf-8", newline="") as output:
        writer = csv.writer(output)
        writer.writerow(("URL", "Recipe", "Result", "Serving or reason"))
        writer.writerows(findings)
    print("Published", len(imported), "of", len(findings), "recipes reviewed")


if __name__ == "__main__":
    publish(json.loads(Path(sys.argv[1]).read_text(encoding="utf-8")))
