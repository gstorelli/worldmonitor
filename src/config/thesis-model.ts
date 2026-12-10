/**
 * Thesis model registry: the critical nodes, strategic goods and modulators of
 * the six-layer model (see CLAUDE.md and docs/thesis/ARCHITECTURE-THESIS.md).
 *
 * Rules for this file:
 *  - every figure carries its source; a fact without a verified source is a
 *    `todo` entry, never a number;
 *  - nothing here is a weight or a score: the thresholds below are working
 *    choices of the thesis, documented as such, to be calibrated in Year 2.
 */
import { NODE_HAZARDS, type NodeHazard } from './node-hazards';
import { nodeThreshold, PROTOCOL_V1_0 } from './thesis-protocol';

/** Bilingual text: the UI picks `it` or `en` from the active language. */
export interface LocalText {
  it: string;
  en: string;
}

export interface SourcedFact {
  text: LocalText;
  /** Short citation shown to the user (author/institution, year). */
  source?: string;
  url?: string;
  /** `todo` = a placeholder the thesis still has to fill. */
  status: 'verified' | 'todo';
}

/**
 * Working rules of the trigger layer (thesis, Chapter 3, Section 3.6.8 — a
 * PROPOSAL pending the supervisors, NOT validated parameters).
 *
 * An earthquake within the screening radius is a significant trigger for a node
 * when the intensity expected at the node reference point — from magnitude,
 * depth and distance through the intensity prediction equation of Allen, Wald
 * and Worden (2012), hypocentral form — reaches the threshold of the node.
 * Chip fabs stop at lower shaking than canals or bulk ports (Hualien 2024),
 * hence a lower provisional threshold. The thresholds are calibrated in Year 2.
 *
 * `significantMw` is the Chapter 1 rule (Mw >= 6 within 300 km), kept only as
 * the label of the magnitude filter of the trigger monitor.
 */
export const TRIGGER_WORKING_RULES = {
  /** Screening distance; also the distance limit of the intensity equation (protocol parameter). */
  radiusKm: PROTOCOL_V1_0.radiusKm,
  significantMw: 6,
  /** Modified Mercalli intensity expected at the node that makes a quake significant. */
  intensityThreshold: { default: PROTOCOL_V1_0.intensityThreshold.default, chips: PROTOCOL_V1_0.intensityThreshold.chips },
  /** Depth assumed when the catalogue gives none (km). */
  defaultDepthKm: 15,
  /** Live catalogue window (days) requested from /api/thesis/triggers. */
  windowDays: 30,
  minMagnitude: 4.5,
} as const;

export type TriggerRules = typeof TRIGGER_WORKING_RULES;

/** Intensity threshold of a node: lower for semiconductor fabs (HS 8542). Delegates to nodeThreshold. */
export function nodeIntensityThreshold(node: { goods?: readonly string[] }, rules: TriggerRules = TRIGGER_WORKING_RULES): number {
  return nodeThreshold(node, rules);
}

export interface ThesisNode extends NodeHazard {
  /** Id in the supply-chain chokepoint registry (IMF PortWatch transits). */
  chokepointId: string | null;
  /** HS headings of strategic goods produced in the node (production areas only). */
  goods: string[];
}

const CHOKEPOINT_IDS: Record<string, string> = {
  suez: 'suez',
  'bab-el-mandeb': 'bab_el_mandeb',
  hormuz: 'hormuz_strait',
  malacca: 'malacca_strait',
  'taiwan-strait': 'taiwan_strait',
  panama: 'panama',
  gibraltar: 'gibraltar',
};

const NODE_GOODS: Record<string, string[]> = {
  antofagasta: ['7403'],
  morowali: ['7502', '720260'],
  'weda-bay': ['7502', '720260'],
  hsinchu: ['8542'],
  tainan: ['8542'],
};

/** Companion 6/4-digit HS codes tracked alongside core nickel (7502): ferronickel and intermediates (#180). */
export const NICKEL_COMPANION_HS = ['720260', '7501'] as const;

export interface StraitCorridorExposure {
  goods: readonly string[];
  /** Representative EU supplier countries transiting the strait (ISO 3166-1 alpha-2). */
  origins: readonly string[];
  source: string;
}

/**
 * Maritime strait exposure for corridor-mode sensitivity runs (Year-2 protocol
 * #175): strict mode leaves straits unlinked (`null`), whereas corridor mode
 * evaluates upstream extra-EU suppliers along each maritime corridor.
 */
export const STRAIT_CORRIDOR_EXPOSURE: Readonly<Record<string, StraitCorridorExposure>> = {
  suez: {
    goods: ['2709', '2711', '8542', '1001', '3105'],
    origins: ['SA', 'IQ', 'QA', 'TW', 'MY', 'CN', 'IN', 'RU'],
    source: 'IMF PortWatch; Verschuur et al. (2025); Key et al. (2024)',
  },
  'bab-el-mandeb': {
    goods: ['2709', '2711', '8542', '3105'],
    origins: ['SA', 'IQ', 'QA', 'TW', 'MY', 'CN', 'IN'],
    source: 'IMF PortWatch; Verschuur et al. (2025); Notteboom et al. (2025)',
  },
  hormuz: {
    goods: ['2709', '2711', '7601', '3105'],
    origins: ['SA', 'IQ', 'QA', 'AE', 'KW', 'OM'],
    source: 'EIA World Oil Transit Chokepoints; IMF PortWatch',
  },
  malacca: {
    goods: ['8542', '7502', '720260', '2711'],
    origins: ['TW', 'MY', 'CN', 'JP', 'KR', 'ID', 'AU'],
    source: 'IMF PortWatch; Verschuur et al. (2025)',
  },
  'taiwan-strait': {
    goods: ['8542', '7502', '720260'],
    origins: ['TW', 'CN', 'JP', 'KR'],
    source: 'IMF PortWatch; Verschuur et al. (2025); BCG & SIA (2021)',
  },
  panama: {
    goods: ['2711', '1001', '7403'],
    origins: ['US', 'CL', 'PE', 'EC'],
    source: 'Key et al. (2024); IMF PortWatch; Panama Canal Authority',
  },
  gibraltar: {
    goods: ['2709', '2711', '1001', '3105'],
    origins: ['US', 'NG', 'BR', 'CA'],
    source: 'Verschuur et al. (2025); Notteboom et al. (2025); IMF PortWatch',
  },
};

/**
 * Countries where a production node lies (ISO 3166-1 alpha-2, the partner codes
 * of Comext). Straits have no origin of their own: which origins ship through a
 * strait is not yet specified, so their supply term is not computable.
 * Mirrored by GOOD_NODE_ORIGINS in scripts/_eu-trade.mjs (parity test).
 */
export const NODE_ORIGINS: Readonly<Record<string, readonly string[]>> = {
  antofagasta: ['CL'],
  morowali: ['ID'],
  'weda-bay': ['ID'],
  hsinchu: ['TW'],
  tainan: ['TW'],
};

export const THESIS_NODES: readonly ThesisNode[] = NODE_HAZARDS.map((n) => ({
  ...n,
  chokepointId: CHOKEPOINT_IDS[n.id] ?? null,
  goods: NODE_GOODS[n.id] ?? [],
}));

export interface StrategicGood {
  hs: string;
  label: LocalText;
  /** Detailed subheadings relevant to controls. */
  detail?: LocalText;
  /** EU criticality (CRMA status or equivalent). */
  criticality: SourcedFact[];
  /** Supply vulnerability evidence (dependence, concentration). */
  supply: SourcedFact[];
  /**
   * Hand-written modulators (trade defence, sanctions, producer-country policy).
   * The dated register data/policy-registry.json is the source of the measures
   * in force: a "da censire" placeholder stays only while no verified register
   * entry covers the HS heading (tests/thesis-modulators.test.mts).
   */
  modulators: SourcedFact[];
  /** Production-area nodes of the perimeter. */
  nodes: string[];
  /** First chains of the Bari pilot. */
  pilot?: boolean;
}

const CRMA = 'Reg. (UE) 2024/1252; JRC RMIS';
const CRMA_URL = 'https://rmis.jrc.ec.europa.eu/critical-and-strategic-materials';
const USGS_MCS = 'USGS, Mineral Commodity Summaries 2026';
const USGS_MCS_URL = 'https://pubs.usgs.gov/periodicals/mcs2026/';
const ADSP = 'AdSP Mare Adriatico Meridionale, 7/11/2025';
const ADSP_URL = 'https://www.assoporti.it/media/16487/adsp-mare-adriatico-meridiodale-cs-07112025.pdf';

const todo = (it: string, en: string): SourcedFact => ({ text: { it, en }, status: 'todo' });

export const STRATEGIC_GOODS: readonly StrategicGood[] = [
  {
    hs: '8542',
    label: { it: 'Circuiti integrati (chip)', en: 'Integrated circuits (chips)' },
    detail: { it: '8542.31 processori · .32 memorie · .33 amplificatori · .39 altri', en: '8542.31 processors · .32 memories · .33 amplifiers · .39 other' },
    criticality: [
      {
        text: { it: 'Tier 1 della List of Common High Priority Items (versione febbraio 2024)', en: 'Tier 1 of the List of Common High Priority Items (February 2024 version)' },
        source: 'European Commission, 2024',
        url: 'https://finance.ec.europa.eu/publications/list-common-high-priority-items_en',
        status: 'verified',
      },
      {
        text: { it: 'Non è una materia prima: fuori dal CRMA; dipendenza da valutare con il metodo SWD(2021) 352', en: 'Not a raw material: outside the CRMA; dependence to be assessed with the SWD(2021) 352 method' },
        source: 'European Commission, SWD(2021) 352',
        url: 'https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:52021SC0352',
        status: 'verified',
      },
    ],
    supply: [
      {
        text: { it: 'Import extra-UE 2024: 37,6 mld €; Taiwan 21,8%, Malesia 17,5%, Cina 11,7%', en: 'Extra-EU imports 2024: EUR 37.6 bn; Taiwan 21.8%, Malaysia 17.5%, China 11.7%' },
        source: 'Eurostat Comext DS-045409 (own calculation)',
        status: 'verified',
      },
      {
        text: { it: 'Capacità produttiva sotto i 10 nm: 92% a Taiwan, 8% in Corea del Sud (2019)', en: 'Manufacturing capacity below 10 nm: 92% Taiwan, 8% South Korea (2019)' },
        source: 'BCG & SIA, 2021',
        url: 'https://www.semiconductors.org/wp-content/uploads/2021/05/BCG-x-SIA-Strengthening-the-Global-Semiconductor-Value-Chain-April-2021_1.pdf',
        status: 'verified',
      },
    ],
    modulators: [
      todo('Dazio convenzionale UE: da verificare in TARIC (atteso 0%, accordo ITA)', 'EU conventional duty: to be checked in TARIC (expected 0%, ITA agreement)'),
    ],
    nodes: ['hsinchu', 'tainan'],
  },
  {
    hs: '7403',
    label: { it: 'Rame raffinato', en: 'Refined copper' },
    detail: { it: 'da valutare anche i concentrati (HS 2603)', en: 'concentrates (HS 2603) also to be assessed' },
    criticality: [
      { text: { it: 'Materia prima strategica e critica (CRMA)', en: 'Strategic and critical raw material (CRMA)' }, source: CRMA, url: CRMA_URL, status: 'verified' },
    ],
    supply: [
      { text: { it: 'Cile: 5,3 dei 23 Mt di rame estratti nel mondo nel 2025', en: 'Chile: 5.3 of the 23 Mt of copper mined worldwide in 2025' }, source: USGS_MCS, url: USGS_MCS_URL, status: 'verified' },
    ],
    modulators: [todo('Misure in vigore: da censire (TARIC, difesa commerciale)', 'Measures in force: to be listed (TARIC, trade defence)')],
    nodes: ['antofagasta'],
  },
  {
    hs: '7502',
    label: { it: 'Nichel greggio', en: 'Unwrought nickel' },
    detail: { it: 'filiera: ferronichel (7202.60) su Morowali/Weda Bay; intermedi (7501) 89,3% Russia', en: 'value chain: ferronickel (7202.60) for Morowali/Weda Bay; intermediates (7501) 89.3% Russia' },
    criticality: [
      { text: { it: 'Nichel di grado batteria: materia prima strategica e critica (CRMA)', en: 'Battery-grade nickel: strategic and critical raw material (CRMA)' }, source: CRMA, url: CRMA_URL, status: 'verified' },
    ],
    supply: [
      { text: { it: 'Indonesia: 2,6 dei 3,9 Mt di nichel prodotti nel mondo nel 2025', en: 'Indonesia: 2.6 of the 3.9 Mt of nickel produced worldwide in 2025' }, source: USGS_MCS, url: USGS_MCS_URL, status: 'verified' },
      { text: { it: 'Comext UE27 2025: Indonesia 0,6% su 7502, 15,5% su ferronichel (7202.60); Russia 89,3% su intermedi (7501); via indiretta (inox/batterie) dichiarata come limite', en: 'EU27 Comext 2025: Indonesia 0.6% on 7502, 15.5% on ferronickel (7202.60); Russia 89.3% on intermediates (7501); indirect route (stainless steel/batteries) declared as limitation' }, source: 'Eurostat Comext DS-045409 (2025)', status: 'verified' },
    ],
    modulators: [
      { text: { it: 'Indonesia: divieto di export del minerale di nichel dal 1° gennaio 2020', en: 'Indonesia: nickel ore export ban since 1 January 2020' }, source: 'Al Jazeera, 2/9/2019', status: 'verified' },
    ],
    nodes: ['morowali', 'weda-bay'],
  },
  {
    hs: '7601',
    label: { it: 'Alluminio greggio', en: 'Unwrought aluminium' },
    criticality: [
      { text: { it: 'Bauxite / allumina / alluminio: materia prima strategica e critica (CRMA)', en: 'Bauxite / alumina / aluminium: strategic and critical raw material (CRMA)' }, source: CRMA, url: CRMA_URL, status: 'verified' },
    ],
    // Dependence by origin and supplier concentration: measured live on Comext
    // (scripts/seed-eu-trade.mjs, shown by StrategicGoodsPanel).
    supply: [],
    // Measures in force: read from data/policy-registry.json (verified register entries, StrategicGoodsPanel).
    modulators: [],
    nodes: [],
  },
  {
    hs: '2709',
    label: { it: 'Greggio', en: 'Crude oil' },
    detail: { it: 'sottovoci e derivati (2710) da dettagliare nel Cap. 3', en: 'subheadings and derivatives (2710) to be detailed in Ch. 3' },
    criticality: [todo('Fuori dal CRMA: indicatore di fornitura da costruire (SWD(2021) 352)', 'Outside the CRMA: supply indicator to be built (SWD(2021) 352)')],
    supply: [todo('Dipendenza UE e Italia per origine e rotta: da calcolare (Comext, PortWatch)', 'EU and Italian dependence by origin and route: to be computed (Comext, PortWatch)')],
    // Measures in force: read from data/policy-registry.json (verified register entries, StrategicGoodsPanel).
    modulators: [],
    nodes: [],
  },
  {
    hs: '2711',
    label: { it: 'Gas naturale e GNL', en: 'Natural gas and LNG' },
    criticality: [todo('Fuori dal CRMA: indicatore di fornitura da costruire (SWD(2021) 352)', 'Outside the CRMA: supply indicator to be built (SWD(2021) 352)')],
    supply: [todo('Dipendenza UE e Italia per origine e rotta: da calcolare', 'EU and Italian dependence by origin and route: to be computed')],
    // Measures in force: read from data/policy-registry.json (verified register entries, StrategicGoodsPanel).
    modulators: [],
    nodes: [],
  },
  {
    hs: '1001',
    label: { it: 'Grano', en: 'Wheat' },
    criticality: [todo('Fuori dal CRMA: indicatore di fornitura da costruire (SWD(2021) 352)', 'Outside the CRMA: supply indicator to be built (SWD(2021) 352)')],
    supply: [
      { text: { it: 'Porto di Bari, gen–set 2025: rinfuse solide oltre 1,7 Mt (+30%), trainate dai cereali (+40%)', en: 'Port of Bari, Jan–Sep 2025: solid bulk above 1.7 Mt (+30%), driven by cereals (+40%)' }, source: ADSP, url: ADSP_URL, status: 'verified' },
      todo('Flussi dell’Ufficio di Bari per HS e origine: dato ADM (Anno 3)', 'Bari office flows by HS and origin: ADM data (Year 3)'),
    ],
    // Measures in force: read from data/policy-registry.json (verified register entries, StrategicGoodsPanel).
    modulators: [],
    nodes: [],
    pilot: true,
  },
  {
    hs: '3105',
    label: { it: 'Fertilizzanti', en: 'Fertilisers' },
    criticality: [todo('Fuori dal CRMA: indicatore di fornitura da costruire (SWD(2021) 352)', 'Outside the CRMA: supply indicator to be built (SWD(2021) 352)')],
    supply: [
      { text: { it: 'Porto di Bari, gen–set 2025: prodotti chimici +27%', en: 'Port of Bari, Jan–Sep 2025: chemical products +27%' }, source: ADSP, url: ADSP_URL, status: 'verified' },
      todo('Flussi dell’Ufficio di Bari per HS e origine: dato ADM (Anno 3)', 'Bari office flows by HS and origin: ADM data (Year 3)'),
    ],
    // Measures in force: read from data/policy-registry.json (verified register entries, StrategicGoodsPanel).
    modulators: [],
    nodes: [],
    pilot: true,
  },
];

export function getStrategicGood(hs: string): StrategicGood | undefined {
  return STRATEGIC_GOODS.find((g) => g.hs === hs);
}

export function localText(text: LocalText, lang: string): string {
  return lang.toLowerCase().startsWith('it') ? text.it : text.en;
}
