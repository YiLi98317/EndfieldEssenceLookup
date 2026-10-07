#!/usr/bin/env python3
"""Sync the SKLand item snapshot to AKEDatabase's canonical item records.

The SKLand catalog remains the selection/index of visible item cards.  For
every card that can be joined by its localized Chinese name, this importer
uses AKEDatabase's ItemTable and I18nTextTable_CN as the canonical item data
and downloads the corresponding item icon from AKEDatabase's published asset
tree.  System blueprints and formula-unlock records are intentionally left
out of the canonical item list; they are not the transportable item itself.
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
SKLAND_PATH = ROOT / "src/data/skland-item-catalog.json"
OUTPUT_PATH = ROOT / "src/data/akedatabase-item-catalog.json"
IMAGE_DIR = ROOT / "public/images/items"
BASE_URL = "https://data.akedata.wiki"
USER_AGENT = "EndfieldEssenceLookup/0.3 AKEDatabase item importer"
ICON_ROOT = (
    "public/images/assets/beyond/dynamicassets/gameplay/ui/sprites/itemiconbig"
)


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


def text_value(texts: dict, text_id: object) -> str:
    value = texts.get(str(text_id), "")
    if isinstance(value, dict):
        return str(value.get("text", "")).strip()
    return str(value or "").strip()


def canonical_name(value: str) -> str:
    return re.sub(r"\s+", "", str(value or "")).strip()


def source_record(item: dict, texts: dict, skland_entries: list[dict], base_url: str) -> dict:
    item_id = str(item.get("id", ""))
    icon_id = str(item.get("iconId", ""))
    name_ref = item.get("name") or {}
    desc_ref = item.get("desc") or {}
    image_url = f"{base_url}/{ICON_ROOT}/{icon_id}.png"
    return {
        "id": item_id,
        "name": text_value(texts, name_ref.get("id")),
        "nameId": str(name_ref.get("id", "")),
        "description": text_value(texts, desc_ref.get("id")),
        "descriptionId": str(desc_ref.get("id", "")),
        "iconId": icon_id,
        "image": f"images/items/{icon_id}.png",
        "imageSource": image_url,
        "type": item.get("type"),
        "rarity": item.get("rarity"),
        "maxStackCount": item.get("maxStackCount"),
        "skland": [
            {
                "name": entry.get("name"),
                "gameEntryId": entry.get("gameEntryId"),
                "url": entry.get("url"),
                "image": entry.get("img"),
            }
            for entry in skland_entries
        ],
    }


def build_catalog(items: dict, texts: dict, skland: list[dict], source: dict) -> tuple[dict, list[dict]]:
    skland_by_name: dict[str, list[dict]] = defaultdict(list)
    for entry in skland:
        skland_by_name[canonical_name(entry.get("name", ""))].append(entry)

    by_name: dict[str, list[dict]] = defaultdict(list)
    for item in items.values():
        item_id = str(item.get("id", ""))
        name = text_value(texts, (item.get("name") or {}).get("id"))
        # These are unlock blueprints/formula entries, not the item carried by
        # a belt or pipe. Keep the raw source available, but do not canonicalize
        # them into the factory item catalog.
        if not name or item_id.startswith("sysbp_") or item_id.startswith("item_formula_"):
            continue
        by_name[canonical_name(name)].append(item)

    records: list[dict] = []
    unmatched: list[dict] = []
    matched_names: set[str] = set()
    for entry in skland:
        name_key = canonical_name(entry.get("name", ""))
        matches = by_name.get(name_key, [])
        if not matches:
            unmatched.append({
                "name": entry.get("name"),
                "gameEntryId": entry.get("gameEntryId"),
                "url": entry.get("url"),
                "image": entry.get("img"),
                "reason": "No exact localized name in AKEDatabase ItemTable",
            })
            continue
        matched_names.add(name_key)
        for item in matches:
            records.append(source_record(item, texts, skland_by_name[name_key], source["baseUrl"]))

    records.sort(key=lambda item: (canonical_name(item["name"]), item["id"]))
    unique_icons = sorted({item["iconId"] for item in records if item["iconId"]})
    payload = {
        "schemaVersion": 1,
        "source": source,
        "selection": {
            "provider": "SKLand",
            "catalogPath": "src/data/skland-item-catalog.json",
            "catalogEntries": len(skland),
            "matchedEntries": len(matched_names),
            "unmatchedEntries": len(unmatched),
            "unmatched": unmatched,
        },
        "items": records,
        "stats": {
            "akedatabaseItemTableRecords": len(items),
            "canonicalItemRecords": len(records),
            "uniqueNames": len(matched_names),
            "uniqueIcons": len(unique_icons),
        },
    }
    return payload, unmatched


def download_icon(icon_id: str, base_url: str, image_dir: Path) -> dict:
    image_url = f"{base_url}/{ICON_ROOT}/{icon_id}.png"
    destination = image_dir / f"{icon_id}.png"
    try:
        payload = request_bytes(image_url)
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
    parser.add_argument("--no-images", action="store_true", help="write the catalog without downloading icons")
    parser.add_argument("--workers", type=int, default=12)
    args = parser.parse_args()
    if args.workers < 1:
        raise ValueError("--workers must be positive")

    base_url = args.base_url.rstrip("/")
    manifest, manifest_hash = fetch_json(f"{base_url}/manifest.json")
    version = pick_version(manifest, args.game_version, args.hotfix)
    table_base = f"{base_url}/{version['tableCfgPath'].strip('/')}"
    item_url = f"{table_base}/ItemTable.json"
    text_url = f"{table_base}/I18nTextTable_CN.json"
    items, item_hash = fetch_json(item_url)
    texts, text_hash = fetch_json(text_url)
    skland = json.loads(SKLAND_PATH.read_text(encoding="utf-8"))
    retrieved_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
    source = {
        "provider": "AKEDatabase",
        "baseUrl": base_url,
        "manifestUrl": f"{base_url}/manifest.json",
        "gameVersion": version["gameVersion"],
        "hotfixVersion": version["hotfixVersion"],
        "publishedAt": version.get("publishedAt"),
        "retrievedAt": retrieved_at,
        "itemTableUrl": item_url,
        "textTableUrl": text_url,
        "imageRoot": f"{base_url}/{ICON_ROOT}",
        "manifestSha256": manifest_hash,
        "itemTableSha256": item_hash,
        "textTableSha256": text_hash,
    }
    payload, unmatched = build_catalog(items, texts, skland, source)

    image_results: list[dict] = []
    if not args.no_images:
        IMAGE_DIR.mkdir(parents=True, exist_ok=True)
        icon_ids = sorted({item["iconId"] for item in payload["items"] if item["iconId"]})
        with concurrent.futures.ThreadPoolExecutor(max_workers=args.workers) as executor:
            image_results = list(executor.map(lambda icon: download_icon(icon, base_url, IMAGE_DIR), icon_ids))
        payload["images"] = {
            "directory": "public/images/items",
            "downloaded": sum(result["status"] == "downloaded" for result in image_results),
            "missing": [result for result in image_results if result["status"] == "missing"],
        }
    else:
        payload["images"] = {"directory": "public/images/items", "status": "not downloaded"}

    OUTPUT_PATH.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(
        f"AKEDatabase {version['gameVersion']} / {version['hotfixVersion']}: "
        f"{payload['stats']['canonicalItemRecords']} item records, "
        f"{payload['stats']['uniqueIcons']} unique icons; wrote {OUTPUT_PATH}"
    )
    print(f"Matched {payload['selection']['matchedEntries']} / {len(skland)} SKLand names; unmatched {len(unmatched)}")
    if not args.no_images:
        print(f"Downloaded {payload['images']['downloaded']} icons; missing {len(payload['images']['missing'])}")


if __name__ == "__main__":
    main()
