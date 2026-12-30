# Risk Sentinel — thesis architecture

Status as of 8 December 2026 (Risk Sentinel 3.0, post-Sprint 1). This document maps the thesis model
onto the code that exists today and onto what still has to be built. It is the
technical reference for Chapter 4 of the thesis. Engineering details live in
`AGENTS.md` and `ARCHITECTURE.md`; research rules live in `CLAUDE.md`.

The **response** element (future outlook) sits after layer 6: administrative responses
(risk profiles, attention notes, EU risk-information sharing) are part of the thesis
outlook and of the shadow-mode log of the Bari pilot; tariff measures are outside the
customs mandate and enter only as scenarios on modulators and as policy implications.

Legend: **Implemented** = in the code and running. **Collected, not linked** = data
is ingested and stored, but the customs score does not use it. **Designed** =
specified, not implemented. **To build** = not started.

## 1. Layers → code

| Layer | What it needs | What exists today | Status |
|---|---|---|---|
| 1. Trigger | Measured events with intensity, area, duration, frequency | EMSC live catalogue with USGS fallback (`api/thesis/_catalogue.js`, `seed-thesis-triggers.mjs`, Redis `thesis:triggers:v1`, 30 days, M ≥ 4.5); GDACS + NASA EONET + NOAA NHC (`natural:events:v1`); ERA5 7-day anomalies via Open-Meteo; intensity-based threshold via Allen et al. (2012) hypocentral IPE (`src/services/thesis/risk-chain.ts`, `Mw`-only gate since Sprint 1); Gardner-Knopoff sequences default (`src/services/thesis/engine.ts`, `TriggerMonitorPanel.ts`); USGS ShakeMap intensity sampled at the nodes (`scripts/_shakemap.mjs`, `seed-thesis-shakemap.mjs`, Redis `thesis:shakemap:v1`, `api/thesis/shakemap.js`), shown next to the expected intensity and not used by the gate; century statistics (ISC-GEM v12.1, GVP, GEM v2026.1 PGA) in `src/config/node-hazards.ts` and `research/hazard-stats/` | Implemented (live trigger layer + sequence grouping) |
| 2. Critical node | Registry of chokepoints, ports, production areas with coordinates and geology | Single source `src/config/node-hazards.ts` + `src/config/thesis-model.ts` (7 straits including autonomous Bab el-Mandeb + 5 production areas); PortWatch chokepoints and port activity (`supply_chain:portwatch:v1`, `portwatch:disruptions:active:v1`) | Implemented (point coordinates; lines/polygons planned for Year 2) |
| 3. Strategic good | HS/CN codes at detailed level, EU criticality | Single source `STRATEGIC_GOODS` in `src/config/thesis-model.ts` (8 HS4 headings, CRMA / SWD(2021) 352 facts, nickel chain 7202.60/7501 notes); `StrategicGoodsPanel.ts` | Implemented |
| 4. Supply vulnerability | Import dependence, supplier concentration, substitutability | Extra-EU27 supplier HHI and node-origin share computed on Eurostat Comext DS-045409 (`scripts/seed-eu-trade.mjs`, `scripts/_eu-trade.mjs`, `src/services/thesis/engine.ts`); shown in Strategic Goods and OSINT without combined score; substitutability & extra-EU import weight planned for Year 2 | Implemented (HHI + node share; substitutability in Year 2) |
| 5. Customs vulnerability | Indicators for capacity, profile obsolescence, misdeclaration incentive | Incentive component `C` computed as-of from dated `data/policy-registry.json` v3 via `src/services/thesis/customs-registry.ts` (7/8 goods computable with `origin`/`classification` channels; `in-riesame` active; copper `none`); office capacity & profile obsolescence reserved for Year 3 ADM instance | Implemented (incentive component in open instance) |
| 6. Customs risk | Hazard-gated combination, alert with goods/origins/window | Gate rule in `src/services/thesis/risk-chain.ts`; Year-2 engine (`src/services/thesis/engine.ts`) implementing R0 (replay reference only), F1 (hazard-gated), F2 (geometric) behind `research/replay/protocol.yaml` v0.2 (hidden in live UI until protocol freeze); legacy `src/services/customs-risk-scoring.ts` v0 inactive (n8n 01 absent) | Engine implemented for replay; live UI gated qualitatively |
| Modulators | Tariffs, trade defence, sanctions, export bans | Dated Policy registry `data/policy-registry.json` (schema v3, CELEX, `inForceFrom`, `expiresOn`, `origins`, `cn`, `channels`, `statusCode`); CELLAR SPARQL recent EU acts (`scripts/seed-policy-eu-acts.mjs`); legal clerk proposals (`src/services/thesis/agents/legal-clerk.ts`, Policy "Proposte" tab) decided by a person (`api/policy/proposals.js`), never written to the register automatically; EU sanctions aggregates (`seed-eu-sanctions.mjs`); WTO tariffs (`seed-eu-trade.mjs`) | Implemented |
| Signals | News/OSINT, vessel traffic, physical feeds | Dedicated `/api/osint/signals` v2 + OSINT workspace (`Triggers`, `Signals`, `Goods`); PortWatch transits, ERA5 7-day anomalies, NASA FIRMS around 12 nodes, UCDP, GDELT (explicitly signal only, never hazard) | Implemented |
| Response (outlook) | What an administration could do with an alert: administrative responses inside the customs mandate; tariff and trade-defence changes as "what if" scenarios on modulators | *Response outlook (PoC)* panel (`response-outlook`): registry `src/config/thesis-response.ts`, pure logic `src/services/thesis/response.ts` (gate rule; incentive direction per misdeclaration channel, aligned with dated register status) | Proof of concept, not validated; never applied to controls |

## 2. The current scoring engine (v0) and its known limits

`RiskScore = Σ wᵢ · dᵢ` over 8 dimensions, each on 0–100, alert bands ≥85/70/50/25.

What the code does (n8n workflow 01, every 2 h, on GDELT article titles):

- event severity, escalation and customs relevance are **keyword classes** on the title;
- trade exposure is a **count of trade words**;
- route criticality and commodity sensitivity are **fixed constants** looked up by keyword;
- source confidence is a **list of nine outlets** (85) versus everything else (50);
- geophysical impact is 70 if the title contains a hazard word, 5 otherwise.

Known limits, to be stated in Chapter 4:

1. **No measured physical data** enters the score.
2. **Zero-hazard floor**: an article with no hazard word still scores > 0 because
   source confidence (≥ 50), escalation (≥ 15) and the other floors are summed.
3. **Keyword aliasing**: "red sea" and "bab el mandeb" map to *Suez*; "taiwan" alone
   maps to *Taiwan Strait*.
4. **Parity is partial**: `tests/customs-risk-scoring-parity.test.mjs` locks weights
   and bands across the three copies, not the extraction rules, so the same input can
   score differently in n8n and in the sidecar.
5. **Constants without justification**: weights, route/commodity values, keyword
   classes, Comtrade thresholds.

## 3. Standard indicators (one engine, two instances)

The engine consumes indicators, never raw sources. Each indicator has a single
definition and two resolutions.

| Indicator | Layer | Open instance (public) | ADM instance (Year 3) |
|---|---|---|---|
| Trigger intensity at node | 1–2 | Catalogue/feed event within the node zone (Mw, depth, VEI, GDACS level) | same |
| Node disruption | 2 | PortWatch transits/port calls vs baseline | same |
| Supplier concentration (HHI) | 4 | Comext CN8 × partner × month, per member state | AIDA declarations, per office |
| Origin shift | 5 (profiles) | Change in partner shares for the same CN8 after the trigger | same, per office × day |
| Unit-value anomaly | 5 (incentive) | Value/quantity vs historical series, per CN8 × partner | per declaration line |
| Mirror gap | 5 (incentive) | EU imports from X vs X's exports to the EU (Comtrade) | — |
| Sudden third origins | 5 (incentive) | Fast growth of a new partner for the same CN8 | same |
| Port volume pressure | 5 (capacity) | Port statistics (e.g. AdSP), PortWatch port calls | office workload |

Public anomalies indicate **pressure, not fraud**.

## 4. Instances

- **Risk Sentinel Open** — this repository and `risksentinel.opencyber.org`. Open data
  only. Reproducible. All thesis results.
- **Risk Sentinel ADM** — same engine plus ADM connectors on ADM servers. Not started;
  waits for Year 3 and a formal agreement with ADM. Never developed in this repository
  with real data.
- `sentinel-adm` (legal intelligence and watchlist radar) is a **different product**,
  not the ADM instance of the thesis; it has been moved out of this repository.

## 5. Data sources (thesis choices)

Earthquakes, century statistics: ISC-GEM v12.1 (doi:10.31905/D808B825). Real time:
EMSC, INGV; USGS as cross-check (already ingested). Volcanoes: Smithsonian GVP.
Impacts: EM-DAT (aggregates only). Multi-hazard alerts: GDACS (already ingested),
Copernicus EMS. Trade: Eurostat Comext, ISTAT; UN Comtrade for mirror data (already
ingested at HS4). Criticality: Reg. (EU) 2024/1252 (CRMA), JRC RMIS. Vessel traffic:
IMF PortWatch (already ingested).
