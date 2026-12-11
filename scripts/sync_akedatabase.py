#!/usr/bin/env python3
"""Fetch AKEDatabase factory tables and merge verified ports into factory.json.

The public AKEDatabase manifest is the version source of truth.  The importer
only uses the manifest, FactoryBuildingTable, the belt logistics tables
(FactoryGridRouterTable, FactoryGridConnecterTable, FactoryGridBeltTable), and
I18nTextTable_CN; it does not depend on a third-party planner's exported or
inferred layout data.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import urllib.request
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
FACTORY_PATH = ROOT / "src/data/factory.json"
LAYOUT_PATH = ROOT / "src/data/akedatabase-machine-layouts.json"
BASE_URL = "https://data.akedata.wiki"
USER_AGENT = "EndfieldEssenceLookup/0.3 AKEDatabase importer"

# Belt logistics devices live outside FactoryBuildingTable. Each table maps to
# the behavior the simulator models for it.
LOGISTICS_TABLES = {
    "FactoryGridRouterTable": {"log_splitter": "splitter", "log_converger": "merger"},
    "FactoryGridConnecterTable": {"log_connector": "bridge"},
    "FactoryGridBeltTable": {"grid_belt_01": "belt"},
}

# Port `rotation.y` is the item flow direction: 0 = +z, 90 = +x, 180 = -z,
# 270 = -x. An output sits on the edge it flows toward; an input sits on the
# opposite edge.
FLOW_EDGE = {0: "zmax", 90: "xmax", 180: "z0", 270: "x0"}
OPPOSITE_EDGE = {"zmax": "z0", "z0": "zmax", "xmax": "x0", "x0": "xmax"}


def fetch_json(url: str):
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=60) as response:
        payload = response.read()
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
        for item in manifest.get("versions", []):
            if item.get("gameVersion") == game_version and item.get("hotfixVersion") == hotfix:
                return item
        raise ValueError(f"AKEDatabase version not found: {game_version}@{hotfix}")
    latest = manifest.get("latest")
    for item in manifest.get("versions", []):
        if item.get("id") == latest:
            return item
    raise ValueError("AKEDatabase manifest does not contain its latest version")


def edges_for(x: int, z: int, width: int, depth: int) -> list[str]:
    edges = []
    if x == 0:
        edges.append("x0")
    if x == width - 1:
        edges.append("xmax")
    if z == 0:
        edges.append("z0")
    if z == depth - 1:
        edges.append("zmax")
    return edges


def canonical_name(value: str) -> str:
    """Make harmless punctuation/roman-numeral differences joinable."""
    return re.sub(r"\s+", "", str(value or "")).replace("Ⅰ", "I").replace("Ⅱ", "II").replace("Ⅲ", "III")


def normalize_port(raw: dict, role: str, width: int, depth: int) -> dict:
    trans = raw.get("trans") or {}
    position = trans.get("position") or {}
    rotation = trans.get("rotation") or {}
    x = int(position.get("x", 0))
    y = int(position.get("y", 0))
    z = int(position.get("z", 0))
    return {
        "index": raw.get("index"),
        "role": role,
        "medium": "pipe" if raw.get("isPipe") else "belt",
        "position": {"x": x, "y": y, "z": z},
        "edges": edges_for(x, z, width, depth),
        "facing": rotation.get("y"),
    }


def edge_for_facing(facing, role: str) -> str | None:
    try:
        edge = FLOW_EDGE.get(int(facing) % 360)
    except (TypeError, ValueError):
        return None
    if edge is None:
        return None
    return edge if role == "output" else OPPOSITE_EDGE[edge]


def normalize_logistics_port(raw: dict, role: str, index: int) -> dict:
    position = raw.get("position") or {}
    facing = (raw.get("rotation") or {}).get("y")
    edge = edge_for_facing(facing, role)
    return {
        "index": index,
        "role": role,
        "medium": "belt",
        "position": {"x": int(position.get("x", 0)), "y": int(position.get("y", 0)), "z": int(position.get("z", 0))},
        "edges": [edge] if edge else [],
        "facing": facing,
    }


def normalize_logistics(tables: dict[str, dict], texts: dict, sources: dict[str, dict]) -> list[dict]:
    layouts = []
    for table_name, behaviors in LOGISTICS_TABLES.items():
        for building_id, behavior in behaviors.items():
            building = (tables.get(table_name) or {}).get(building_id)
            if not building:
                print(f"warning: {table_name} has no {building_id}")
                continue
            unit = building.get("gridUnitData") or building.get("beltData") or {}
            name_info = unit.get("name") or {}
            name_id = name_info.get("id")
            size = building.get("range") or {"x": 1, "y": 1, "z": 1}
            ports = [
                normalize_logistics_port(port, "input", index)
                for index, port in enumerate(building.get("inputPorts") or [])
            ] + [
                normalize_logistics_port(port, "output", index)
                for index, port in enumerate(building.get("outputPorts") or [])
            ]
            layouts.append({
                "buildingId": building_id,
                "name": texts.get(str(name_id)) or name_info.get("text") or building_id,
                "nameId": name_id,
                "footprint": {"width": size.get("x", 1), "depth": size.get("z", 1), "height": size.get("y", 1)},
                "ports": ports,
                "behavior": behavior,
                "msPerRound": unit.get("msPerRound"),
                "sourceUrl": sources[table_name]["url"],
            })
    return layouts


def check_facing_edges(layouts: list[dict]) -> list[str]:
    """Confirm the facing convention against position-derived machine edges."""
    mismatches = []
    for layout in layouts:
        if layout.get("behavior"):
            continue
        for port in layout["ports"]:
            if port.get("medium") != "belt":
                continue
            edge = edge_for_facing(port.get("facing"), port["role"])
            if edge is None or edge not in port["edges"]:
                mismatches.append(f"{layout['buildingId']} {port['role']}-{port['index']} facing={port.get('facing')} edges={port['edges']}")
    return mismatches


def normalize_layouts(buildings: dict, texts: dict, source: dict) -> list[dict]:
    layouts = []
    for building_id, building in buildings.items():
        size = building.get("range") or {}
        width = size.get("width")
        depth = size.get("depth")
        height = size.get("height")
        if not all(isinstance(value, int) and value > 0 for value in (width, depth, height)):
            continue
        name_info = building.get("name") or {}
        name_id = name_info.get("id")
        name = texts.get(str(name_id)) or name_info.get("text") or building_id
        ports = [
            normalize_port(port, "input", width, depth)
            for port in building.get("inputPorts") or []
        ] + [
            normalize_port(port, "output", width, depth)
            for port in building.get("outputPorts") or []
        ]
        layouts.append({
            "buildingId": building_id,
            "name": name,
            "nameId": name_id,
            "footprint": {"width": width, "depth": depth, "height": height},
            "ports": ports,
        })
    return layouts


def select_layout(candidates: list[dict], machine: dict) -> dict | None:
    if not candidates:
        return None
    # AKEDatabase keeps no-port variants for some buildings. Prefer the normal
    # runtime building when both variants have the same visible name.
    current = machine.get("footprint") or {}
    matching_size = [candidate for candidate in candidates
                     if candidate["footprint"]["width"] == current.get("width")
                     and candidate["footprint"]["depth"] == current.get("height")]
    pool = matching_size or candidates
    return sorted(pool, key=lambda item: ("_nop_" in item["buildingId"], item["buildingId"]))[0]


def merge_factory(layouts: list[dict], source: dict) -> dict:
    with FACTORY_PATH.open(encoding="utf-8") as handle:
        factory = json.load(handle)
    by_name = defaultdict(list)
    for layout in layouts:
        by_name[canonical_name(layout["name"])].append(layout)
    unmatched = []
    matched = 0
    for machine in factory.get("machines", []):
        layout = select_layout(by_name.get(canonical_name(machine.get("name")), []), machine)
        if layout is None:
            unmatched.append(machine.get("name"))
            continue
        matched += 1
        footprint = layout["footprint"]
        machine["akedatabase"] = {
            "buildingId": layout["buildingId"],
            "nameId": layout["nameId"],
            "footprint": footprint,
            "ports": layout["ports"],
        }
        if layout.get("behavior"):
            machine["akedatabase"]["behavior"] = layout["behavior"]
            machine["akedatabase"]["msPerRound"] = layout.get("msPerRound")
        # The local footprint is the 2D (width × depth) projection of the
        # game range. Keep the 3D height under the source-specific field.
        machine["footprint"] = {"width": footprint["width"], "height": footprint["depth"]}
        machine["footprintStatus"] = "sourced"
        machine["footprintSource"] = layout.get("sourceUrl") or source["tableUrl"]
    factory["akedatabase"] = {
        "source": source,
        "matchedMachines": matched,
        "catalogMachines": len(factory.get("machines", [])),
        "unmatchedMachineNames": sorted(set(unmatched)),
    }
    return factory


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--game-version")
    parser.add_argument("--hotfix")
    parser.add_argument("--base-url", default=BASE_URL)
    parser.add_argument("--no-merge", action="store_true", help="write the normalized layout file only")
    args = parser.parse_args()

    base_url = args.base_url.rstrip("/")
    manifest, manifest_hash = fetch_json(f"{base_url}/manifest.json")
    version = pick_version(manifest, args.game_version, args.hotfix)
    table_base = f"{base_url}/{version['tableCfgPath'].strip('/') }"
    building_url = f"{table_base}/FactoryBuildingTable.json"
    text_url = f"{table_base}/I18nTextTable_CN.json"
    buildings, building_hash = fetch_json(building_url)
    texts, text_hash = fetch_json(text_url)
    logistics_tables = {}
    logistics_sources = {}
    for table_name in LOGISTICS_TABLES:
        url = f"{table_base}/{table_name}.json"
        logistics_tables[table_name], table_hash = fetch_json(url)
        logistics_sources[table_name] = {"url": url, "sha256": table_hash}
    retrieved_at = datetime.now(timezone.utc).isoformat(timespec="seconds")
    source = {
        "provider": "AKEDatabase",
        "baseUrl": base_url,
        "manifestUrl": f"{base_url}/manifest.json",
        "gameVersion": version["gameVersion"],
        "hotfixVersion": version["hotfixVersion"],
        "publishedAt": version.get("publishedAt"),
        "retrievedAt": retrieved_at,
        "tableUrl": building_url,
        "textTableUrl": text_url,
        "manifestSha256": manifest_hash,
        "buildingTableSha256": building_hash,
        "textTableSha256": text_hash,
        "logisticsTables": logistics_sources,
    }
    layouts = normalize_layouts(buildings, texts, source)
    mismatches = check_facing_edges(layouts)
    for mismatch in mismatches:
        print(f"facing/edge mismatch: {mismatch}")
    print(f"Facing convention check: {len(mismatches)} mismatches")
    layouts += normalize_logistics(logistics_tables, texts, logistics_sources)
    LAYOUT_PATH.write_text(json.dumps({"source": source, "machines": layouts}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    if not args.no_merge:
        FACTORY_PATH.write_text(json.dumps(merge_factory(layouts, source), ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"AKEDatabase {version['gameVersion']} / {version['hotfixVersion']}: {len(layouts)} layouts; wrote {LAYOUT_PATH}")
    if not args.no_merge:
        print(f"Merged matched layouts into {FACTORY_PATH}")


if __name__ == "__main__":
    main()
