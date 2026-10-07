#!/usr/bin/env python3
"""Download and normalize AKEDatabase factory recipes and machine I/O.

The generated dataset keeps production recipes separate from manual crafting
and building-construction recipes.  Machine summaries expose the union of all
item IDs that can enter or leave each machine, while each recipe preserves its
exact AKEDatabase IDs, quantities, machine, recipe group, environment, and
cycle duration.
"""

from __future__ import annotations

import argparse
import concurrent.futures
import hashlib
import json
import re
import urllib.error
import urllib.request
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
FACTORY_PATH = ROOT / "src/data/factory.json"
OUTPUT_PATH = ROOT / "src/data/akedatabase-factory-recipes.json"
IMAGE_DIR = ROOT / "public/images/items"
BASE_URL = "https://data.akedata.wiki"
USER_AGENT = "EndfieldEssenceLookup/0.3 AKEDatabase recipe importer"
ICON_ROOT = "public/images/assets/beyond/dynamicassets/gameplay/ui/sprites/itemiconbig"
ENVIRONMENT_TEXT_IDS = {
    1: "4749896721646405651",
    2: "2583412103900909986",
    3: "8325730894015926297",
    4: "3873336576577928485",
}

TABLES = {
    "items": "ItemTable",
    "texts": "I18nTextTable_CN",
    "buildings": "FactoryBuildingTable",
    "machineRecipes": "FactoryMachineCraftTable",
    "machineGroups": "FactoryMachineCraftGroupTable",
    "manualRecipes": "FactoryManualCraftTable",
    "hubRecipes": "FactoryHubCraftTable",
    "environments": "FactoryEnvDisplayTable",
    "miners": "FactoryMinerTable",
    "gasMiners": "FactoryGasMinerTable",
    "fluidPumps": "FactoryFluidPumpInTable",
    "fluidConsumeItems": "FactoryFluidConsumeItemTable",
    "fluidConsume": "FactoryFluidConsumeTable",
    "vaporizers": "FactoryVaporizerTable",
    "fuels": "FactoryFuelItemTable",
    "powerStations": "FactoryPowerStationTable",
}


def request_bytes(url: str, timeout: int = 60) -> bytes:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return response.read()


def fetch_json(url: str) -> tuple[object, str]:
    payload = request_bytes(url)
    return json.loads(payload), hashlib.sha256(payload).hexdigest()


def clean_version(value: str) -> str:
    value = str(value or "").strip()
    if not re.fullmatch(r"[A-Za-z0-9._-]+", value):
        raise ValueError(f"Invalid AKEDatabase version component: {value!r}")
    return value


def pick_version(manifest: dict, game_version: str | None, hotfix: str | None) -> dict:
    if game_version or hotfix:
        game_version = clean_version(game_version or "")
        hotfix = clean_version(hotfix or "")
        for version in manifest.get("versions", []):
            if version.get("gameVersion") == game_version and version.get("hotfixVersion") == hotfix:
                return version
        raise ValueError(f"AKEDatabase version not found: {game_version}@{hotfix}")
    latest = manifest.get("latest")
    for version in manifest.get("versions", []):
        if version.get("id") == latest:
            return version
    raise ValueError("AKEDatabase manifest does not contain its latest version")


def text_value(texts: dict, text_id: object, fallback: str = "") -> str:
    value = texts.get(str(text_id), fallback)
    if isinstance(value, dict):
        return str(value.get("text", fallback)).strip()
    return str(value or fallback).strip()


def rows(value: object) -> list[dict]:
    if isinstance(value, dict):
        return [row for row in value.values() if isinstance(row, dict)]
    if isinstance(value, list):
        return [row for row in value if isinstance(row, dict)]
    return []


def flatten_bundles(value: object) -> list[dict]:
    result = []
    for row in rows(value):
        grouped = row.get("group")
        candidates = grouped if isinstance(grouped, list) else [row]
        for candidate in candidates:
            if not isinstance(candidate, dict):
                continue
            item_id = candidate.get("id") or candidate.get("itemId") or candidate.get("itemID")
            if not item_id:
                continue
            count = candidate.get("count", candidate.get("num", candidate.get("itemCount", candidate.get("amount", 1))))
            result.append({"itemId": str(item_id), "quantity": count})
    return result


def item_reference(item_id: str, items: dict, texts: dict, base_url: str) -> dict:
    raw = items.get(item_id) or {}
    name = raw.get("name") or {}
    icon_id = str(raw.get("iconId", ""))
    return {
        "itemId": item_id,
        "name": text_value(texts, name.get("id"), item_id),
        "iconId": icon_id,
        "image": f"images/items/{icon_id}.png" if icon_id else "",
    }


def normalize_io(value: object, items: dict, texts: dict, base_url: str) -> list[dict]:
    return [
        {**item_reference(entry["itemId"], items, texts, base_url), "quantity": entry["quantity"]}
        for entry in flatten_bundles(value)
    ]


def normalize_environment(gas_env: object, environments: dict, texts: dict) -> dict | None:
    environment_id = int(gas_env or 0)
    if not environment_id:
        return None
    row = environments.get(str(environment_id), {})
    resolved_id = int(row.get("GenEnv", environment_id))
    return {
        "id": resolved_id,
        "name": text_value(texts, ENVIRONMENT_TEXT_IDS.get(resolved_id), f"gasEnv {resolved_id}"),
        "icon": row.get("EnvIconAtlas", ""),
    }


def machine_catalog_map() -> dict[str, dict]:
    catalog = json.loads(FACTORY_PATH.read_text(encoding="utf-8"))
    result = {}
    for machine in catalog.get("machines", []):
        building_id = (machine.get("akedatabase") or {}).get("buildingId")
        if building_id:
            result[str(building_id)] = {
                "id": machine.get("id"),
                "name": machine.get("name"),
                "image": machine.get("image"),
            }
    return result


def building_reference(machine_id: str, buildings: dict, local_machines: dict, texts: dict) -> dict:
    building = buildings.get(machine_id) or {}
    name = building.get("name") or {}
    return {
        "machineId": machine_id,
        "name": text_value(texts, name.get("id"), machine_id),
        "localMachineId": (local_machines.get(machine_id) or {}).get("id"),
        "localMachineName": (local_machines.get(machine_id) or {}).get("name"),
        "machineIconId": building.get("iconOnPanel", ""),
    }


def normalize_machine_recipes(tables: dict, source: dict, local_machines: dict) -> tuple[list[dict], dict[str, dict]]:
    items = tables["items"]
    texts = tables["texts"]
    buildings = tables["buildings"]
    groups = tables["machineGroups"]
    recipes = []
    for recipe_id, row in tables["machineRecipes"].items():
        group = groups.get(str(row.get("formulaGroupId")), {})
        duration_ms = row.get("totalProgress") or int(row.get("progressRound", 0)) * int(group.get("msPerRound", 0))
        building = building_reference(str(row.get("machineId", "")), buildings, local_machines, texts)
        recipe = {
            "recipeId": str(recipe_id),
            "kind": "machine",
            "machineId": building["machineId"],
            "machineName": building["name"],
            "localMachineId": building["localMachineId"],
            "localMachineName": building["localMachineName"],
            "machineIconId": building["machineIconId"],
            "formulaGroupId": row.get("formulaGroupId", ""),
            "formulaGroup": {
                "msPerRound": group.get("msPerRound", 0),
                "ingredientBufferBinding": group.get("ingredientBufferBinding", []),
                "outcomeBufferBinding": group.get("outcomeBufferBinding", []),
                "pipeIngredientBufferBinding": group.get("pipeIngredientBufferBinding", []),
                "pipeOutcomeBufferBinding": group.get("pipeOutcomeBufferBinding", []),
            },
            "name": text_value(texts, (row.get("formulaDesc") or {}).get("id"), str(recipe_id)),
            "formulaDescId": str((row.get("formulaDesc") or {}).get("id", "")),
            "inputs": normalize_io(row.get("ingredients"), items, texts, source["baseUrl"]),
            "outputs": normalize_io(row.get("outcomes"), items, texts, source["baseUrl"]),
            "progressRound": row.get("progressRound", 0),
            "durationMs": duration_ms,
            "cycleSeconds": duration_ms / 1000,
            "gasEnv": row.get("gasEnv", 0),
            "environment": normalize_environment(row.get("gasEnv", 0), tables["environments"], texts),
            "signal": row.get("signal", 0),
            "sortId": row.get("sortId", 0),
        }
        recipes.append(recipe)

    recipes.sort(key=lambda row: (row["machineId"], row["sortId"], row["recipeId"]))
    summaries: dict[str, dict] = {}
    for recipe in recipes:
        summary = summaries.setdefault(recipe["machineId"], {
            "machineId": recipe["machineId"],
            "name": recipe["machineName"],
            **{key: recipe[key] for key in ("localMachineId", "localMachineName", "machineIconId")},
            "recipeIds": [],
            "inputItemIds": set(),
            "outputItemIds": set(),
        })
        summary["recipeIds"].append(recipe["recipeId"])
        summary["inputItemIds"].update(entry["itemId"] for entry in recipe["inputs"])
        summary["outputItemIds"].update(entry["itemId"] for entry in recipe["outputs"])
    for summary in summaries.values():
        summary["recipeCount"] = len(summary["recipeIds"])
        summary["inputItemIds"] = sorted(summary["inputItemIds"])
        summary["outputItemIds"] = sorted(summary["outputItemIds"])
    return recipes, summaries


def normalize_simple_recipes(table: dict, kind: str, tables: dict, source: dict) -> list[dict]:
    items = tables["items"]
    texts = tables["texts"]
    result = []
    for recipe_id, row in table.items():
        result.append({
            "recipeId": str(recipe_id),
            "kind": kind,
            "name": text_value(texts, (row.get("name") or {}).get("id"), str(recipe_id)),
            "inputs": normalize_io(row.get("ingredients"), items, texts, source["baseUrl"]),
            "outputs": normalize_io(row.get("outcomes"), items, texts, source["baseUrl"]),
            "domainId": row.get("domainId"),
            "rarity": row.get("rarity"),
            "sortId": row.get("sortId", 0),
            "rawItemId": row.get("itemId"),
        })
    return sorted(result, key=lambda row: (row["sortId"], row["recipeId"]))


def collect_item_ids(payload: dict) -> set[str]:
    item_ids: set[str] = set()

    def visit(value: object) -> None:
        if isinstance(value, dict):
            if isinstance(value.get("itemId"), str):
                item_ids.add(value["itemId"])
            for child in value.values():
                visit(child)
        elif isinstance(value, list):
            for child in value:
                visit(child)

    visit(payload.get("machineRecipes"))
    visit(payload.get("manualRecipes"))
    visit(payload.get("hubRecipes"))
    visit(payload.get("capabilities"))
    return item_ids


def normalize_capabilities(tables: dict, items: dict, texts: dict, source: dict, local_machines: dict) -> list[dict]:
    result = []
    for machine_id, row in tables["miners"].items():
        inputs = [
            {**item_reference(str(entry["consumeItem"]["id"]), items, texts, source["baseUrl"]), "quantity": entry["consumeItem"].get("count", 1)}
            for entry in row.get("mineable", [])
            if entry.get("consumeItem", {}).get("id")
        ]
        outputs = [
            {**item_reference(str(entry.get("miningItemId")), items, texts, source["baseUrl"]), "quantity": entry.get("produceRate", 1)}
            for entry in row.get("mineable", [])
        ]
        result.append({"kind": "miner", **building_reference(str(machine_id), tables["buildings"], local_machines, texts), "inputs": inputs, "outputs": outputs, "cycleMs": row.get("msPerRound", 0)})
    for machine_id, row in tables["gasMiners"].items():
        inputs = [
            {**item_reference(str(entry["consumeItem"]["id"]), items, texts, source["baseUrl"]), "quantity": entry["consumeItem"].get("count", 1)}
            for entry in row.get("mineable", [])
            if entry.get("consumeItem", {}).get("id")
        ]
        outputs = [
            {**item_reference(str(entry.get("miningItemId")), items, texts, source["baseUrl"]), "quantity": entry.get("produceRate", 1)}
            for entry in row.get("mineable", [])
        ]
        result.append({"kind": "gasMiner", **building_reference(str(machine_id), tables["buildings"], local_machines, texts), "inputs": inputs, "outputs": outputs, "cycleMs": row.get("msPerRound", 0)})
    for machine_id, row in tables["fluidPumps"].items():
        result.append({"kind": "fluidPump", **building_reference(str(machine_id), tables["buildings"], local_machines, texts), "inputs": [], "outputs": [item_reference(str(item_id), items, texts, source["baseUrl"]) for item_id in row.get("enableLiquidIds", [])], "cycleMs": row.get("msPerRound", 0)})
    for machine_id, row in tables["fluidConsume"].items():
        result.append({"kind": "fluidConsumer", **building_reference(str(machine_id), tables["buildings"], local_machines, texts), "inputs": [item_reference(str(item_id), items, texts, source["baseUrl"]) for item_id in row.get("liquidable", [])], "outputs": [], "cycleMs": row.get("msPerRound", 0)})
    for machine_id, row in tables["vaporizers"].items():
        result.append({"kind": "vaporizer", **building_reference(str(machine_id), tables["buildings"], local_machines, texts), "inputs": [{**item_reference(str(group.get("consumeItem")), items, texts, source["baseUrl"]), "quantity": group.get("consumeRate"), "upperLimit": group.get("consumeRateUpperLimit")} for group in row.get("groups", [])], "outputs": [], "cycleMs": 0})
    for machine_id, row in tables["powerStations"].items():
        fuel_item_ids = sorted(tables["fuels"])
        result.append({"kind": "powerStation", **building_reference(str(machine_id), tables["buildings"], local_machines, texts), "inputs": [item_reference(item_id, items, texts, source["baseUrl"]) for item_id in fuel_item_ids], "outputs": [], "cycleMs": row.get("msPerRound", 0), "powerProvide": row.get("powerProvide", 0), "fuelItemIds": fuel_item_ids})
    return result


def download_icon(icon_id: str, base_url: str, image_dir: Path) -> dict:
    url = f"{base_url}/{ICON_ROOT}/{icon_id}.png"
    destination = image_dir / f"{icon_id}.png"
    try:
        payload = request_bytes(url)
        if not payload.startswith(b"\x89PNG\r\n\x1a\n"):
            raise ValueError("response is not a PNG")
        destination.write_bytes(payload)
        return {"iconId": icon_id, "status": "downloaded", "sha256": hashlib.sha256(payload).hexdigest()}
    except (OSError, ValueError, urllib.error.URLError) as error:
        return {"iconId": icon_id, "status": "missing", "error": str(error)}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--game-version")
    parser.add_argument("--hotfix")
    parser.add_argument("--base-url", default=BASE_URL)
    parser.add_argument("--no-images", action="store_true")
    parser.add_argument("--workers", type=int, default=12)
    args = parser.parse_args()
    if args.workers < 1:
        raise ValueError("--workers must be positive")

    base_url = args.base_url.rstrip("/")
    manifest, manifest_hash = fetch_json(f"{base_url}/manifest.json")
    version = pick_version(manifest, args.game_version, args.hotfix)
    table_base = f"{base_url}/{version['tableCfgPath'].strip('/')}"
    tables: dict[str, object] = {}
    table_sources = {}
    for key, table_name in TABLES.items():
        url = f"{table_base}/{table_name}.json"
        tables[key], digest = fetch_json(url)
        table_sources[key] = {"name": table_name, "url": url, "sha256": digest}
    retrieved_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
    source = {
        "provider": "AKEDatabase",
        "baseUrl": base_url,
        "manifestUrl": f"{base_url}/manifest.json",
        "gameVersion": version["gameVersion"],
        "hotfixVersion": version["hotfixVersion"],
        "publishedAt": version.get("publishedAt"),
        "retrievedAt": retrieved_at,
        "imageRoot": f"{base_url}/{ICON_ROOT}",
        "manifestSha256": manifest_hash,
        "tables": table_sources,
    }
    local_machines = machine_catalog_map()
    machine_recipes, machine_summaries = normalize_machine_recipes(tables, source, local_machines)
    payload = {
        "schemaVersion": 1,
        "source": source,
        "machineRecipes": machine_recipes,
        "machines": sorted(machine_summaries.values(), key=lambda row: row["machineId"]),
        "manualRecipes": normalize_simple_recipes(tables["manualRecipes"], "manual", tables, source),
        "hubRecipes": normalize_simple_recipes(tables["hubRecipes"], "hub", tables, source),
        "capabilities": normalize_capabilities(tables, tables["items"], tables["texts"], source, local_machines),
    }
    item_ids = collect_item_ids(payload)
    payload["items"] = [
        item_reference(item_id, tables["items"], tables["texts"], base_url)
        for item_id in sorted(item_ids)
        if item_id in tables["items"]
    ]
    icon_ids = sorted({item["iconId"] for item in payload["items"] if item["iconId"]})
    if not args.no_images:
        IMAGE_DIR.mkdir(parents=True, exist_ok=True)
        with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as executor:
            image_results = list(executor.map(lambda icon: download_icon(icon, base_url, IMAGE_DIR), icon_ids))
        payload["images"] = {
            "directory": "public/images/items",
            "referencedIcons": len(icon_ids),
            "downloaded": sum(result["status"] == "downloaded" for result in image_results),
            "missing": [result for result in image_results if result["status"] == "missing"],
        }
    else:
        payload["images"] = {"directory": "public/images/items", "referencedIcons": len(icon_ids), "status": "not downloaded"}
    payload["stats"] = {
        "machineRecipeCount": len(machine_recipes),
        "machineCount": len(machine_summaries),
        "manualRecipeCount": len(payload["manualRecipes"]),
        "hubRecipeCount": len(payload["hubRecipes"]),
        "capabilityCount": len(payload["capabilities"]),
        "referencedItemCount": len(payload["items"]),
        "referencedIconCount": len(icon_ids),
    }
    OUTPUT_PATH.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(
        f"AKEDatabase {version['gameVersion']} / {version['hotfixVersion']}: "
        f"{len(machine_recipes)} machine recipes across {len(machine_summaries)} machines; "
        f"{len(payload['items'])} referenced items; wrote {OUTPUT_PATH}"
    )
    if not args.no_images:
        print(f"Downloaded {payload['images']['downloaded']} icons; missing {len(payload['images']['missing'])}")


if __name__ == "__main__":
    main()
