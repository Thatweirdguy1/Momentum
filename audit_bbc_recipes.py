"""Read published nutrition facts from two protein recipe collections using Scrapling."""
import json
import re
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urljoin, urlsplit

from scrapling.fetchers import Fetcher

GOOD = "https://www.bbcgoodfood.com/recipes/collection/high-protein-recipes"
BBC = "https://www.bbc.co.uk/food/collections/power_up_on_protein"
FIELDS = dict(kcal="calories", protein="proteinContent", carbs="carbohydrateContent", fat="fatContent",
              fiber="fiberContent", sugar="sugarContent", saturatedFat="saturatedFatContent")
VISIBLE = dict(kcal="kcal", protein="protein", carbs="carbs", fat="fat", fiber="fibre", sugar="sugars",
               saturatedFat="saturates")


def fetch(url):
    page = Fetcher.get(url, timeout=20)
    if page.status != 200:
        raise ValueError(f"HTTP {page.status}")
    return page


def recipe_links(url):
    host = urlsplit(url).netloc
    prefix = "/food/recipes/" if host == "www.bbc.co.uk" else "/recipes/"
    links = (urlsplit(urljoin(url, href)) for href in fetch(url).css("a::attr(href)").getall())
    return [p._replace(query="", fragment="").geturl() for p in links
            if p.netloc == host and p.path != "/recipes/collection" and re.fullmatch(prefix + r"[\w-]+", p.path)]


def number(value):
    match = re.match(r"^\s*(\d+(?:\.\d+)?)\b", str(value))
    return float(match[1]) if match else None


def good_food(page):
    records = [json.loads(data) for data in page.css('script[type="application/ld+json"]::text').getall()]
    doc = next((d for d in records if isinstance(d, dict) and d.get("@type") == "Recipe" and d.get("nutrition")), None)
    if not doc:
        raise ValueError("missing structured nutrition")
    visible = {}
    for line in page.css(".nutrition-list__item"):
        words = line.get_all_text().strip().splitlines()
        if len(words) >= 2:
            # A nutrient value and unit can be presented together, e.g. 23g.
            match = re.match(r"^\s*(\d+(?:\.\d+)?)", words[1])
            if match:
                visible[words[0].strip().lower()] = float(match[1])
    caption = " ".join(e.get_all_text() for e in page.css('[data-testid="nutritions-caption"]')).strip()
    basis = re.search(r"\bper\s+(serving|portion|wrap|pancake|burger|bar|ball|slice)\b", caption, re.I)
    if not basis:
        raise ValueError("unclear nutrition basis: " + caption)
    macro = {}
    for key, label in VISIBLE.items():
        confirmed = visible.get(label)
        structured = number(doc["nutrition"].get(FIELDS[key]))
        if confirmed is not None and structured == confirmed:
            macro[key] = confirmed
    if "salt" in visible:
        macro["sodium"] = round(400 * visible["salt"], 1)
    return doc["name"], macro, "1 " + basis[1].lower()


def bbc_food(page):
    name = " ".join(e.get_all_text() for e in page.css("h1")).strip()
    description = " ".join(e.get_all_text() for e in page.css('[data-testid="recipe-description"]'))
    match = re.search(
        r"(?:each|one|per|a)\s+(serving|portion|falafel|wrap|pancake|burger|slice)"
        r"(?:\s+(\([^()]{1,70}\)|of .{1,45}?))?\s*(?:provides|contains|has|:)?\s*(?=\d)",
        description, re.I)
    serving = "1 serving"
    if match:
        serving = "1 " + match[1].lower() + (" " + match[2] if match[2] else "")
        nutrition = re.split(r"\.\s|[\r\n]", description[match.end():], maxsplit=1)[0]
    else:
        match = re.search(r"\bprovides\s+(\d[\s\S]{1,450}?)\s+per\s+(?:portion|serving)\b", description, re.I)
        nutrition = match[1] if match else ""
    if not match:
        raise ValueError("no explicit published per-serving nutrition")
    patterns = {
        "kcal": r"(\d+(?:\.\d+)?)\s*(?:kcals?|calories)\b",
        "protein": r"(\d+(?:\.\d+)?)\s*g\s+(?:of\s+)?protein\b",
        "carbs": r"(\d+(?:\.\d+)?)\s*g\s+(?:of\s+)?carb(?:ohydrate)?s?\b",
        "fat": r"(\d+(?:\.\d+)?)\s*g\s+(?:of\s+)?fat\b",
        "fiber": r"(\d+(?:\.\d+)?)\s*g\s+(?:of\s+)?(?:fibre|fiber)\b",
        "sugar": r"(\d+(?:\.\d+)?)\s*g\s+(?:of\s+)?sugars?\b",
        "saturatedFat": r"(\d+(?:\.\d+)?)\s*g\s+(?:of\s+)?(?:saturates|saturated\s+fat)\b",
        "salt": r"(\d+(?:\.\d+)?)\s*g\s+(?:of\s+)?salt\b",
    }
    macro = {k: float(m[1]) for k, pattern in patterns.items() if (m := re.search(pattern, nutrition, re.I))}
    if "salt" in macro:
        macro["sodium"] = round(macro.pop("salt") * 400, 1)
    if "lamb_rogan_josh" in page.url:
        serving = "1 portion of lamb curry, without sides"
    return name, macro, serving


def check(url):
    try:
        page = fetch(url)
        is_bbc = urlsplit(url).netloc == "www.bbc.co.uk"
        name, macro, serving = bbc_food(page) if is_bbc else good_food(page)
        if not name or not set(("kcal", "protein", "carbs", "fat")) <= macro.keys():
            raise ValueError("incomplete or conflicting core nutrition")
        energy_delta = macro["kcal"] - 4*(macro["protein"]+macro["carbs"]) - 9*macro["fat"]
        if macro["kcal"] <= 0 or min(abs(energy_delta), abs(energy_delta-2*macro.get("fiber", 0))) > max(45, .18*macro["kcal"]):
            raise ValueError("calories and reported macros need manual review")
        return dict(id=("bbc-food-" if is_bbc else "good-food-") + urlsplit(url).path.split("/")[-1].replace("_", "-"),
                    name=name, source="BBC Food" if is_bbc else "Good Food", url=url, serving=serving,
                    **macro), None
    except Exception as error:
        return None, dict(url=url, reason=str(error))


if __name__ == "__main__":
    pages = [GOOD, *(GOOD + f"?page={i}" for i in (2, 3, 4)), BBC]
    links = list(dict.fromkeys(link for page in pages for link in recipe_links(page)))
    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(check, links))
    data = dict(recipes=[recipe for recipe, _ in results if recipe], skipped=[reason for _, reason in results if reason])
    Path(sys.argv[1]).write_text(json.dumps(data, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
    print(len(links), len(data["recipes"]), len(data["skipped"]))
