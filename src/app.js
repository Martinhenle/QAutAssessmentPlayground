// Main Application - Orchestrates UI, parsing, scoring, and report generation

import { parseWfdexport } from "./parser.js";
import {
	calculateScore,
	routeToLane,
	calculateMigrationReadiness,
} from "./scorer.js";

// --- State ---
let assessmentResults = [];

// --- UI Event Handlers ---

const uploadZone = document.getElementById("uploadZone");
const fileInput = document.getElementById("fileInput");
const progressBar = document.getElementById("progressBar");
const progressFill = document.getElementById("progressFill");
const resultsSection = document.getElementById("results");
const summaryCards = document.getElementById("summaryCards");
const resultsBody = document.getElementById("resultsBody");
const detailPanel = document.getElementById("detailPanel");

// File upload via click
uploadZone.addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", (e) => handleFiles(e.target.files));

// Drag and drop
uploadZone.addEventListener("dragover", (e) => {
	e.preventDefault();
	uploadZone.classList.add("dragover");
});

uploadZone.addEventListener("dragleave", () => {
	uploadZone.classList.remove("dragover");
});

uploadZone.addEventListener("drop", (e) => {
	e.preventDefault();
	uploadZone.classList.remove("dragover");
	handleFiles(e.dataTransfer.files);
});

// --- File Processing ---

async function handleFiles(files) {
	if (!files || files.length === 0) return;

	assessmentResults = [];
	progressBar.style.display = "block";
	progressFill.style.width = "0%";

	const fileArray = [...files].filter(
		(f) => f.name.endsWith(".wfdexport") || f.name.endsWith(".xml"),
	);

	if (fileArray.length === 0) {
		alert(
			"Keine .wfdexport-Dateien gefunden. Bitte .wfdexport-Dateien auswählen.",
		);
		progressBar.style.display = "none";
		return;
	}

	for (let i = 0; i < fileArray.length; i++) {
		const file = fileArray[i];
		const progress = Math.round(((i + 1) / fileArray.length) * 100);
		progressFill.style.width = `${progress}%`;

		try {
			const text = await file.text();
			const features = parseWfdexport(text, file.name);
			const scoring = calculateScore(features);
			const routing = routeToLane(features, scoring);
			const readiness = calculateMigrationReadiness(features);

			assessmentResults.push({
				fileName: file.name,
				features,
				scoring,
				routing,
				readiness,
				timestamp: new Date().toISOString(),
			});
		} catch (err) {
			assessmentResults.push({
				fileName: file.name,
				features: {
					error: true,
					errorMessage: err.message,
					fileName: file.name,
				},
				scoring: {
					totalScore: 0,
					complexity: "N/A",
					breakdown: [],
					error: true,
				},
				routing: {
					lane: "Undecidable",
					confidence: 0,
					reasons: ["Parse-Fehler: " + err.message],
					appliedRule: null,
				},
				readiness: { percentage: 0 },
				timestamp: new Date().toISOString(),
			});
		}
	}

	progressBar.style.display = "none";
	renderResults();
}

// --- Render Results ---

function renderResults() {
	resultsSection.style.display = "block";
	uploadZone.style.display = "none";
	renderSummaryCards();
	renderTable();
}

function renderSummaryCards() {
	const lanes = {
		Automatic: 0,
		DIY: 0,
		Assisted: 0,
		Outsourced: 0,
		Undecidable: 0,
	};
	for (const r of assessmentResults) {
		lanes[r.routing.lane] = (lanes[r.routing.lane] || 0) + 1;
	}

	const total = assessmentResults.length;
	summaryCards.innerHTML = `
    <div class="card automatic">
      <h3>Automatic</h3>
      <div class="value">${lanes.Automatic}</div>
      <div class="label">${Math.round((lanes.Automatic / total) * 100)}% – Sofort migrierbar</div>
    </div>
    <div class="card diy">
      <h3>DIY</h3>
      <div class="value">${lanes.DIY}</div>
      <div class="label">${Math.round((lanes.DIY / total) * 100)}% – Self-Service</div>
    </div>
    <div class="card assisted">
      <h3>Assisted</h3>
      <div class="value">${lanes.Assisted}</div>
      <div class="label">${Math.round((lanes.Assisted / total) * 100)}% – Mit Unterstützung</div>
    </div>
    <div class="card outsourced">
      <h3>Outsourced</h3>
      <div class="value">${lanes.Outsourced}</div>
      <div class="label">${Math.round((lanes.Outsourced / total) * 100)}% – Experten nötig</div>
    </div>
    <div class="card">
      <h3>Gesamt</h3>
      <div class="value">${total}</div>
      <div class="label">Workflows analysiert</div>
    </div>
  `;
}

function renderTable() {
	resultsBody.innerHTML = assessmentResults
		.map((r, i) => {
			const lane = r.routing.lane;
			const badgeClass = `badge-${lane.toLowerCase()}`;
			const scoreClass =
				r.scoring.complexity === "High"
					? "score-high"
					: r.scoring.complexity === "Medium"
						? "score-medium"
						: "score-low";
			const workflowName = r.features.error
				? `<em>(Parse Error)</em>`
				: r.features.workflow.displayNames.en ||
					r.features.workflow.displayNames.de ||
					r.features.workflow.name ||
					r.fileName;

			const scripts = r.features.error
				? "N/A"
				: r.features.scripts.list.slice(0, 3).join(", ") +
					(r.features.scripts.count > 3
						? ` (+${r.features.scripts.count - 3})`
						: "");
			const dialogs = r.features.error
				? "N/A"
				: r.features.dialogs.hasDialogs
					? "Ja"
					: "Nein";

			return `
      <tr onclick="showDetail(${i})" style="cursor:pointer">
        <td>${i + 1}</td>
        <td><strong>${workflowName}</strong><br><small style="color:var(--neutral)">${r.fileName}</small></td>
        <td><span class="score-bar ${scoreClass}"><span class="fill"></span></span>${r.scoring.totalScore}</td>
        <td><span class="badge ${badgeClass}">${lane}</span></td>
        <td><small>${scripts}</small></td>
        <td>${dialogs}</td>
        <td><small>${r.routing.reasons.slice(0, 2).join(", ")}</small></td>
      </tr>
    `;
		})
		.join("");
}

// --- Detail View ---

window.showDetail = function (index) {
	const r = assessmentResults[index];
	if (r.features.error) {
		detailPanel.innerHTML = `<h2>⚠️ Parse Error</h2><p>${r.features.errorMessage}</p>`;
		detailPanel.style.display = "block";
		return;
	}

	const scriptStatusHTML = r.features.scripts.details
		.map((s) => {
			const dotClass = `dot-${s.status}`;
			return `<div class="script-status"><span class="dot ${dotClass}"></span><strong>${s.name}</strong> → ${s.cloudEquivalent}${s.notes ? ` <small>(${s.notes})</small>` : ""}</div>`;
		})
		.join("");

	const scoringHTML = r.scoring.breakdown
		.map(
			(b) =>
				`<tr><td>${b.criterion}</td><td>${b.value}</td><td><strong>+${b.points}</strong></td></tr>`,
		)
		.join("");

	const nonCloudHTML =
		r.features.nonCloudMechanisms.length > 0
			? r.features.nonCloudMechanisms
					.map(
						(m) =>
							`<span class="badge badge-outsourced" style="margin:2px">${m}</span>`,
					)
					.join(" ")
			: '<span style="color:var(--success)">✓ Keine Blocker</span>';

	const integrationHTML =
		r.features.integrations.length > 0
			? r.features.integrations
					.map(
						(i) =>
							`<span class="badge badge-assisted" style="margin:2px">${i}</span>`,
					)
					.join(" ")
			: '<span style="color:var(--neutral)">Keine</span>';

	detailPanel.innerHTML = `
    <h2>${r.features.workflow.displayNames.en || r.features.workflow.name}</h2>
    <p><small>${r.fileName} • ${r.features.fileSizeKB} KB • Typ: ${r.features.workflow.type}</small></p>

    <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:16px;margin:16px 0">
      <div class="detail-section">
        <h4>Lane</h4>
        <span class="badge badge-${r.routing.lane.toLowerCase()}" style="font-size:1rem;padding:4px 12px">${r.routing.lane}</span>
        <p style="margin-top:8px;font-size:0.875rem">Konfidenz: ${r.routing.confidence}%</p>
        <p style="font-size:0.75rem;color:var(--neutral)">Regel: ${r.routing.ruleDescription || "N/A"}</p>
      </div>
      <div class="detail-section">
        <h4>Score</h4>
        <div style="font-size:2rem;font-weight:700">${r.scoring.totalScore}</div>
        <p style="font-size:0.875rem">${r.scoring.complexity} Complexity</p>
      </div>
      <div class="detail-section">
        <h4>Migration Readiness</h4>
        <div style="font-size:2rem;font-weight:700">${r.readiness.percentage}%</div>
        <p style="font-size:0.75rem">${r.readiness.available || 0}/${r.readiness.total || 0} Scripts verfügbar</p>
      </div>
    </div>

    <div class="detail-section">
      <h4>Routing-Begründung</h4>
      <ul style="padding-left:16px">${r.routing.reasons.map((reason) => `<li>${reason}</li>`).join("")}</ul>
    </div>

    <div class="detail-section">
      <h4>Nicht-cloud-fähige Mechanismen</h4>
      ${nonCloudHTML}
    </div>

    <div class="detail-section">
      <h4>Externe Integrationen</h4>
      ${integrationHTML}
    </div>

    <div class="detail-section">
      <h4>Score-Aufschlüsselung</h4>
      <table style="width:100%;font-size:0.875rem">
        <tr><th style="text-align:left">Kriterium</th><th>Wert</th><th>Punkte</th></tr>
        ${scoringHTML}
        <tr style="border-top:2px solid var(--border)"><td><strong>Gesamt</strong></td><td></td><td><strong>${r.scoring.totalScore}</strong></td></tr>
      </table>
    </div>

    <div class="detail-section">
      <h4>Script-Migration-Status (${r.features.scripts.count} Scripts)</h4>
      ${scriptStatusHTML || "<p>Keine Scripts</p>"}
    </div>

    <div class="detail-section">
      <h4>Workflow-Struktur</h4>
      <p>Transitionen: ${r.features.structure.transitionCount} • Entscheidungen: ${r.features.structure.decisionCount} • Auto-Tasks: ${r.features.structure.autoTaskCount} • Subworkflows: ${r.features.structure.subworkflowCount} • Felder: ${r.features.structure.fieldCount}</p>
    </div>
  `;

	detailPanel.style.display = "block";
	detailPanel.scrollIntoView({ behavior: "smooth" });
};

// --- Export Functions ---

window.exportJSON = function () {
	const report = {
		version: "1.0",
		generatedAt: new Date().toISOString(),
		tool: "ST4 Cloud Automation Assessment Tool",
		summary: {
			totalWorkflows: assessmentResults.length,
			lanes: countLanes(),
		},
		workflows: assessmentResults.map((r) => ({
			fileName: r.fileName,
			workflowName: r.features.error
				? "(Error)"
				: r.features.workflow.displayNames.en ||
					r.features.workflow.name,
			score: r.scoring.totalScore,
			complexity: r.scoring.complexity,
			lane: r.routing.lane,
			confidence: r.routing.confidence,
			reasons: r.routing.reasons,
			migrationReadiness: r.readiness.percentage,
			scripts: r.features.error ? [] : r.features.scripts.list,
			integrations: r.features.error ? [] : r.features.integrations,
			nonCloudMechanisms: r.features.error
				? []
				: r.features.nonCloudMechanisms,
		})),
	};

	downloadFile(
		JSON.stringify(report, null, 2),
		"assessment-report.json",
		"application/json",
	);
};

window.exportMarkdown = function () {
	const lanes = countLanes();
	let md = `# Workflow Assessment Report\n\n`;
	md += `Generiert: ${new Date().toISOString()}\n\n`;
	md += `## Zusammenfassung\n\n`;
	md += `| Lane | Anzahl | Anteil |\n|------|--------|--------|\n`;
	for (const [lane, count] of Object.entries(lanes)) {
		md += `| ${lane} | ${count} | ${Math.round((count / assessmentResults.length) * 100)}% |\n`;
	}
	md += `\n## Detail-Tabelle\n\n`;
	md += `| # | Workflow | Score | Lane | Konfidenz | Hauptgründe |\n|---|---|---|---|---|---|\n`;
	assessmentResults.forEach((r, i) => {
		const name = r.features.error
			? "(Error)"
			: r.features.workflow.displayNames.en ||
				r.features.workflow.name ||
				r.fileName;
		md += `| ${i + 1} | ${name} | ${r.scoring.totalScore} | **${r.routing.lane}** | ${r.routing.confidence}% | ${r.routing.reasons.slice(0, 2).join(", ")} |\n`;
	});

	downloadFile(md, "assessment-report.md", "text/markdown");
};

window.resetTool = function () {
	assessmentResults = [];
	resultsSection.style.display = "none";
	uploadZone.style.display = "block";
	detailPanel.style.display = "none";
	fileInput.value = "";
};

// --- Helpers ---

function countLanes() {
	const lanes = {
		Automatic: 0,
		DIY: 0,
		Assisted: 0,
		Outsourced: 0,
		Undecidable: 0,
	};
	for (const r of assessmentResults) lanes[r.routing.lane]++;
	return lanes;
}

function downloadFile(content, filename, mimeType) {
	const blob = new Blob([content], { type: mimeType });
	const url = URL.createObjectURL(blob);
	const a = document.createElement("a");
	a.href = url;
	a.download = filename;
	a.click();
	URL.revokeObjectURL(url);
}
