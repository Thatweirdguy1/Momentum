"""Capture ingredient quantities and explicit batch yields for existing source cards."""
import json
import re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from audit_bbc_recipes import fetch

ROOT = Path(__file__).resolve().parent
HHS_INGREDIENTS = {
    "hhs-wild-turkey-tamales": ("accordion-1283308210-a1", None),
    "hhs-one-skillet-chicken": ("accordion-656002318-a1", 4),
    "hhs-crunch-wrap": ("accordion-1182809681-a1", None),
}


def get_ingredients(row):
    page = fetch(row["url"])
    structured = [json.loads(s) for s in page.css('script[type="application/ld+json"]::text').getall()]
    recipe = next((d for d in structured if isinstance(d, dict) and d.get("recipeIngredient")), {})
    lines = recipe.get("recipeIngredient") or [
        e.get_all_text() for e in page.css('[data-testid*="ingredient"] li')
    ]
    ingredients = list(dict.fromkeys(" ".join(line.split()).replace(" ,", ",")[:160]
                                     for line in lines if isinstance(line, str) and line.strip()))
    source_yield = recipe.get("recipeYield")
    if row["id"] in HHS_INGREDIENTS:
        section, source_yield = HHS_INGREDIENTS[row["id"]]
        ingredients = [" ".join(e.get_all_text().split())[:160] for e in page.css(f"#{section} ul li")]
        return dict(ingredients=ingredients, recipeServings=source_yield)
    if row["id"] == "heart-turkey-chili":
        ingredients = list(dict.fromkeys(" ".join(e.get_all_text().split())[:160]
                                         for e in page.css("ul.c-recipe-instructions__list > li")))
        yield_text = " ".join(e.get_all_text() for e in page.css(".time-serving-slot__list"))
        servings = re.search(r"\bServings\s+(\d+)\b", yield_text)
        return dict(ingredients=ingredients, recipeServings=int(servings[1]) if servings else None)
    if source_yield is None:
        source_yield = next((s for s in page.css("body *::text").getall()
                             if re.fullmatch(r"\s*(?:Serves|Makes|Servings:)\s+\d[^\n]{0,35}", s)), "")
    if isinstance(source_yield, list):
        source_yield = source_yield[0] if source_yield else ""
    match = re.fullmatch(r"(?:serves|makes|servings:)?\s*(\d{1,3})(?:\s+[a-z][a-z ]*)?\s*", str(source_yield), re.I)
    return dict(ingredients=ingredients, recipeServings=int(match[1]) if match and int(match[1]) else None)


def check(row):
    try:
        data = get_ingredients(row)
        if data["ingredients"]:
            return row["id"], data
    except (ValueError, OSError) as error:
        print(row["id"], error)
    return row["id"], None


def run():
    rows = [row for name in ("bbc-protein-recipes.json", "verified-recipes.json")
            for row in json.loads((ROOT / name).read_text(encoding="utf-8"))]
    with ThreadPoolExecutor(max_workers=4) as pool:
        results = {key: value for key, value in pool.map(check, rows) if value}
    assert all(row["id"] in results for row in rows)
    (ROOT / "source-recipe-ingredients.json").write_text(
        json.dumps(results, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print(len(results), "ingredient lists,", sum(v["recipeServings"] is not None for v in results.values()), "confirmed yields")


if __name__ == "__main__":
    run()
