import json
import re
import sys
from decimal import Decimal as D, ROUND_HALF_UP
from pathlib import Path

source = Path(sys.argv[1]).read_text(encoding="utf-8-sig")
fields = ("kcal", "protein", "fiber")
def table_rows(body):
    return [line.strip("|").split("|") for line in body.splitlines() if line.startswith("| ")]

reference = {}
for row in table_rows(source.split("## Working nutrition reference")[1])[1:]:
    name, *values = map(str.strip, row)
    reference[name] = tuple(map(D, values))

recipes = []
for title, body in re.findall(r"^## ([^\n]+)\n(.*?)(?=^## |\Z)", source, re.M | re.S):
    if "### Method" not in body:
        continue
    time = re.search(r"Time: ([^\n]+)", body)[1].rstrip(".")
    ingredients, totals = [], [D(0)] * 3
    rounded_rows = [D(0)] * 3
    for row in table_rows(body.split("### Method")[0])[1:]:
        name, grams, *shown = map(str.strip, row)
        if name.startswith("**TOTAL"):
            original = [D(value.strip("*")) for value in shown]
            continue
        weight = D(grams)
        inputs = reference[name]
        expected = [value * weight / 100 for value in inputs]
        shown = list(map(D, shown))
        assert all(abs(a-b) <= D(".005") for a,b in zip(expected, shown)), (title, name, expected, shown)
        rounded_rows = [a+b for a,b in zip(rounded_rows, shown)]
        totals = [a+b for a,b in zip(totals, expected)]
        ingredients.append(dict(name=name, grams=float(weight), per100=dict(zip(fields, map(float, inputs)))))
    assert [v.quantize(D(".01"), rounding=ROUND_HALF_UP) for v in totals] == original, (title, totals, original)
    assert all(abs(a-b) <= D(".005")*(len(ingredients)+1) for a,b in zip(rounded_rows, original))
    assert totals[0] <= 500 and totals[1]*10 >= totals[0] and totals[2] >= 8
    steps = re.findall(r"^\d+\. (.+)$", body.split("### Method")[1], re.M)
    steps = [step.replace("Prepare the soya using the common method below. ", "") for step in steps]
    assert len(steps) in (3, 4) and all("below" not in step for step in steps)
    if "Soya chunks, dry" in {i["name"] for i in ingredients}:
        steps.insert(0, "Weigh the soya chunks dry. Hydrate and cook following the packet directions, then drain, squeeze and mince or chop for the filling.")
    meal = "snack" if "Brownies" in title else "dinner"
    note = ("Recalculated from the supplied collection. Bean fibre uses its 6.4 g per 100 g assumption. "
            "Packaged ingredients vary by label. Carbs and fat are unavailable.")
    if "Tacos" in title:
        with_sesame = [a+b/100 for a,b in zip(totals, reference["Sesame seeds, black or white"])]
        assert [v.quantize(D(".01"), rounding=ROUND_HALF_UP) for v in with_sesame] == list(map(D, ["463.12","53.65","16.35"]))
        assert with_sesame[0] <= 500 and with_sesame[1]*10 >= with_sesame[0] and with_sesame[2] >= 8
        note += " Optional 1 g sesame adds 5.73 kcal, 0.18 g protein and 0.12 g fibre."
    recipes.append(dict(id="rajma-" + re.sub(r"[^a-z0-9]+", "-", title.lower()).strip("-"),
        name=title, description="From the Vegetarian Rajma Collection. One serving includes the full plate, sides and sauce.",
        category="Rajma", diet="vegetarian", meal=meal, activeMinutes=int(time.split()[0]),
        time=time, servings=1, ingredients=ingredients, steps=steps, nutritionNote=note,
        image="assets/rajma-recipe-photos.png", imageGrid=4, imageTile=len(recipes)+3))
    print(title, *original)

assert len(recipes) == 13
Path("rajma-recipes.json").write_text(json.dumps(recipes, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
