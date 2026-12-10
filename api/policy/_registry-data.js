// Edge-compatible ESM literal mirror (no node: built-ins, no JSON import attributes).
// Source of truth: data/policy-registry.json
// Regenerate with scripts/build-policy-registry-mirror.mjs; tests/api-data-mirrors.test.mjs enforces parity.
export default [
  {
    "id": "eu-reg-833-2014-energia-russa",
    "title": "Regolamento (UE) n. 833/2014 — misure restrittive (Russia): greggio, condensato e GNL (testo consolidato al 24/7/2026)",
    "jurisdiction": "eu",
    "topic": "Sanzioni e controlli all'export — energia",
    "reference": "Reg. (UE) 833/2014, CELEX 02014R0833-20260724 (artt. 3 quaterdecies e 3 novodecies bis); modifica M38: Reg. (UE) 2025/2033",
    "url": "https://eur-lex.europa.eu/legal-content/IT/TXT/?uri=CELEX:02014R0833-20260724",
    "riskCategories": [
      "geopolitical",
      "energyPrices"
    ],
    "chokepoints": [],
    "summary": "Art. 3 quaterdecies: divieto su greggio e prodotti dell'Allegato XXV; condensato degli impianti di GNL (NC 2709 00 10) dal 1/1/2027; esenzione del greggio via oleodotto finché il Consiglio non decide. Art. 3 novodecies bis: GNL (NC 2711 11 00) vietato dal 25/4/2026; per i contratti di durata superiore a un anno conclusi prima del 17/6/2025 e non modificati, dal 1/1/2027.",
    "gap": "",
    "customsImplication": "Nel modello è un modulatore: un divieto per origine crea una differenza di trattamento tra origini, quindi un incentivo a dichiarare un'origine diversa (direzione, non entità). Vedi Cap. 3 §3.3.",
    "status": "verificata (T, 13/10/2026)",
    "role": "modulatore",
    "goods": [
      "2709",
      "2711"
    ],
    "thesisKey": "reg_833_consolidated_2026",
    "celex": "32014R0833",
    "inForceFrom": "2022-06-04",
    "expiresOn": null,
    "origins": [
      "RU"
    ],
    "cn": [
      "27090010",
      "27111100"
    ],
    "channels": [
      "origin",
      "classification"
    ],
    "kind": "origin-specific",
    "statusCode": "verificata",
    "verifiedOn": "2026-11-13",
    "datesNote": "CELEX dell'atto di base; il testo consolidato letto è 02014R0833-20260724 (in reference). inForceFrom = entrata in vigore del Reg. (UE) 2022/879 (art. 2: giorno successivo alla pubblicazione in GU L 153 del 3/6/2022), che ha inserito l'art. 3 quaterdecies (greggio, Allegato XXV, voce 2709). Per i contratti conclusi prima del 4/6/2022 il divieto sul greggio NC 2709 00 si applica dal 5/12/2022 (art. 3 quaterdecies, par. 3, lett. a); greggio via oleodotto esente finché il Consiglio non decide (par. 3, lett. d). Condensato NC 2709 00 10 dal 1/1/2027 (par. 2 bis). GNL NC 2711 11 00 dal 25/4/2026, dal 1/1/2027 per i contratti di durata superiore a un anno conclusi prima del 17/6/2025 (art. 3 novodecies bis, parr. 1-2). Il testo non fissa una scadenza."
  },
  {
    "id": "eu-reg-2025-395-alluminio",
    "title": "Regolamento (UE) 2025/395 — alluminio russo (NC 7601) nell'Allegato XXI del Reg. 833/2014",
    "jurisdiction": "eu",
    "topic": "Sanzioni — metalli",
    "reference": "Reg. (UE) 2025/395, art. 1(9) (art. 3 decies, parr. 3cg e 3ch) e Allegato VI",
    "url": "http://data.europa.eu/eli/reg/2025/395/oj",
    "riskCategories": [
      "geopolitical",
      "commodityPrices"
    ],
    "chokepoints": [],
    "summary": "NC 7601 aggiunto all'Allegato XXI. Quota transitoria di 275.000 t dal 25/2/2025 al 26/2/2026; contratti conclusi prima del 25/2/2025 eseguibili dal 26/2/2026 al 31/12/2026, per al massimo 50.000 t.",
    "gap": "",
    "customsImplication": "Modulatore sul bene alluminio (NC 7601): differenza di trattamento per origine e scadenze della quota, Cap. 3 §3.3.",
    "status": "verificata (T, 13/10/2026)",
    "role": "modulatore",
    "goods": [
      "7601"
    ],
    "thesisKey": "reg_2025_395",
    "celex": "32025R0395",
    "inForceFrom": "2025-02-25",
    "expiresOn": null,
    "origins": [
      "RU"
    ],
    "cn": null,
    "channels": [
      "origin",
      "classification"
    ],
    "kind": "origin-specific",
    "statusCode": "verificata",
    "verifiedOn": "2026-11-13",
    "datesNote": "inForceFrom = entrata in vigore (art. 2: giorno successivo alla pubblicazione in GU L del 24/2/2025). La voce NC 7601 è aggiunta all'Allegato XXI (Allegato VI); il divieto dell'art. 3 decies, par. 1, riguarda le merci originarie della Russia o esportate dalla Russia. Deroghe: 275 000 t dal 25/2/2025 al 26/2/2026 (par. 3cg); contratti anteriori al 25/2/2025 eseguibili dal 26/2/2026 al 31/12/2026 entro 50 000 t (par. 3ch). Le date delle deroghe non sono una scadenza del divieto: expiresOn resta null."
  },
  {
    "id": "eu-reg-2025-1227-fertilizzanti",
    "title": "Regolamento (UE) 2025/1227 — dazi su alcune merci originarie o esportate da Russia e Bielorussia, tra cui i fertilizzanti",
    "jurisdiction": "eu",
    "topic": "Dazi — fertilizzanti",
    "reference": "Reg. (UE) 2025/1227, art. 1, parr. 2-3, e Allegato II",
    "url": "http://data.europa.eu/eli/reg/2025/1227/oj",
    "riskCategories": [
      "geopolitical",
      "commodityPrices"
    ],
    "chokepoints": [],
    "summary": "Dal 1/7/2025 dazio del 6,5% più una parte specifica crescente: per i prodotti della voce 31.02 40, 60, 80 €/t e 315 €/t dal 1/7/2028; per le voci 31.05 indicate 45, 70, 95 e 430 €/t. Soglie cumulative di 2,7, 1,8 e 0,9 Mt, oltre le quali si applica l'importo massimo. Si applica alle merci originarie o esportate, direttamente o indirettamente, da Russia e Bielorussia.",
    "gap": "",
    "customsImplication": "Modulatore sulla catena dei fertilizzanti, prima catena del pilota di Bari: il dazio per origine e le soglie cumulative creano un incentivo a dichiarare un'origine diversa (direzione, non entità). Cap. 3 §3.3.",
    "status": "verificata (T, 13/10/2026)",
    "role": "modulatore",
    "goods": [
      "3105"
    ],
    "thesisKey": "reg_2025_1227",
    "celex": "32025R1227",
    "inForceFrom": "2025-07-01",
    "expiresOn": null,
    "origins": [
      "RU",
      "BY"
    ],
    "cn": [
      "3102",
      "310520",
      "310530",
      "310540",
      "310551",
      "310559",
      "310590"
    ],
    "channels": [
      "origin",
      "classification"
    ],
    "kind": "origin-specific",
    "statusCode": "verificata",
    "verifiedOn": "2026-11-13",
    "datesNote": "inForceFrom = data di applicazione del dazio sui fertilizzanti (art. 1, par. 2, lett. a-b: dal 1/7/2025). Il regolamento entra in vigore il giorno successivo alla pubblicazione in GU L del 20/6/2025 (art. 4), cioè il 21/6/2025; per le merci dell'Allegato I si applica dal 20/7/2025. Codici NC dall'art. 1, par. 2: 3102 e 3105 20, 3105 30, 3105 40, 3105 51, 3105 59, 3105 90. Origini: merci originarie o esportate, direttamente o indirettamente, da Russia e Bielorussia (art. 1, par. 2). Il testo non fissa una scadenza: l'ultimo scaglione si applica dal 1/7/2028."
  },
  {
    "id": "eu-reg-2021-2012-inox",
    "title": "Regolamento di esecuzione (UE) 2021/2012 — antidumping sui laminati piani a freddo di acciaio inossidabile da India e Indonesia",
    "jurisdiction": "eu",
    "topic": "Difesa commerciale — catena del nichel",
    "reference": "Reg. di esecuzione (UE) 2021/2012",
    "url": "http://data.europa.eu/eli/reg_impl/2021/2012/oj",
    "riskCategories": [
      "commodityPrices",
      "geopolitical"
    ],
    "chokepoints": [],
    "summary": "Dazio antidumping definitivo sui prodotti piani laminati a freddo di acciaio inossidabile originari di India e Indonesia (Reg. di esecuzione (UE) 2021/2012, in vigore dal 19/11/2021). L'avviso di imminente scadenza (GU C/2026/1026) indicava la scadenza al 19/11/2026; il riesame in previsione della scadenza è stato aperto con l'avviso GU C/2026/4857 del 15/9/2026, su domanda di Eurofer. In attesa dell'esito la misura resta in vigore (Reg. (UE) 2016/1036, art. 11, par. 2).",
    "gap": "",
    "customsImplication": "Modulatore sui prodotti piani in acciaio inossidabile, a valle della catena del nichel trattata nel Cap. 3: l'esito del riesame cambia la differenza di trattamento tra origini.",
    "status": "in riesame dal 15/9/2026 (avviso GU C/2026/4857; testi ufficiali letti il 13/11/2026)",
    "role": "modulatore",
    "goods": [],
    "thesisKey": "reg_2021_2012",
    "celex": "32021R2012",
    "inForceFrom": "2021-11-19",
    "expiresOn": null,
    "origins": [
      "IN",
      "ID"
    ],
    "cn": [
      "72193100",
      "72193210",
      "72193290",
      "72193310",
      "72193390",
      "72193410",
      "72193490",
      "72193510",
      "72193590",
      "72199020",
      "72199080",
      "72202021",
      "72202029",
      "72202041",
      "72202049",
      "72202081",
      "72202089",
      "72209020",
      "72209080"
    ],
    "channels": [
      "origin",
      "classification"
    ],
    "kind": "origin-specific",
    "statusCode": "in-riesame",
    "verifiedOn": "2026-11-13",
    "datesNote": "inForceFrom = entrata in vigore (art. 5: giorno successivo alla pubblicazione in GU L 410 del 18/11/2021). Codici NC e origini dall'art. 1, par. 1-2. L'avviso di imminente scadenza (GU C/2026/1026 del 20/2/2026) indicava la scadenza al 19/11/2026 alle ore 00:00, salvo apertura di un riesame. Il riesame in previsione della scadenza è stato aperto con l'avviso GU C/2026/4857 del 15/9/2026 (domanda di Eurofer del 29/6/2026; conclusione di norma entro 12 mesi e comunque non oltre 15 mesi dalla pubblicazione, punto 6). Per il Reg. (UE) 2016/1036, art. 11, par. 2, la misura resta in vigore in attesa dell'esito del riesame: expiresOn è quindi null (nessuna data di scadenza fissata)."
  },
  {
    "id": "eu-reg-2022-433-inox-cvd",
    "title": "Regolamento di esecuzione (UE) 2022/433 — dazi compensativi sui laminati piani a freddo di acciaio inossidabile da India e Indonesia",
    "jurisdiction": "eu",
    "topic": "Difesa commerciale — catena del nichel",
    "reference": "Reg. di esecuzione (UE) 2022/433, GU L 88 del 16/3/2022",
    "url": "http://data.europa.eu/eli/reg_impl/2022/433/oj",
    "riskCategories": [
      "commodityPrices",
      "geopolitical"
    ],
    "chokepoints": [],
    "summary": "Dazio compensativo definitivo sui prodotti piani laminati a freddo di acciaio inossidabile originari di India e Indonesia (in vigore dal 16/3/2022), parallelo all'antidumping del Reg. 2021/2012. Riesame in previsione della scadenza aperto il 30/9/2026 (GU C/2026/5033) su domanda di Eurofer; in attesa dell'esito la misura resta in vigore (Reg. (UE) 2016/1037, art. 18, par. 2).",
    "gap": "",
    "customsImplication": "Modulatore a valle della catena del nichel, parallelo all'antidumping 2021/2012: i dazi compensativi differenziati per origine e produttore rafforzano l'incentivo alla falsa dichiarazione di origine e classificazione.",
    "status": "in riesame dal 30/9/2026 (avviso GU C/2026/5033; verificata 8/12/2026)",
    "role": "modulatore",
    "goods": [],
    "thesisKey": "reg_2022_433",
    "celex": "32022R0433",
    "inForceFrom": "2022-03-16",
    "expiresOn": null,
    "origins": [
      "IN",
      "ID"
    ],
    "cn": [
      "72193100",
      "72193210",
      "72193290",
      "72193310",
      "72193390",
      "72193410",
      "72193490",
      "72193510",
      "72193590",
      "72199020",
      "72199080",
      "72202021",
      "72202029",
      "72202041",
      "72202049",
      "72202081",
      "72202089",
      "72209020",
      "72209080"
    ],
    "channels": [
      "origin",
      "classification"
    ],
    "kind": "origin-specific",
    "statusCode": "in-riesame",
    "verifiedOn": "2026-12-08",
    "datesNote": "Pubblicato in GU L 88 del 16/3/2022 (entrata in vigore 16/3/2022); riesame in previsione della scadenza aperto il 30/9/2026 (CELEX 52026XC05033, GU C/2026/5033). In vigore fino all'esito."
  },
  {
    "id": "eu-chpl-2024",
    "title": "Common High Priority Items List (versione di febbraio 2024)",
    "jurisdiction": "eu",
    "topic": "Controlli all'export e anti-elusione",
    "reference": "Commissione europea, elenco CHPL del 22/2/2024",
    "url": "https://finance.ec.europa.eu/publications/list-common-high-priority-items_en",
    "riskCategories": [
      "geopolitical"
    ],
    "chokepoints": [],
    "summary": "Le sottovoci HS 8542.31, 8542.32, 8542.33 e 8542.39 (circuiti integrati) sono nel Tier 1 dell'elenco degli articoli ad alta priorità contro l'elusione delle sanzioni.",
    "gap": "",
    "customsImplication": "Modulatore sul bene semiconduttori (HS 8542): i codici del Tier 1 sono quelli su cui l'elusione è considerata più rilevante. Cap. 3.",
    "status": "verificata (P)",
    "role": "modulatore",
    "goods": [
      "8542"
    ],
    "thesisKey": "chpl_2024",
    "celex": null,
    "inForceFrom": "2024-02-22",
    "expiresOn": null,
    "origins": null,
    "cn": [
      "854231",
      "854232",
      "854233",
      "854239"
    ],
    "channels": [
      "origin",
      "classification"
    ],
    "kind": "sanctions-priority",
    "statusCode": "verificata",
    "verifiedOn": "2026-11-13",
    "datesNote": "Non è un atto giuridico ma un elenco della Commissione: inForceFrom = data di pubblicazione della versione di febbraio 2024 (pagina della DG FISMA: 22/2/2024, ultimo aggiornamento 22/2/2024). Il PDF dichiara che sostituisce la versione di settembre 2023 e che l'elenco sarà aggiornato periodicamente; nessuna scadenza. Le sottovoci 8542.31, 8542.32, 8542.33 e 8542.39 sono nel Tier 1."
  },
  {
    "id": "eu-cereali-russi-2024",
    "title": "Regolamento (UE) 2024/1652 — dazi su cereali, semi oleosi e prodotti derivati di Russia e Bielorussia",
    "jurisdiction": "eu",
    "topic": "Dazi — cereali",
    "reference": "Reg. (UE) 2024/1652, CELEX 32024R1652 (modifica Allegato I del Reg. (CEE) 2658/87)",
    "url": "http://data.europa.eu/eli/reg/2024/1652/oj",
    "riskCategories": [
      "geopolitical",
      "commodityPrices"
    ],
    "chokepoints": [],
    "summary": "Modifica dell'Allegato I del Reg. (CEE) 2658/87: dal 1/7/2024 dazi convenzionali proibitivi su cereali, semi oleosi e prodotti derivati originari o esportati da Russia e Bielorussia (148 €/t su grano duro, 95 €/t su grano tenero e frumento segalato; esclusione dai contingenti tariffari UE).",
    "gap": "",
    "customsImplication": "Modulatore sulla catena del grano (HS 1001), prima catena del pilota di Bari insieme ai fertilizzanti: il differenziale tariffario per origine crea incentivo alla falsa dichiarazione di origine e classificazione (Cap. 3 §3.3).",
    "status": "verificata (T, 8/12/2026)",
    "role": "modulatore",
    "goods": [
      "1001"
    ],
    "thesisKey": "reg_2024_1652",
    "celex": "32024R1652",
    "inForceFrom": "2024-07-01",
    "expiresOn": null,
    "origins": [
      "RU",
      "BY"
    ],
    "cn": [
      "10011100",
      "10011900",
      "10019110",
      "10019120",
      "10019190",
      "10019900"
    ],
    "channels": [
      "origin",
      "classification"
    ],
    "kind": "origin-specific",
    "statusCode": "verificata",
    "verifiedOn": "2026-12-08",
    "datesNote": "Regolamento (UE) 2024/1652 del Consiglio del 30 maggio 2024, pubblicato in GU L 10/6/2024 ed entrato in vigore il 1/7/2024. Esclusione dai contingenti tariffari; nessuna scadenza fissata."
  },
  {
    "id": "wto-ds592-nichel-indonesia",
    "title": "OMC, controversia DS592 — Indonesia, misure sulle materie prime (divieto di export del minerale di nichel)",
    "jurisdiction": "wto",
    "topic": "Politica dei paesi produttori — nichel",
    "reference": "WTO DS592, rapporto del panel del 30/11/2022, appellato dall'Indonesia",
    "url": "https://www.wto.org/english/tratop_e/dispu_e/cases_e/ds592_e.htm",
    "riskCategories": [
      "commodityPrices",
      "geopolitical"
    ],
    "chokepoints": [],
    "summary": "Il panel ha dato torto all'Indonesia sul divieto di esportazione del minerale di nichel (rapporto del 30/11/2022); l'Indonesia ha presentato appello.",
    "gap": "",
    "customsImplication": "Modulatore di tipo 'politica del paese produttore' sulla catena del nichel. Cap. 3.",
    "status": "verificata (P)",
    "role": "modulatore",
    "goods": [
      "7502"
    ],
    "thesisKey": "wto_ds592",
    "celex": null,
    "inForceFrom": "2020-01-01",
    "expiresOn": null,
    "origins": [
      "ID"
    ],
    "cn": [
      "260400"
    ],
    "channels": [
      "origin",
      "classification"
    ],
    "kind": "export-restriction",
    "statusCode": "verificata",
    "verifiedOn": "2026-11-13",
    "datesNote": "inForceFrom dal rapporto del panel WT/DS592/R del 30/11/2022, par. 2.9 (e par. 2.20): il Reg. MEMR n. 25/2018, modificato dal Reg. MEMR n. 11/2019, vieta l'esportazione di tutti i tipi di minerale di nichel dal 1/1/2020; il Reg. MOT n. 96/2019 la vieta dal 2/1/2020. Codice: minerale di nichel e concentrati, voce tariffaria indonesiana 2604.00.00 (par. 2.6) e HS 260400 (nota 48). Il testo dei regolamenti indonesiani non è stato letto direttamente. Nessuna scadenza."
  },
  {
    "id": "eu-crma-2024-1252",
    "title": "Regulation (EU) 2024/1252 — Critical Raw Materials Act (CRMA)",
    "jurisdiction": "eu",
    "topic": "Terre rare e critical raw materials",
    "reference": "Reg. (UE) 2024/1252, OJ L 2024/1252",
    "url": "https://eur-lex.europa.eu/eli/reg/2024/1252/oj",
    "riskCategories": [
      "rareEarths",
      "geopolitical",
      "commodityPrices"
    ],
    "chokepoints": [
      "Suez",
      "Stretto di Taiwan",
      "Hormuz"
    ],
    "summary": "Quadro UE per garantire l'accesso sicuro e sostenibile alle materie prime critiche: benchmark di estrazione/raffinazione interna, diversificazione delle importazioni, stockpile strategici e monitoraggio delle dipendenze.",
    "gap": "Eventuali lacune rispetto al monitoraggio di eventi su chokepoint e hazard per singoli codici HS: da verificare sul testo ufficiale.",
    "customsImplication": "Il controllo doganale è il punto di verifica naturale della diversificazione e della provenienza dichiarata; il collegamento con l'enforcement del CRMA è da verificare sul testo ufficiale.",
    "status": "verificata (P, 8/12/2026)",
    "role": "quadro",
    "goods": [],
    "thesisKey": "crma_2024",
    "celex": "32024R1252",
    "inForceFrom": "2024-05-23",
    "expiresOn": null,
    "origins": null,
    "cn": null,
    "channels": null,
    "kind": "framework",
    "statusCode": "verificata",
    "verifiedOn": "2026-12-08"
  },
  {
    "id": "eu-ai-act-2024-1689",
    "title": "Regulation (EU) 2024/1689 — Artificial Intelligence Act",
    "jurisdiction": "eu",
    "topic": "AI e accountability doganale",
    "reference": "Reg. (UE) 2024/1689, OJ L 2024/1689; Reg. (UE) 2026/1744 (Omnibus digitale AI)",
    "url": "https://eur-lex.europa.eu/eli/reg/2024/1689/oj",
    "riskCategories": [
      "customsEnforcement",
      "geopolitical"
    ],
    "chokepoints": [],
    "summary": "Classificazione del rischio dei sistemi AI e obblighi di trasparenza/accountability per i sistemi ad alto rischio (considerando 59 per le autorità fiscali e doganali; Allegato III punto 6). Con l'Omnibus digitale sull'IA (Reg. 2026/1744) gli obblighi per l'Allegato III decorrono dal 2/12/2027.",
    "gap": "La norma definisce gli obblighi ma non fornisce pattern tecnici per la spiegabilità per-alert né per la tracciabilità delle fonti OSINT; senza standard operativi, il rischio è che i sistemi doganali AI restino 'black box' non auditabili.",
    "customsImplication": "Il considerando 59 esclude dall'alto rischio i sistemi per procedimenti amministrativi delle autorità doganali; la classificazione definitiva per l'istanza ADM è oggetto di verifica formale con l'ufficio legale.",
    "status": "verificata (T, 8/12/2026)",
    "role": "quadro",
    "goods": [],
    "thesisKey": null,
    "celex": "32024R1689",
    "inForceFrom": "2024-08-01",
    "expiresOn": null,
    "origins": null,
    "cn": null,
    "channels": null,
    "kind": "framework",
    "statusCode": "verificata",
    "verifiedOn": "2026-12-08",
    "datesNote": "Pubblicato il 12/7/2024, in vigore dall'1/8/2024 (art. 113: applicazione generale 2/8/2026; capi I-II dal 2/2/2025). Reg. (UE) 2026/1744 sposta gli obblighi dell'Allegato III al 2/12/2027."
  },
  {
    "id": "eu-ucc-952-2013",
    "title": "Regulation (EU) No 952/2013 — Union Customs Code (UCC)",
    "jurisdiction": "eu",
    "topic": "Enforcement doganale e gestione del rischio",
    "reference": "Reg. (UE) n. 952/2013, OJ L 269",
    "url": "https://eur-lex.europa.eu/eli/reg/2013/952/oj",
    "riskCategories": [
      "customsEnforcement"
    ],
    "chokepoints": [],
    "summary": "Codice doganale dell'Unione: cornice legale per i controlli (art. 46), la gestione del rischio e la semplificazione degli scambi, con analisi del rischio basata su criteri comuni e scambio di informazioni. In transizione verso il Reg. (UE) 2026/2108.",
    "gap": "L'analisi del rischio UCC è costruita su dati dichiarativi e criteri di rischio statici; non prevede l'integrazione di segnali esterni in tempo reale (OSINT, sismica, clima, geopolitica) né la loro proiezione pre-arrival sulle spedizioni.",
    "customsImplication": "È il punto di aggancio normativo del progetto (art. 46 e art. 12); Risk Sentinel opera come livello informativo esterno complementare.",
    "status": "verificata (T, 8/12/2026; in transizione verso Reg. 2026/2108)",
    "role": "quadro",
    "goods": [],
    "thesisKey": null,
    "celex": "32013R0952",
    "inForceFrom": "2013-10-30",
    "expiresOn": null,
    "origins": null,
    "cn": null,
    "channels": null,
    "kind": "framework",
    "statusCode": "verificata",
    "verifiedOn": "2026-12-08"
  },
  {
    "id": "eu-ucc-2026-2108",
    "title": "Regulation (EU) 2026/2108 — Revised Union Customs Code & EU Customs Authority (EUCA)",
    "jurisdiction": "eu",
    "topic": "Riforma doganale UE, EUCA e Customs Data Hub",
    "reference": "Reg. (UE) 2026/2108, GU L del 19/9/2026",
    "url": "http://data.europa.eu/eli/reg/2026/2108/oj",
    "riskCategories": [
      "customsEnforcement"
    ],
    "chokepoints": [],
    "summary": "Nuovo Codice doganale dell'Unione che abroga progressivamente il Reg. (UE) 952/2013, istituisce l'Autorità doganale dell'UE (EUCA, Lille, operativa dal 2027) e l'EU Customs Data Hub (obbligatorio per e-commerce dal 1/7/2028).",
    "gap": "Il Data Hub centralizza i dati commerciali e di dichiarazione, ma la modellazione fisica dei nodi critici e degli inneschi naturali resta esterna.",
    "customsImplication": "Collocazione naturale di Risk Sentinel come modulo di segnali esterni per la gestione dei rischi a livello UE (EUCA) e nazionale.",
    "status": "verificata (T, 8/12/2026)",
    "role": "quadro",
    "goods": [],
    "thesisKey": "reg_2026_2108",
    "celex": "32026R2108",
    "inForceFrom": "2026-09-20",
    "expiresOn": null,
    "origins": null,
    "cn": null,
    "channels": null,
    "kind": "framework",
    "statusCode": "verificata",
    "verifiedOn": "2026-12-08",
    "datesNote": "Pubblicato in GU L il 19/9/2026, entrato in vigore il 20/9/2026; applicazione scaglionata dal 21/9/2027 e Data Hub dal 1/7/2028."
  },
  {
    "id": "eu-crmf-2024",
    "title": "Customs Risk Management Framework (CRMF)",
    "jurisdiction": "eu",
    "topic": "Enforcement doganale e gestione del rischio",
    "reference": "Art. 46 Reg. (UE) 952/2013; COM(2014) 527 final",
    "url": "https://taxation-customs.ec.europa.eu/customs/customs-risk-management/customs-risk-management-framework-crmf_en",
    "riskCategories": [
      "customsEnforcement"
    ],
    "chokepoints": [],
    "summary": "Quadro strategico della Commissione (Art. 46 CDU, COM(2014) 527 final) per standardizzare l'approccio alla gestione del rischio doganale negli Stati membri mediante criteri comuni di rischio, aree prioritarie di controllo e scambio CRMS.",
    "gap": "Il framework definisce criteri comuni e cooperazione elettronica sui flussi dichiarati, senza integrare metriche deterministiche da eventi fisici o inneschi esogeni sui nodi a monte.",
    "customsImplication": "Risk Sentinel opera come livello informativo pre-arrivo a supporto dell'analisi dei rischi di cui all'Art. 46 CDU e dello scambio CRMS/CRMF.",
    "status": "verificata (P, Art. 46 Reg. UE 952/2013 e COM(2014) 527 final, 10/12/2026)",
    "role": "quadro",
    "goods": [],
    "thesisKey": "noauthor_customs_nodate",
    "celex": null,
    "inForceFrom": "2014-08-21",
    "expiresOn": null,
    "origins": null,
    "cn": null,
    "channels": null,
    "kind": "framework",
    "statusCode": "verificata",
    "verifiedOn": "2026-12-10"
  },
  {
    "id": "eu-nzia-2024-1735",
    "title": "Regulation (EU) 2024/1735 — Net-Zero Industry Act (NZIA)",
    "jurisdiction": "eu",
    "topic": "Energia, semiconduttori e catene net-zero",
    "reference": "Reg. (UE) 2024/1735, OJ L 2024/1735",
    "url": "https://eur-lex.europa.eu/eli/reg/2024/1735/oj",
    "riskCategories": [
      "energyPrices",
      "geopolitical",
      "logistic"
    ],
    "chokepoints": [
      "Suez",
      "Malacca",
      "Stretto di Taiwan"
    ],
    "summary": "Obiettivi di capacità produttiva interna per tecnologie net-zero (solare, eolico, batterie, elettrolizzatori) e criteri di resilienza nelle gare pubbliche.",
    "gap": "I criteri di resilienza valutano la dipendenza dalla Cina ma non modellano l'esposizione delle catene di fornitura ai chokepoint fisici né ai rischi logistici/climatici real-time dei componenti (semiconduttori HS 8542, batterie).",
    "customsImplication": "La verifica dell'origine reale e della rotta delle componenti strategiche passa dai codici HS: un matching HS↔commodity↔rotta è lo strumento di controllo naturale.",
    "status": "verificata (P, 8/12/2026)",
    "role": "quadro",
    "goods": [],
    "thesisKey": null,
    "celex": "32024R1735",
    "inForceFrom": "2024-06-29",
    "expiresOn": null,
    "origins": null,
    "cn": null,
    "channels": null,
    "kind": "framework",
    "statusCode": "verificata",
    "verifiedOn": "2026-12-08"
  },
  {
    "id": "eu-gas-storage-2022-1032",
    "title": "Regulation (EU) 2022/1032 — Gas storage (amended by Reg. (EU) 2024/1789)",
    "jurisdiction": "eu",
    "topic": "Prezzo dell'energia e sicurezza energetica",
    "reference": "Reg. (UE) 2022/1032, OJ L 173",
    "url": "https://eur-lex.europa.eu/eli/reg/2022/1032/oj",
    "riskCategories": [
      "energyPrices",
      "geopolitical"
    ],
    "chokepoints": [
      "Suez"
    ],
    "summary": "Obblighi di riempimento degli stoccaggi gas al 90% entro il 1° novembre e condivisione degli stoccaggi tra Stati membri.",
    "gap": "Il regolamento gestisce il livello degli stoccaggi ma non il rischio di interruzione dei flussi GNL via Suez/Bab el-Mandeb né la loro interazione con i prezzi delle commodity energetiche in tempo quasi-reale.",
    "customsImplication": "Implicazioni per il controllo doganale indirette (monitoraggio flussi GNL).",
    "status": "verificata (P, 8/12/2026)",
    "role": "quadro",
    "goods": [],
    "thesisKey": null,
    "celex": "32022R1032",
    "inForceFrom": "2022-06-30",
    "expiresOn": null,
    "origins": null,
    "cn": null,
    "channels": null,
    "kind": "framework",
    "statusCode": "verificata",
    "verifiedOn": "2026-12-08"
  },
  {
    "id": "eu-emergency-prices-2022-1854",
    "title": "Council Regulation (EU) 2022/1854 — Emergency intervention on high energy prices",
    "jurisdiction": "eu",
    "topic": "Prezzo dell'energia",
    "reference": "Reg. (UE) 2022/1854, OJ L 261I",
    "url": "https://eur-lex.europa.eu/eli/reg/2022/1854/oj",
    "riskCategories": [
      "energyPrices"
    ],
    "chokepoints": [],
    "summary": "Intervento d'emergenza sui prezzi elevati dell'energia: cap sui ricavi inframarginali, contributo di solidarietà, riduzione della domanda elettrica. Su EUR-Lex classificato come non più in vigore (misure temporanee scadute nel 2023–2024).",
    "gap": "Misure ex-post, attivate dopo che i prezzi hanno già colpito imprese e famiglie: nessun collegamento preventivo con segnali di hazard a monte (chokepoint, clima, geopolitica) che avrebbero potuto anticipare lo shock.",
    "customsImplication": "Nessun effetto doganale diretto; mantenuto nel registro come riferimento storico delle misure emergenziali scadute.",
    "status": "verificata (non più in vigore su EUR-Lex, misure emergenziali scadute, 8/12/2026)",
    "role": "quadro",
    "goods": [],
    "thesisKey": null,
    "celex": "32022R1854",
    "inForceFrom": "2022-10-08",
    "expiresOn": "2024-12-31",
    "origins": null,
    "cn": null,
    "channels": null,
    "kind": "framework",
    "statusCode": "verificata",
    "verifiedOn": "2026-12-08"
  },
  {
    "id": "eu-mcm-2022-2578",
    "title": "Council Regulation (EU) 2022/2578 — Market correction mechanism (gas price cap)",
    "jurisdiction": "eu",
    "topic": "Prezzo dell'energia",
    "reference": "Reg. (UE) 2022/2578, OJ L 335",
    "url": "https://eur-lex.europa.eu/eli/reg/2022/2578/oj",
    "riskCategories": [
      "energyPrices"
    ],
    "chokepoints": [],
    "summary": "Meccanismo di correzione del mercato TTF (price cap) per limitare i picchi estremi del gas; prorogato dal Reg. (UE) 2023/2920 e scaduto il 31/1/2025.",
    "gap": "Il cap si attiva su soglie di prezzo ex-post (3 giorni oltre 180 €/MWh); nessuna integrazione di segnali di rischio fisico (interruzioni di flusso, transiti) come trigger anticipato.",
    "customsImplication": "Nessun effetto doganale diretto; atto scaduto il 31/1/2025 su EUR-Lex.",
    "status": "verificata (non più in vigore, scaduta il 31/1/2025 dopo proroga Reg. 2023/2920, 8/12/2026)",
    "role": "quadro",
    "goods": [],
    "thesisKey": null,
    "celex": "32022R2578",
    "inForceFrom": "2023-02-01",
    "expiresOn": "2025-01-31",
    "origins": null,
    "cn": null,
    "channels": null,
    "kind": "framework",
    "statusCode": "verificata",
    "verifiedOn": "2026-12-08"
  },
  {
    "id": "eu-fdi-2019-452",
    "title": "Regulation (EU) 2019/452 — FDI screening framework",
    "jurisdiction": "eu",
    "topic": "Sicurezza degli asset strategici (chokepoint e infrastrutture)",
    "reference": "Reg. (UE) 2019/452, OJ L 79I",
    "url": "https://eur-lex.europa.eu/eli/reg/2019/452/oj",
    "riskCategories": [
      "geopolitical"
    ],
    "chokepoints": [
      "Suez",
      "Stretto di Taiwan",
      "Malacca"
    ],
    "summary": "Quadro UE per lo screening degli investimenti esteri diretti su infrastrutture critiche, tecnologie critiche e forniture strategiche.",
    "gap": "Lo screening valuta l'investitore, non la vulnerabilità fisica dell'asset: nessun modello di esposizione dei porti/hub europei ai chokepoint esteri né dei nodi industriali (es. IMIP/Hsinchu) da cui dipendono le catene.",
    "customsImplication": "Il monitoraggio dei flussi in entrata da/verso nodi industriali esposti rafforza la valutazione di sicurezza dell'approvvigionamento.",
    "status": "verificata (P, 8/12/2026)",
    "role": "quadro",
    "goods": [],
    "thesisKey": null,
    "celex": "32019R0452",
    "inForceFrom": "2019-04-10",
    "expiresOn": null,
    "origins": null,
    "cn": null,
    "channels": null,
    "kind": "framework",
    "statusCode": "verificata",
    "verifiedOn": "2026-12-08"
  },
  {
    "id": "it-tuld-43-1973",
    "title": "DPR 43/1973 — Testo Unico delle disposizioni legislative in materia doganale (TULD)",
    "jurisdiction": "it",
    "topic": "Enforcement doganale nazionale",
    "reference": "D.P.R. 23 gennaio 1973, n. 43 (G.U. n. 80/1973)",
    "url": "https://www.gazzettaufficiale.it/eli/id/1973/03/28/073U0043/sg",
    "riskCategories": [
      "customsEnforcement"
    ],
    "chokepoints": [],
    "summary": "Testo unico nazionale delle disposizioni doganali: base storica del controllo doganale italiano, abrogato dal 4/10/2024 dall'art. 1 e Allegato 1 del D.Lgs. 141/2024.",
    "gap": "Fondato su un modello documentale e reattivo antecedente alla digitalizzazione e alla fusione multimodale: nessuna previsione di segnali di rischio esterni in tempo reale né di targeting di rete.",
    "customsImplication": "Superato dal D.Lgs. 26 settembre 2024, n. 141 (Disposizioni nazionali complementari al CDU).",
    "status": "verificata (abrogato dal 4/10/2024 dal D.Lgs. 141/2024, 8/12/2026)",
    "role": "quadro",
    "goods": [],
    "thesisKey": null,
    "celex": null,
    "inForceFrom": "1973-04-12",
    "expiresOn": "2024-10-04",
    "origins": null,
    "cn": null,
    "channels": null,
    "kind": "framework",
    "statusCode": "verificata",
    "verifiedOn": "2026-12-08"
  },
  {
    "id": "it-dlgs-141-2024",
    "title": "D.Lgs. 141/2024 — Disposizioni nazionali complementari al codice doganale dell'Unione",
    "jurisdiction": "it",
    "topic": "Enforcement doganale nazionale",
    "reference": "D.Lgs. 26 settembre 2024, n. 141 (G.U. n. 232 del 3/10/2024)",
    "url": "https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legislativo:2024-09-26;141",
    "riskCategories": [
      "customsEnforcement"
    ],
    "chokepoints": [],
    "summary": "Disposizioni nazionali complementari al CDU (122 articoli nell'Allegato 1) e revisione del sistema sanzionatorio doganale e delle accise; abroga il TULD (DPR 43/1973) dal 4/10/2024.",
    "gap": "Riordina la disciplina nazionale e il SUDOCO, ma l'analisi dei rischi resta ancorata alle dichiarazioni doganali.",
    "customsImplication": "Base vigente dell'ordinamento doganale italiano complementare al CDU.",
    "status": "verificata (T, 8/12/2026)",
    "role": "quadro",
    "goods": [],
    "thesisKey": "dlgs_141_2024",
    "celex": null,
    "inForceFrom": "2024-10-04",
    "expiresOn": null,
    "origins": null,
    "cn": null,
    "channels": null,
    "kind": "framework",
    "statusCode": "verificata",
    "verifiedOn": "2026-12-08"
  },
  {
    "id": "it-golden-power-21-2012",
    "title": "D.L. 15 marzo 2012, n. 21 (conv. L. 11 maggio 2012, n. 56) — Golden Power",
    "jurisdiction": "it",
    "topic": "Sicurezza degli asset strategici nazionali (energia, materie prime, porti)",
    "reference": "D.L. 21/2012, G.U. n. 63/2012; L. 56/2012, G.U. n. 111/2012",
    "url": "https://www.gazzettaufficiale.it/eli/id/2012/03/15/012G0035/sg",
    "riskCategories": [
      "geopolitical",
      "energyPrices",
      "rareEarths"
    ],
    "chokepoints": [
      "Suez",
      "Hormuz"
    ],
    "summary": "Poteri speciali dello Stato su asset strategici (difesa, sicurezza nazionale, energia, trasporti, comunicazioni) per operazioni societarie di rilevanza strategica.",
    "gap": "L'esercizio dei poteri speciali richiede la notifica dell'operazione: il rischio non viene monitorato in via continuativa — nessun early-warning su minacce esterne (chokepoint, sanzioni, dipendenze) agli asset già vigilati.",
    "customsImplication": "Il monitoraggio doganale dei flussi verso gli asset golden-power (es. raffinerie, hub energetici) è un complemento preventivo naturale del golden power.",
    "status": "verificata (P, G.U. n. 63/2012 e L. 56/2012 vigente su Normattiva, 10/12/2026)",
    "role": "quadro",
    "goods": [],
    "thesisKey": null,
    "celex": null,
    "inForceFrom": "2012-03-15",
    "expiresOn": null,
    "origins": null,
    "cn": null,
    "channels": null,
    "kind": null,
    "statusCode": "verificata",
    "verifiedOn": "2026-12-10"
  },
  {
    "id": "it-dl-21-2022-energia",
    "title": "D.L. 21 marzo 2022, n. 21 (conv. L. 20 maggio 2022, n. 51) — Misure urgenti crisi Ucraina ed energia",
    "jurisdiction": "it",
    "topic": "Prezzo dell'energia e dipendenze",
    "reference": "D.L. 21/2022, G.U. n. 67/2022; L. 51/2022, G.U. n. 117/2022",
    "url": "https://www.normattiva.it/uri-res/N2Ls?urn:nir:stato:decreto.legge:2022-03-21;21",
    "riskCategories": [
      "energyPrices",
      "geopolitical"
    ],
    "chokepoints": [],
    "summary": "Pacchetto nazionale d'emergenza (riduzione accise carburanti, crediti d'imposta energia/gas, bonus sociali) adottato nel 2022 per fronteggiare gli effetti della crisi ucraina.",
    "gap": "Reazione ex-post allo shock con misure temporanee già concluse: nessun sistema di previsione delle pressioni sui prezzi o sugli approvvigionamenti da inneschi a monte.",
    "customsImplication": "Quadro emergenziale 2022 non attivo come modulatore strutturale: le aliquote accise e i benefici temporanei restano rilevanti solo nel contesto storico 2022.",
    "status": "verificata (misure emergenziali temporanee 2022 concluse su Normattiva, 10/12/2026)",
    "role": "quadro",
    "goods": [],
    "thesisKey": null,
    "celex": null,
    "inForceFrom": "2022-03-21",
    "expiresOn": null,
    "origins": null,
    "cn": null,
    "channels": null,
    "kind": null,
    "statusCode": "verificata",
    "verifiedOn": "2026-12-10"
  },
  {
    "id": "eu-climate-law-2021-1119",
    "title": "Regulation (EU) 2021/1119 — European Climate Law",
    "jurisdiction": "eu",
    "topic": "Rischio climatico e adattamento",
    "reference": "Reg. (UE) 2021/1119, OJ L 243",
    "url": "https://eur-lex.europa.eu/eli/reg/2021/1119/oj",
    "riskCategories": [
      "climate",
      "commodityPrices"
    ],
    "chokepoints": [
      "Panama",
      "Suez"
    ],
    "summary": "Neutralità climatica 2050, obiettivo -55% al 2030, obblighi di adattamento e di valutazione dei rischi climatici.",
    "gap": "Gli obblighi di adattamento non si traducono in un monitoraggio operativo dell'impatto degli estremi climatici sulle catene di approvvigionamento (es. siccità e restrizioni di pescaggio a Panama, eventi estremi sulle rotte).",
    "customsImplication": "Implicazioni per il controllo doganale indirette (rischio climatico sulle rotte).",
    "status": "verificata (P, 8/12/2026)",
    "role": "quadro",
    "goods": [],
    "thesisKey": null,
    "celex": "32021R1119",
    "inForceFrom": "2021-07-29",
    "expiresOn": null,
    "origins": null,
    "cn": null,
    "channels": null,
    "kind": "framework",
    "statusCode": "verificata",
    "verifiedOn": "2026-12-08"
  }
];
