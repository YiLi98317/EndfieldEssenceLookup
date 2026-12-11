# Factory simulator development plan

Date: October 9, 2026

## Current progress

### Data foundation — complete

- `src/data/factory.json` contains the 102-entry local equipment catalog with sourced footprints and AKEDatabase layout metadata where available. 96 entries are matched; the belt, splitter, merger, and bridge now come from the AKEDatabase logistics tables (`FactoryGridBeltTable`, `FactoryGridRouterTable`, `FactoryGridConnecterTable`). The item filter and the five pipe devices remain unmatched.
- `src/data/akedatabase-item-catalog.json` contains 356 canonical AKEDB item records, with 288 bundled item icons under `public/images/items/`.
- `src/data/akedatabase-factory-recipes.json` contains 317 machine recipes across 18 production machines, plus 102 manual recipes, 67 hub recipes, 10 auxiliary-machine capability records, and 399 referenced items.
- Refresh scripts remain `scripts/sync_akedatabase.py`, `scripts/sync_akedatabase_items.py`, and `scripts/sync_akedatabase_recipes.py`.

### Simulator state and layout — complete

- V2 is the only save format: `factory-simulator-v2` stores machine instances, loose conveyor cells, connections, legacy limits, per-material limits, recipe slots, and device configuration.
- Machines use stable instance IDs, derived rotated footprints, collision checks, selection, movement, deletion, and 90-degree rotation.
- AKEDatabase input/output port markers rotate with machines.
- Conveyors are stored compactly: unconnected conveyors occupy cells; connected routes are represented as whole paths between endpoints.
- Moving, rotating, or deleting a machine detaches affected routes instead of leaving stale active connections.
- The UI now includes recipe browsing, machine-compatible recipe selection, theoretical per-item rates, warehouse pickup configuration, directional belt-route editing, per-material supply limits, steady-state throughput results, and a monitor/dashboard view. Time-based movement and item animation remain out of scope.

### Warehouse source configuration — complete

Clicking **仓库取货口** opens a searchable picker using AKEDB factory item references. The selected `outputItemId` and non-negative `outputRatePerMinute` are stored in the pickup instance configuration. This config describes a source; the analyzer injects its flow only through a validated route into a compatible input.

The configured warehouse output port now replaces its `O` marker with the selected item's icon. The picker uses a fixed 24px icon box and consistent row sizing so item icons remain visually aligned despite different source-image padding. Connected warehouse sources are consumed by the steady-state analyzer; an unconnected source remains a configured source with no injected flow.

### Belt splitter, merger, and bridge — complete

The first Milestone 6 slice is implemented; see that section below for behavior and limits.

### Verification

- `npm run test:factory` passes forty model, recipe, store, and throughput tests covering save/reload sanitization, occupancy, collisions, rotation, loose conveyors, directional route validation, route recovery, machine compatibility, rate calculation, recipe search, manual/hub catalog coverage, material bottlenecks, shared supply budgets, route-length invariance, conservation, and splitter/merger/bridge routing and flow.
- Focused ESLint (`npx eslint src/pages/FactorySimulator tests`), `npm run build`, and `git diff --check` pass. A browser check confirmed transport port markers, the monitor's transport device section, and the selected-device flow panel.

### Next sequence

1. Remaining Milestone 6 work: item filter, pipes, mixed belts, and a verified belt capacity.
2. Dataset coverage and release verification.

## Phase 2 assessment — complete

Phase 2 is implemented. The required AKEDatabase recipe and item snapshots are bundled, V2 machine instances use their `recipeId` field for the active recipe choice, and draft serialization/reload now has explicit integrity coverage.

### Implemented

- A recipe browse view using the 317 AKEDB machine recipes by default.
- Separate machine, manual, and hub recipe browse categories using the bundled 317/102/67 AKEDatabase records.
- Search by recipe name, input item, output item, and machine.
- Machine filtering using the explicit AKEDB `machineId` to local `factory.json` `akedatabase.buildingId` mapping; do not match by translated display name at runtime.
- A selected-machine recipe list showing inputs, outputs, byproducts, cycle duration, environment, and theoretical full-utilization rates.
- Representing the selected `recipeId` on the active machine instance, validating it on reload, and showing explicit configured/no-recipe state.
- Keeping manual and hub recipes visible as separate browse categories, with quantities shown but no invented cycle rates and no assignment to production-machine instances.
- Showing the pinned AKEDatabase game version alongside the recipe browser.

### What should stay out of Phase 2

Phase 2 intentionally excludes conveyor route editing, warehouse supply injection, production utilization, and the monitor. Those concerns belong to the Phase 3 transport and Phase 5 throughput milestones. Phase 2 is complete once the catalog can be browsed, filtered, assigned, and displayed cleanly.

### Phase 2 verification

1. Normalized recipe lookup grouped by local machine ID.
2. Recipe browser panel with search and machine filtering.
3. Compatible-recipe selection in the placed-machine panel.
4. Theoretical input/output rates on recipe cards.
5. Focused tests for machine compatibility, rate calculation, multi-input recipes, and search indexing.

The scope is complete without requiring the transport solver, warehouse supply, or monitor.

## Data sources and verification

### Sources inspected

- **Cross-reference source: [SKLand equipment catalog](https://wiki.skland.com/endfield/catalog?mainTypeId=1&subTypeId=5&header=0).** This remains the source of the existing local catalog IDs and some display metadata. Inspected the catalog and clicked through to [灌装机, entry 176](https://wiki.skland.com/endfield/detail?mainTypeId=1&subTypeId=5&gameEntryId=176&header=0) in Chrome on October 6, 2026. Its `gameEntryId=176` matches local machine ID `176`; its dimensions and recipe presentation were useful for cross-checking. It is not the simulator's canonical machine, item, or recipe source.
- **Primary source: [AKEDatabase](https://akedata.wiki/), via its public data manifest and TableCfg data domain.** `FactoryBuildingTable.json` provides the building range plus raw input/output port coordinates, belt/pipe medium, and port rotation. `I18nTextTable_CN.json` resolves the localized building names used to join the source records to the SKLand catalog. `scripts/sync_akedatabase.py` downloads those tables directly and records the exact game/hotfix, URLs, retrieval time, and hashes. Do not use an extracted layout from another planner as a substitute for this source.
- **Cross-reference source: [SKLand item catalog](https://wiki.skland.com/endfield/catalog?mainTypeId=1&subTypeId=6&header=0).** The page currently renders 283 entries and links each card to stable item detail URLs. It is useful for matching the pre-existing local catalog, but AKEDatabase `ItemTable` and localized data remain canonical for simulator item identity and icons. The catalog also includes gameplay-only consumables, currency, and progression values; do not automatically treat those as factory materials. See [skland-item-catalog.md](skland-item-catalog.md) for the extraction boundary.
- [END Wiki equipment directory](https://end.wiki/zh-Hans/factory/buildings/): candidate starting point for building details. Its inspected directory lists 69 buildings, versus 102 entries locally, so it is not a confirmed complete replacement for our catalog.
- [END Wiki 灌装机](https://end.wiki/zh-Hans/factory/buildings/filling-powder-mc-1/): inspected detail page includes placement dimensions (`6×4×4`), power information, and recipe inputs/outputs with cycle times. It gives us a concrete extraction lead, but does not establish exact grid port coordinates. Do not assume which dimension is height or how dimensions translate to grid cells without checking.
- [EnKAD](https://enkad.enka.network/): existing blueprint editor and production-capacity planner, useful for comparing interaction and results. The inspected home page advertises a newer beta separately from its main version; always identify the game version used for comparisons. No reusable API or dataset license was verified here.
- [JamboChen/endfield-calc](https://github.com/JamboChen/endfield-calc): the project's own README documents recipe planning, circular dependencies, facility counts, and power calculations. The repository identifies an MIT license. Evaluate its data and provenance before reusing anything; this inspection did not verify individual recipe records or upstream data permissions.

Some wiki pages failed to load during research. This is source discovery, not a completed data audit. No exact conveyor rate or machine port map is approved by this plan.

### Data refresh policy

1. Refresh the AKEDatabase manifest and pinned tables with the three sync scripts; record game version, hotfix, retrieval time, URLs, and hashes.
2. Keep local normalized JSON and icons bundled with the app so runtime behavior does not depend on a live website.
3. Use stable AKEDB IDs for machine, item, recipe, and icon references. Use localized names only for display and search.
4. Keep raw source dimensions, normalized grid footprints, port data, recipe data, and verification status distinguishable.
5. Review unmatched records and generated diffs after each refresh. Unknown values remain unknown; do not silently replace them with guessed dimensions, recipes, or transport rules.

Unknown values remain unknown. Show “size unverified” where necessary and exclude unverified equipment from accurate placement/analysis; a separately labeled approximation mode may retain it for rough planning. Never quietly convert an unknown footprint to a verified 1 × 1.

## Data and state design

Separate catalog definitions from placed instances and derived analysis:

- **Machine definition:** existing catalog ID and display metadata; behavior kind (production, transport, source, sink, storage, power, decoration/support); grid footprint width/height; allowed rotations; ports; supported recipes/modes; optional verified power, buffer, and transport metadata.
- **Port definition:** stable port ID; local boundary cell `(x, y)`; outward-facing side (`north/east/south/west`); role (`input/output/bidirectional` only where verified); transport medium; optional capacity and material restrictions. A port's outward-facing side is distinct from flow direction: input travels inward.
- **Material definition:** stable ID, localized names/icon, physical form and transport compatibility, source classification, and provenance. Bottled liquid is a distinct transported item from the liquid itself.
- **Recipe definition:** stable ID; compatible machine IDs/modes; arrays of input and output `{ materialId, quantity }`; cycle duration in seconds; verification/version metadata. Preserve multiple outputs, byproducts, alternative recipes, and returned containers.
- **Placed instance:** unique instance ID, machine definition ID, anchor `(x, y)`, quarter-turn rotation, chosen recipe/mode, and device configuration such as source material or filter settings.
- **Saved layout:** schema version, dataset version, grid dimensions, machine instances, loose conveyor cells, connected route records, per-material supply limits, and user configuration. Occupied-cell indexes, validated flow data, and calculation results are derived; route records remain persisted because they describe the user's chosen topology.

Use positive finite durations and capacities, valid ID references, and explicit units. Validate that ports lie on the footprint boundary and rotations are permitted. Keep data validation and geometry logic independent of React.

## Milestone 1 — Verified data foundation — complete

AKEDatabase machine layouts, canonical items, item icons, machine recipes, and auxiliary capability records are normalized, bundled, fingerprinted, and refreshable through the three sync scripts. The current snapshots include enough verified data for the first production UI while preserving unmatched and unknown records explicitly.

## Milestone 2 — V2 layout and occupancy — complete

The simulator now uses V2 placed machine instances, derived rotated footprints, collision checks, rotated port markers, loose conveyor occupancy, compact connection records, and V2 sanitization. The layout UI supports placement, movement, rotation, selection, deletion, local persistence, and explicit serialize/deserialize round-trip validation. Invalid recipe references are removed during reload rather than silently remaining active.

Directional route editing and active connection validation are implemented as the first Phase 3 slice. Connected routes are ordered from output to input, validated against rotated world-space ports, and rendered with direction arrows. Production flow and utilization are still deferred.

## Milestone 3 / Phase 2 — Materials and recipes — complete

Tasks:

- Add searchable material and recipe datasets linked by IDs.
- Let users select a compatible recipe for each placed production machine.
- Show inputs, quantities, outputs/byproducts, cycle time, and full-utilization rates in the selected-machine panel.
- Distinguish idle/no-recipe equipment from configured production machines.

For cycle duration `T` seconds and quantity `q`, theoretical rate is `q × 60 / T` units/minute. Each input and output has its own rate. A machine therefore does not have one universal “carrying rate”; its production requirements depend on the selected recipe.

Done for this milestone: a configured multi-input recipe displays correct per-material rates, incompatible recipes cannot be assigned, manual and hub recipes remain browseable but unassignable, idle/configured state is explicit, and the selected recipe is reflected consistently in the active layout. Broader chain analysis remains a later throughput task, not unfinished recipe-selection work.

## Milestone 4 / Phase 3 — Directed transport editing and validation — complete

Implemented for the current scope:

- Start a route from an output port, append orthogonally adjacent belt cells in order, and finish at an input port.
- Derive port cells and boundary-facing belt cells from rotated AKEDatabase port geometry; rotating or editing a machine detaches affected routes.
- Validate endpoint roles, port existence, compatible media, unsupported pipe routes, machine crossings, repeated cells, non-adjacent bends, route overlap, port reuse, and source/target facing.
- Convert loose conveyor cells into a compact ordered connection record when a route is completed, and recover route cells as loose conveyors when a route is removed.
- Render route direction arrows and visibly distinguish connected versus disconnected ports. Invalid route attempts explain the first validation failure in the current language.

Focused model tests cover a valid warehouse-to-square-machine route, backward/non-adjacent/incompatible routes, route-cell recovery, and existing V2 behavior. The rectangular production machine and verified multi-input recipe use the same port and route validation path. This milestone is complete for the agreed single-route editing and validation scope; richer device topology is planned separately below.

## Milestone 5 — Supply and throughput analysis — supported belt slice complete

Start with steady-state analysis of supported production networks. Time-based movement and item animation can follow once the numbers are trustworthy.

Tasks:

- Replace the generic ore/water/gas controls with per-material supply limits. Keep solid/liquid/gas groupings as display categories, not interchangeable resources.
- Associate source instances with material IDs and share each material's budget across all its sources to prevent double counting.
- Define zero as no supply and provide an explicit unlimited setting. Preserve the current generic budgets for review instead of guessing how to allocate them across materials.
- Use units/minute in the UI; normalize consistently in the calculation engine. Convert to units/second only for optional display.
- Separate transport capacity, travel latency, buffer capacity, and machine production rate. Several serial belt cells do not multiply route capacity; a shared belt carries the combined flow of all materials on it.
- For each machine, solve a cycle rate bounded by its recipe duration, all incoming ingredients, route/port capacities, and all output destinations. Preserve material balance and handle blocked byproducts explicitly.
- Begin with acyclic, single-material routes and explicit allocation rules for shared supplies. Add merges/splits and mixed belts after verifying their sharing behavior; unconstrained maximum flow can overstate achievable output when routing rules are fixed.
- Report theoretical versus supply/transport-constrained production, utilization, supply used/remaining, and bottleneck explanations. Clearly label any assumed unlimited storage or power.
- Detect cycles and unsupported device behavior and report them as unanalysed until handled. Later support recycling/plant loops using conservation constraints and explicit startup inventory requirements; do not recurse indefinitely or promise that a steady-state solution can start from empty buffers.

### Implemented first slice

- `src/pages/FactorySimulator/domain/throughput.js` derives warehouse and production route materials from stable item and port IDs, then solves acyclic directed belt networks in units/minute.
- Drafts now retain `materialLimits`; missing entries default to zero, numeric entries cap supply, and `null` is the explicit unlimited setting. Legacy ore/water/gas limits remain untouched for review.
- A material budget is shared across all configured warehouse sources using deterministic connection-order allocation, so a second consumer cannot duplicate the same budget.
- Machine results include theoretical and achievable cycle rates, utilization, per-item input/output balance, supply used/remaining, route flow, and bottleneck codes. Cycles, unsupported routes, and material mismatches are reported instead of being solved as if valid.
- Recipe inputs bind by item to any connected compatible belt port; an unconnected or incorrectly supplied input route remains incomplete instead of inheriting a recipe item implicitly. Single-output recipes may use any connected belt output port, and multiple valid output ports split the produced flow evenly. Verified warehouse storage inlets are treated as terminal sinks.
- Production requires at least one valid connected output route. The current UI labels unmodeled power/travel time and unlimited transport unless a route capacity is supplied. Serial route length does not increase capacity.
- The monitor tab presents summary counts, material usage bars, machine utilization, route flow/path details, and review items without duplicating calculation logic.

The broader Milestone 5 tasks remain follow-on work where they require richer transport topology, mixed belts, split/merge allocation, additional explicit storage sinks, or verified device capacities.

Illustrative math, **not Endfield constants**: a recipe using 2 A + 1 B to produce 1 C every 4 seconds has a ceiling of 15 C/min and demands 30 A/min + 15 B/min. With only 18 A/min available, output is at most 9 C/min before other constraints. A hypothetical belt carrying 12 total items/min may impose another limit depending on which streams share it.

Done when: changing one material's budget changes the reference chain's achievable output correctly, adding another consumer cannot duplicate supply, serial belt length does not increase capacity, and bottlenecks identify the material/device/route involved. Conservation checks pass.

## Milestone 6 / Phase 3 — Extended directed transport network

This is follow-on transport work beyond the completed route-editing and connection-validation slice. It is not required to close Milestone 4 or to begin supported-network throughput analysis.

### Implemented first slice: belt splitter, merger, and bridge

- **Data.** `scripts/sync_akedatabase.py` fetches the AKEDatabase belt logistics tables and records their URLs and hashes. Run it pinned with `--game-version 1.5.3 --hotfix 10506507-7` to refresh without changing the snapshot.
  - Imported devices: `log_splitter` (分流器: 1 input, 3 outputs), `log_converger` (汇流器: 3 inputs, 1 output), `log_connector` (物流桥: 4 inputs, 4 outputs), and `grid_belt_01` (传送带).
  - Each gets an `akedatabase.behavior` field plus the raw `msPerRound`.
- **Port direction.** Port `rotation.y` is the item flow direction: 0 = +z/south, 90 = +x/east, 180 = -z/north, 270 = -x/west.
  - An output sits on the side it flows toward; an input sits on the opposite side.
  - The importer checks this convention against every production machine's position-derived edges. It currently reports zero mismatches.
- **Model.**
  - `transportBehavior`, `transportOutputPortIds`, and `transportInputPortIds` in `domain/model.js` describe how ports connect inside a device.
  - Splitters and mergers join every input to every output.
  - A bridge links an input only to the output with the same flow direction, so crossing belts stay separate.
  - The devices are placed and rotated as normal 1x1 instances, and routes use the existing validation.
- **Editing.**
  - Transport devices show a small triangle per port pointing in its flow direction, offset to its side. On a bridge, each side's input and output are placed next to each other.
  - While drawing a route, clicking the device cell, or any of its input markers, connects to the input facing the last belt cell.
- **Analysis.**
  - `domain/throughput.js` treats transport devices as graph nodes. A transport output carries the single material entering its channel.
  - A merger that receives different materials reports `mixed-belt-unsupported`. Its output stays unresolved with zero flow.
  - Demand propagates backward: a splitter input demands the sum of its outputs.
  - Flow is allocated forward with an equal split. A share an output cannot take goes to the others, which approximates the game skipping blocked belts.
  - When a device cannot pass on everything offered, the inputs are capped and the pass repeats until flow in equals flow out. Per-device conservation is checked.
  - Other issues reported: `transport-missing-input` (outputs connected without an input) and `blocked-transport-output` (an input whose channel has no connected output).
- **Results.** The monitor lists each splitter, merger, and bridge with per-port flow. Selecting one in the sidebar shows its inputs, outputs, and throughput.

### Remaining tasks

- Item filter (物品准入口, `FactoryBoxValveTable`/`log_conditioner`) with per-instance item and amount configuration.
- Pipes and pipe splitter/merger/bridge/filter (`FactoryLiquid*` tables), including pipe route editing.
- Mixed-material belts: per-item flow vectors and delivery to matching recipe inputs.
- Belt capacity. AKEDatabase lists `msPerRound: 2000` for belts and these devices, which probably means 1 item per 2 s (30/min). It is stored but not applied. Treat it as a capacity only after confirming the meaning.

Original tasks:

- Derive directed connections from world-space ports, adjacency, facing, and compatible transport media. Merely touching a machine's body does not create a connection.
- Give belts explicit inlet/outlet topology, including supported bends. Do not assume every adjacent belt connects.
- Model bridges as separate channels so crossing routes do not merge. Add splitters, mergers, filters, and pipes only with verified behavior.
- Configure physical source/sink instances. A sidebar budget alone does not inject material into an arbitrary belt or machine.
- Highlight disconnected inputs, backward connections, incompatible media, and missing outputs. Recalculate connections after edits.

Done when: the reference chain is connected correctly, reversing a belt breaks the expected route, rotating a machine moves its connection points, and invalid adjacency is explained visually.

## Milestone 7 — Dataset coverage and release verification

This milestone owns the broader catalog-completeness work that is not required to finish the simulator's layout, recipe-selection, or initial transport slices.

Tasks:

- Complete materials, machine footprints/ports, recipes, and transport coverage for the chosen game release, with a visible verification status.
- Expand recipe coverage by complete production chains and report verified coverage by game version.
- Review unmatched records and generated diffs after each data refresh; preserve unknown values instead of guessing.

## Later work

- Power demand and coverage; mining placement constraints; storage behavior; regional restrictions; additional device modes.
- Deterministic time-based simulation for startup delay, travel time, buffers, blockage, splitting fairness, and recycling loops. Keep animated item rendering separate from numerical state.
- Larger/configurable land, blueprint import/export, undo/redo, and optional target-output planning.
- Automatic layout or recipe optimization only after manual layout and rate calculations are reliable.

## Suggested implementation boundaries

Pure simulator logic lives in `src/pages/FactorySimulator/domain/` (`model.js`, `recipes.js`, `throughput.js`, `portItems.js`); keep it free of React. UI state lives in a Zustand store under `store/`, split into draft, selection, route, catalog, and status slices, with persistence attached separately so the V2 save format stays unchanged. Components under `components/` read only the slices they need and call named store actions. Keep catalog, materials, and recipes in `src/data/`; add an offline importer under `scripts/`. Continue English/Chinese translations and existing base-URL handling for deployed assets.

Use meaningful checks for each milestone: geometry rotations and collisions; V2 save integrity; data referential integrity; directed connectivity; material conservation; supply sharing; and a reference production chain. Perform browser checks of placement and visual markers, then run the existing lint/build scripts for implementation changes.

## Immediate next task

Continue Milestone 6 with the remaining tasks listed there. Two decisions come first:

- Whether to apply the 30/min belt capacity derived from `msPerRound`.
- Whether mixed belts or the item filter comes next. The filter is the smaller step, and it is what makes mixed belts manageable in game.
