# Retrospective replay (Year 2)

- `protocol.yaml`: parameters of the Year-2 protocol, **frozen v1.0** (10/12/2026) and approved by the thesis supervisor in the meeting of 18/12/2026. Human-readable version and rationale: `docs/protocollo-anno2.md` in the thesis repository. No value changes while the replay is executed; alternatives are only in the `sensitivity` entries.
- `../../src/services/thesis/engine.ts`: the engine (layers L, H, S, C; formulations R0, F1, F2), pure and shared with the platform. `tests/thesis-protocol-parity.test.mts` checks that its defaults equal this YAML.
- `../../src/services/thesis/replay-evaluation.ts`: matching at a fixed false-alarm rate, strict/corridor timelines, frontier lead time. Pure. Tests: `tests/thesis-replay-evaluation.test.mts`.
- `run-replay-v1.mts`: the protocol replay 2019-2024. `replay-inputs.mts`: parsers of the public answers.
- `hualien-demo.mts`: earlier demonstration on the Hualien earthquake of 2/4/2024. It is **not** the protocol replay and computes no metric.

```bash
npx tsx research/replay/run-replay-v1.mts <outDir> [archivedDisruptionsCsv]
npx tsx research/replay/hualien-demo.mts <outDir>
```

Sources: IMF PortWatch, EMSC, USGS, GDACS, Eurostat Comext. Raw answers are saved in `<outDir>/inputs/` with their SHA-256 (`inputs-manifest.json`), reused by a second run and never committed. The PortWatch quota is shared by all its users: when it stays exhausted, the optional CSV of an earlier run (`disruptions-2019-2024.csv`) supplies the strait episodes; the Taiwanese nodes and the same-weeks baseline are then left out and `evaluation.json` says `disruptionSource: archived`. Derived outputs go to `results/replay-2019-2024/` of the thesis repository.

| Output | Content |
|---|---|
| `matching.csv` | R0, F1, F2 at the matched false-alarm rate, strict and corridor, primary run and one-at-a-time sensitivities |
| `levels.csv` | The same metrics over the whole range of alert levels |
| `onsets.csv` | Outcome of every disruption: detected, missed, not evaluable |
| `frontier.csv` | Second lead time, per scenario, node, good and origin |
| `evaluation.json` | All of the above for the primary run, plus the years with a computable score and the alarms of the production nodes |
| `disruptions-2019-2024.csv`, `gsa-sensitivity.csv`, `shakemap-hualien.json`, `summary.json` | Disruption dating, Hualien sensitivity grid, provenance |

## Operational readings

The definitions are those of Chapter 3 ("Evaluation protocol for Year 2") and of the protocol document: an alert episode is matched when it **overlaps** [onset - pre, onset + post], and the lead time runs from the start of the first matched episode. Where the two texts leave a choice, the code reads them as follows:

1. The score of a node is the highest among its computable goods.
2. The alert level is the lowest one such that no level at or above it exceeds the target rate. If no positive level reaches the target, the status is `target-not-reached` and every positive score is an alert.
3. A null score is never zero: it adds no exposure, and a disruption whose window is not fully covered by a computable score is `not-evaluable`, not missed.
4. Disruptions outside the scenario windows are treated as sudden. Those of the control scenario are counted apart.
5. Hsinchu and Tainan are judged on the port calls of all the ports of Taiwan. The other production nodes have no activity series: their alarms are listed, not judged.
6. The frontier search starts in the month of the alert and runs to the end of the replay, because the protocol sets no horizon; `in_window` says whether the month lies in the scenario window. A month is tested only with 36 consecutive months of baseline.
7. EMSC is the reference catalogue, USGS a sensitivity.

## Known limits

- The engine has no source for anthropogenic triggers: for *Ever Given* and the Red Sea F1 and F2 are zero by construction wherever they can be computed.
- GDACS gives one point per event. A drought is placed at the centroid of all the countries it covers, a cyclone at its last position, so the 300 km rule can miss a node inside the affected area (Panama 2023-24). Alert levels are the final ones, not those known at the time. Because the event is dated at its start (`gdacs: event-fromdate`), a cyclone alarm uses a final position that was not known on that date: lead times on typhoons (about 5 days for Gaemi and Krathon, 2024) are not real warning times.
- `shakemap-hualien.json` holds the maximum of the map, which is not the intensity at the nodes; the node comparison therefore reports the predicted intensity only.
