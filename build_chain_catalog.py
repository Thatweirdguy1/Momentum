"""Extract complete menu nutrition from saved Indian chain source documents."""
import json
import math
from pathlib import Path
import re
import sys
import pymupdf

PIZZA = "https://www.pizzahut.co.in/order/pdfs/in/nutritionals.6875af05163a32efc1bd637ee7bdfab4.pdf"
STARBUCKS = "https://www.starbucks.in/assets/pdf/TATA%20Starbucks_NI_Guide_Food_and_Bev.pdf"
BLUE = "https://nutritionalvalue.bluetokaicoffee.com/btc/"
CALI = "https://trans.californiaburrito.in/nutrition"
VALUE = r"(?:\d+(?:\.\d+)?|NA|ND)"

def row(brand, name, portion, url, values):
    try:
        core = {k:float(values[k]) for k in ("kcal","protein","carbs","fat")}
        if not all(math.isfinite(n) and n >= 0 for n in core.values()):
            return
    except (KeyError, ValueError, TypeError):
        return
    for key in ("fiber","sugar","saturatedFat","sodium","calcium"):
        try:
            n = float(values[key])
            if math.isfinite(n) and n >= 0:
                core[key] = n
        except (KeyError, ValueError, TypeError):
            pass
    if name and portion:
        return dict(name=f"{brand} · {name}", unit=portion, source=f"{brand} nutrition sheet", sourceUrl=url, **core)

def values(keys,data):
    return dict(zip(keys.split(), data, strict=True))

def starbucks(folder):
    with pymupdf.open(folder / "starbucks-india.pdf") as pdf:
        for index,page in enumerate(pdf,1):
            header = page.get_text()
            unit = "ml" if re.search(r"Serving\s*Size\s*\(ml\)", header, re.I) else "g" if re.search(r"Serving\s*Size\s*\(g\)", header, re.I) else None
            if not unit:
                continue
            for line in page.get_text(sort=True).splitlines():
                line = " ".join(line.split())
                match = re.fullmatch(rf"(.+?)\s+(?:Non Vegetarian|Non-Vegetarian|Vegetarian|Vegan)\s+((?:{VALUE} ){{11}}{VALUE})",line)
                if not match:
                    continue
                name = re.sub(r"\s+(?:NA|Contains\b.*|Milk\b.*|Wheat\b.*|Cereal\b.*|Eggs?\b.*|Soy\b.*)$", "", match[1], flags=re.I).strip(" ,")
                if name == match[1]:
                    continue
                serving,kcal,carbs,sugar,_,fiber,protein,fat,saturated,_,_,sodium = match[2].split()
                if serving in ("NA","ND","0"):
                    continue
                result = row("Starbucks India",name,f"{serving} {unit}",f"{STARBUCKS}#page={index}",
                             values("kcal carbs sugar fiber protein fat saturatedFat sodium",[kcal,carbs,sugar,fiber,protein,fat,saturated,sodium]))
                if result:
                    yield result

def pizza_hut(folder):
    with pymupdf.open(folder / "pizza-hut-india.pdf") as pdf:
        for index,page in enumerate(pdf,1):
            if index < 4:
                continue
            for line in page.get_text(sort=True).splitlines():
                line = " ".join(line.split())
                match = re.match(rf"^(.+?)\s+((?:{VALUE} ){{20}}{VALUE})(?=\s|$)",line)
                if not match:
                    continue
                name = re.sub(r"^\(Wheat\), Soya and\s+","",match[1])
                serving,slices,kcal,_,carbs,protein,fiber,sugar,_,_,fat,_,_,_,saturated,_,_,_,_,sodium,_ = match[2].split()
                if not serving.isdigit() or not slices.isdigit() or not re.search(r"[A-Za-z]",name):
                    continue
                result = row("Pizza Hut India",name,f"{serving} g",f"{PIZZA}#page={index}",
                             values("kcal carbs protein fiber sugar fat saturatedFat sodium",[kcal,carbs,protein,fiber,sugar,fat,saturated,sodium]))
                if result:
                    yield result

def blue_tokai(folder):
    source = json.loads((folder / "blue-tokai-3.json").read_text(encoding="utf-8"))
    for item in source:
        unit = {"gm":"g","g":"g","ml":"ml"}.get(str(item["unit"]).lower())
        try:
            size = float(item["per_serve_size"])
        except (TypeError, ValueError):
            continue
        if not unit or not size > 0:
            continue
        result = row("Blue Tokai India",item["recipe_name"].strip(),f"{size:g} {unit}",BLUE,{
            "kcal":item.get("energy_kcal"),"protein":item.get("proteins_gms"),"carbs":item.get("carbohydrates_gms"),
            "fat":item.get("fats_gms"),"fiber":item.get("fibre_gms"),"sugar":item.get("sugar_gms"),
            "sodium":item.get("sodium_mg"),"calcium":item.get("calcium_mg")
        })
        # Skip inconsistent listings rather than guess which value or serving is wrong.
        if result and (unit != "g" or sum(result[key] for key in ("protein","carbs","fat")) <= size * 1.03):
            yield result

def california_burrito():
    file = Path(__file__).parent / "docs" / "sources" / "california-burrito-components.json"
    for item in json.loads(file.read_text(encoding="utf-8")):
        yield row("California Burrito India", item["name"].title() + " (" + item["component"] + ")",
                  "1 calculator component", CALI, item)

def dominos():
    file = Path(__file__).parent / "docs" / "sources" / "dominos-india-slices.json"
    base = "https://m.dominos.co.in/jfl-discovery-ui/public/dist/default/images/global/nutrition/"
    for item in json.loads(file.read_text(encoding="utf-8")):
        name = f"{item['name']} ({item['crust']}, {item['size']})"
        yield row("Domino's India", name, f"{item['slices']} slices", base + f"MNI-{item['page']}.jpg", item)

if __name__ == "__main__":
    folder = Path(sys.argv[1])
    records = [*california_burrito(), *dominos()]
    for parse in (starbucks,pizza_hut,blue_tokai):
        rows = list(parse(folder))
        print(parse.__name__,len(rows))
        assert rows
        records.extend(rows)
    unique = {tuple(sorted(item.items())):item for item in records}
    Path(__file__).with_name("chain-catalog.json").write_text(
        json.dumps(list(unique.values()),ensure_ascii=False,indent=2)+"\n",encoding="utf-8")
