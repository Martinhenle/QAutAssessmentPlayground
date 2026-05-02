# WDFExport Assessment Tool

Browser-basiertes Tool zur automatischen Analyse und Routing-Bewertung von ST4 Automation Workflow-Exporten (.wfdexport).-

## Architektur-Übersicht

```
┌─────────────────────────────────────────────────────────────┐
│                    Browser (Client-Only)                      │
├─────────────────────────────────────────────────────────────┤
│                                                              │
│  ┌──────────┐   ┌──────────────┐   ┌───────────────────┐   │
│  │  UI Layer │──→│ Analysis     │──→│ Report Generator  │   │
│  │           │   │ Engine       │   │                   │   │
│  │ • Upload  │   │              │   │ • HTML Report     │   │
│  │ • Config  │   │ • XML Parser │   │ • JSON Export     │   │
│  │ • Preview │   │ • Feature    │   │ • PDF (print)     │   │
│  │           │   │   Extractor  │   │ • Markdown        │   │
│  └──────────┘   │ • Scorer     │   └───────────────────┘   │
│                  │ • Router     │                            │
│                  └──────┬───────┘                            │
│                         │                                    │
│                  ┌──────┴───────┐                            │
│                  │ Knowledge    │                            │
│                  │ Base         │                            │
│                  │              │                            │
│                  │ • Script Map │                            │
│                  │ • Routing    │                            │
│                  │   Rules      │                            │
│                  │ • Pattern DB │                            │
│                  └──────────────┘                            │
│                                                              │
└─────────────────────────────────────────────────────────────┘
```

### Komponenten

| Komponente            | Verantwortlichkeit                                      |
| --------------------- | ------------------------------------------------------- |
| **UI Layer**          | Datei-Upload, Konfiguration, Ergebnis-Darstellung       |
| **XML Parser**        | Parst .wfdexport XML, extrahiert Struktur-Elemente      |
| **Feature Extractor** | Identifiziert Scripts, Dialoge, Integrationen, STPath   |
| **Scorer**            | Berechnet Komplexitäts-Score nach definiertem Modell    |
| **Router**            | Weist Lane zu basierend auf Score + Kriterien           |
| **Knowledge Base**    | Script-Mapping, Routing-Regeln, Migrations-Empfehlungen |
| **Report Generator**  | Erzeugt strukturierten Assessment-Report                |

### Datenfluss

1. User lädt .wfdexport-Datei(en) hoch
2. XML Parser extrahiert DOM-Struktur
3. Feature Extractor identifiziert migrations-relevante Merkmale
4. Scorer berechnet gewichteten Komplexitäts-Score
5. Router wendet Entscheidungsmatrix an → Lane-Zuweisung
6. Report Generator erzeugt nachvollziehbaren Report mit Begründungen

---

## Routing-Algorithmus (Pseudo-Code)

```
FUNCTION assessWorkflow(wfdexport):
    features = extractFeatures(wfdexport)
    score = calculateScore(features)
    lane = routeToLane(features, score)
    report = generateReport(features, score, lane)
    RETURN report

FUNCTION extractFeatures(xml):
    RETURN {
        scripts: findAllScripts(xml),
        dialogs: hasUserTasks(xml),
        decisions: countDecisions(xml),
        subworkflows: findSubworkflows(xml),
        transitions: countTransitions(xml),
        fields: extractFields(xml),
        stpathExpressions: findSTPathUsage(xml),
        externalIntegrations: detectIntegrations(xml),
        nonCloudMechanisms: detectNonCloudMechanisms(xml),
        fileSize: xml.byteLength,
        workflowType: getWorkflowType(xml),
        multilingualLabels: hasMultilingualNames(xml)
    }

FUNCTION calculateScore(features):
    score = 0
    score += features.scripts.length                    // 1 per script
    score += features.decisions * 2                     // decisions add complexity
    score += features.subworkflows.length * 4           // subworkflows are costly
    score += countUserTasks(features) * 2               // user tasks need forms
    score += floor(features.transitions / 3)            // transition density
    score += features.externalIntegrations.length       // each integration adds risk
    IF features.fileSize > 150KB: score += 8
    ELIF features.fileSize > 80KB: score += 5
    ELIF features.fileSize > 40KB: score += 3
    RETURN score

FUNCTION routeToLane(features, score):
    // Rule 1: Outsourced - High complexity combinations
    IF score > 50
       AND (hasSubworkflows OR hasProduction)
       AND (hasHTTPAPI OR hasCDSUpload):
        RETURN "Outsourced"

    // Rule 2: Outsourced - Very high score alone
    IF score > 50 AND hasMultipleNonCloudMechanisms(>=3):
        RETURN "Outsourced"

    // Rule 3: Assisted - External integrations present
    IF hasHTTPAPI OR hasCDSUpload OR hasWatchedFolder:
        RETURN "Assisted"

    // Rule 4: Assisted - Medium/High with complex patterns
    IF score >= 25 AND (hasSubworkflows OR hasProduction):
        RETURN "Assisted"

    // Rule 5: Assisted - Client-Commands + external services
    IF hasClientCommands AND hasExternalServices:
        RETURN "Assisted"

    // Rule 6: Automatic - Simplest workflows
    IF score <= 12
       AND NOT hasDialogs
       AND NOT hasExternalIntegrations (except Transformation)
       AND nonCloudMechanisms <= ["cinfo:"] OR empty:
        RETURN "Automatic"

    // Rule 7: DIY - Everything else (known patterns, manageable)
    RETURN "DIY"
```

---

## Report-Schema

```json
{
  "version": "1.0",
  "metadata": {
    "toolVersion": "1.0.0",
    "timestamp": "2026-05-01T14:30:00Z",
    "fileName": "example-publishing.wfdexport",
    "fileSizeKB": 113.6,
    "fileHash": "sha256:abc123..."
  },
  "workflowIdentification": {
    "name": "Server-side production",
    "displayName": { "de": "...", "en": "Server-side production" },
    "type": "TopLevelWorkflow",
    "version": "2021 SP2 v1"
  },
  "featureExtraction": {
    "scripts": [
      {
        "name": "DM.ProduceDocument",
        "usage": "Server",
        "occurrences": 2
      },
      { "name": "WF.SendMail", "usage": "Server", "occurrences": 1 }
    ],
    "scriptCount": 8,
    "hasDialogs": true,
    "dialogCount": 3,
    "hasSTPath": true,
    "stpathExpressions": [
      {
        "location": "decision-pattern",
        "expression": "field::*[@name='Status']/@value = 'approved'"
      },
      {
        "location": "is-visible-pattern",
        "expression": "node()[class::TextNode]"
      }
    ],
    "decisions": 2,
    "subworkflows": [],
    "transitions": 15,
    "fields": [
      { "name": "DocumentNodes", "type": "LinkedNodes" },
      { "name": "Status", "type": "Selection" }
    ],
    "externalIntegrations": ["E-Mail", "Produktion"],
    "nonCloudMechanisms": [
      "Client-Commands",
      "Client-Info (cinfo:)",
      "Server-Produktion"
    ]
  },
  "scoring": {
    "totalScore": 52,
    "breakdown": [
      { "criterion": "Script count", "value": 8, "points": 8 },
      { "criterion": "User tasks", "value": 3, "points": 6 },
      { "criterion": "Decisions", "value": 2, "points": 4 },
      { "criterion": "Transitions (density)", "value": 15, "points": 5 },
      { "criterion": "File size > 80KB", "value": true, "points": 5 },
      { "criterion": "External integrations", "value": 2, "points": 2 }
    ],
    "complexity": "High"
  },
  "routing": {
    "lane": "Outsourced",
    "confidence": 92,
    "primaryReasons": [
      "Score > 50 (52)",
      "Server-Produktion vorhanden",
      "Client-Commands vorhanden",
      "Kombination aus Produktion + E-Mail + Dialoge"
    ],
    "appliedRule": "Rule 2: Score > 50 AND multiple non-cloud mechanisms (3)"
  },
  "migrationAnalysis": {
    "scriptMigrationStatus": [
      {
        "script": "DM.ProduceDocument",
        "status": "available",
        "cloudEquivalent": "GraphQL Mutation (Production Services)",
        "notes": "Should work => Depends on Franz / No difference anymore between client and serverside"
      },
      {
        "script": "WF.SendMail",
        "status": "available",
        "cloudEquivalent": "Mail Connector in Camunda",
        "notes": "https://docs.camunda.io/docs/components/connectors/out-of-the-box-connectors/email/"
      },
      {
        "script": "DMC.OutputMessage",
        "status": "deprecated",
        "cloudEquivalent": "Camunda Notifications",
        "notes": "From a user perspective: Do we need this anymore?"
      }
    ],
    "migrationReadiness": {
      "scriptsWithCloudEquivalent": 6,
      "scriptsNeedingWork": 1,
      "scriptsUnsupported": 1,
      "overallReadiness": "75%"
    }
  },
  "recommendations": [
    {
      "priority": 1,
      "action": "Produktions-Integration klären",
      "detail": "DM.ProduceDocument → GraphQL Mutation. Async-Pattern (Polling/Webhook) mit Team Server abstimmen."
    },
    {
      "priority": 2,
      "action": "Client-Commands ersetzen",
      "detail": "DMC.OutputMessage → Camunda Notifications. Kein Client-Kontext mehr verfügbar."
    },
    {
      "priority": 3,
      "action": "Workflow-Redesign empfohlen",
      "detail": "Score 52 → Vollständiges Redesign statt 1:1-Migration. Business-Logik extrahieren."
    }
  ],
  "summary": "Workflow 'Server-side production' (Score: 52, High) wird der Lane 'Outsourced' zugewiesen. 6 von 8 Scripts haben Cloud-Äquivalente. Hauptblocker: Server-Produktion (async-Pattern nötig) und Client-Commands (kein Client-Kontext in Cloud). Empfehlung: Redesign durch IT-/Automatisierungsexperten."
}
```

---

## Implementierungs-Checkliste

- [ ] **Phase 1: Setup**
  - [ ] Projekt-Struktur erstellen (HTML, CSS, JS Module)
  - [ ] Build-Tool optional (funktioniert auch ohne)
  - [ ] Test-Framework einrichten (Vitest oder plain assertions)

- [ ] **Phase 2: Knowledge Base**
  - [ ] Script-Mapping-Daten aus CSV importieren
  - [ ] Routing-Regeln formalisieren
  - [ ] Pattern-Datenbank aufbauen

- [ ] **Phase 3: Parser**
  - [ ] XML-Parser für .wfdexport implementieren
  - [ ] Feature-Extraktion (Scripts, Dialoge, STPath, etc.)
  - [ ] Edge-Cases testen (leere Dateien, ungültiges XML, sehr große Dateien)

- [ ] **Phase 4: Scoring & Routing**
  - [ ] Score-Berechnung implementieren
  - [ ] Routing-Entscheidungsbaum implementieren
  - [ ] Confidence-Berechnung
  - [ ] Unit-Tests für alle Routing-Regeln

- [ ] **Phase 5: UI**
  - [ ] Upload-Komponente (Drag & Drop + File Picker)
  - [ ] Fortschrittsanzeige bei Batch-Analyse
  - [ ] Report-Darstellung (Accordion/Tabs)
  - [ ] Batch-Übersicht (Tabelle aller Workflows)

- [ ] **Phase 6: Report-Export**
  - [ ] JSON-Export
  - [ ] HTML-Report (druckbar als PDF)
  - [ ] Markdown-Export
  - [ ] Batch-CSV-Export

- [ ] **Phase 7: Testing & Validation**
  - [ ] Gegen bekannte Workflows validieren (42 Legacy-Workflows)
  - [ ] Ergebnisse mit manuellem Assessment vergleichen
  - [ ] Performance-Test (große Dateien, viele Dateien)

- [ ] **Phase 8: Deployment**
  - [ ] Static Hosting (GitHub Pages, S3, oder intern)
  - [ ] Keine Server-Komponente nötig
  - [ ] Dokumentation fertigstellen

---

## Deployment fuer Chef-Tests

Das Tool ist eine reine Static Web App (HTML/CSS/JS). Es gibt keinen Backend-Service und keine Datenbank.

### Empfohlener Weg (intern, stabil): IIS Static Site

1. Inhalt von AssessmentTool auf einen internen Windows-Server kopieren (z. B. nach C:\inetpub\st4-assessment).
2. In IIS eine neue Website anlegen:
   - Physical Path: C:\inetpub\st4-assessment
   - Binding: HTTPS, interner Hostname (z. B. st4-assessment.intra)
3. Optional Zugriff mit Windows Authentication absichern.
4. URL intern teilen und mit einigen Beispiel-.wfdexport-Dateien testen.

Hinweise:

- Kein Build-Schritt erforderlich.
- Die Analyse passiert vollstaendig im Browser; Dateien werden nicht hochgeladen.

### Schnellster Weg (Pilot in 5 Minuten): Static File Server lokal

Falls nur ein kurzfristiger Demo-Link benoetigt wird, kann der Ordner auch ueber einen lokalen Static Server bereitgestellt werden (z. B. auf einem Demo-Rechner) und dann per interner URL/Port geteilt werden.

### Cloud-Alternative (falls erlaubt): GitHub Pages / Azure Static Web Apps / S3

Funktioniert ebenfalls direkt, da nur statische Dateien ausgeliefert werden. Vorher Datenschutz- und Netzwerkvorgaben pruefen, da Workflows sensible Informationen enthalten koennen.

### SharePoint-Option (wenn bereits M365 etabliert ist)

Ja, das Tool kann auch ueber SharePoint bereitgestellt werden.

Schneller Pilot (intern oder mit Gastzugriff):

1. Neues Team-/Communication-Site anlegen (z. B. "Workflow Assessment").
2. Ordner `AssessmentTool` in `Site Assets` hochladen (inkl. `index.html` und `src/*`).
3. Link auf `index.html` teilen oder auf einer SharePoint-Seite per Link/Webpart einbinden.
4. Berechtigungen ueber SharePoint-Gruppen steuern (Lesen fuer Testgruppe).

Wichtige Hinweise:

- Das Tool bleibt clientseitig: Dateien werden im Browser analysiert.
- Externe Kunden erhalten Zugriff ueber Entra B2B/Gastkonten (kein klassischer "anonymer Public Link" in den meisten Tenant-Policies).
- Fuer viele externe Kunden ist die User/Journey in SharePoint oft aufwendiger als bei einer dedizierten Web-Domain.

Empfehlung zur Einordnung:

- SharePoint: sehr gut fuer schnelle interne/extranet Tests mit bestehender M365-Identitaet.
- Azure Static Web Apps + eigene Domain: besser fuer sauberen, skalierbaren Kundenzugriff aus dem Web.

### Kunden-Zugriff aus dem Web (empfohlen)

Wenn externe Kunden zugreifen sollen, ist ein internetfaehiges Static-Hosting mit Domain + TLS + Zugriffsschutz sinnvoll.

Empfohlenes Setup:

1. Hosting: Azure Static Web Apps (oder S3 + CloudFront als Alternative)
2. Domain: assessment.eure-domain.tld
3. TLS: Managed Certificate erzwingen (HTTPS only)
4. Zugriffsschutz:
   - Option A: Public read-only (niedrige Huerde, nur fuer unkritische Nutzung)
   - Option B: Login pro Kunde (Entra External ID/B2C oder Identity Provider via OIDC)
5. Edge-Schutz: WAF/Rate Limiting (z. B. Azure Front Door WAF)

Warum das gut passt:

- Kein Backend noetig, daher niedrige Betriebskosten.
- Dateien bleiben lokal im Browser des Kunden (kein Upload ins Backend).
- Einfache Versionierung und Rollback ueber Git-basierte Deployments.

### Minimaler Go-Live Plan fuer Kunden

1. Staging-URL aufsetzen (z. B. staging-assessment.eure-domain.tld)
2. Smoke-Test mit 3-5 echten Kundendateien in Edge/Chrome
3. Security-Checks: HTTPS only, CSP Header, X-Content-Type-Options
4. Produktive Domain live schalten
5. Kurze Nutzungsseite bereitstellen (Datenschutz-Hinweis + bekannte Limits)

### Abnahme-Checkliste vor Freigabe

1. Laden von mehreren .wfdexport-Dateien funktioniert.
2. JSON- und Markdown-Export funktionieren.
3. Druckansicht (PDF) ist lesbar.
4. Browser-Test in Edge und Chrome.
5. Link ist fuer die Zielgruppe erreichbar (VPN/AD/Firewall).
