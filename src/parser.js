// WDFExport Parser & Feature Extractor
// Parses .wfdexport XML files and extracts migration-relevant features

import {
	SCRIPT_MAPPING,
	INTEGRATION_PATTERNS,
	NON_CLOUD_PATTERNS,
} from "./knowledgeBase.js";

/**
 * Parse a .wfdexport XML string and extract all features
 * @param {string} xmlString - Raw XML content of the .wfdexport file
 * @param {string} fileName - Original filename
 * @returns {object} Extracted features
 */
export function parseWfdexport(xmlString, fileName) {
	const parser = new DOMParser();
	const doc = parser.parseFromString(xmlString, "application/xml");

	// Check for parse errors
	const parseError = doc.querySelector("parsererror");
	if (parseError) {
		return { error: true, errorMessage: parseError.textContent, fileName };
	}

	return {
		error: false,
		fileName,
		fileSizeKB: Math.round((new Blob([xmlString]).size / 1024) * 10) / 10,
		workflow: extractWorkflowIdentification(doc),
		scripts: extractScripts(doc),
		dialogs: extractDialogs(doc),
		stpath: extractSTPath(doc, xmlString),
		structure: extractStructure(doc),
		integrations: detectIntegrations(doc, xmlString),
		nonCloudMechanisms: detectNonCloudMechanisms(doc, xmlString),
	};
}

// --- Workflow Identification ---

function extractWorkflowIdentification(doc) {
	const models = doc.querySelectorAll(
		"[*|name='workflow-model'], workflow-model",
	);
	const allModels = findByLocalName(doc, "workflow-model");

	const result = {
		name: "",
		displayNames: {},
		type: "Unknown",
		version: "",
		modelCount: allModels.length,
	};

	if (allModels.length > 0) {
		const model = allModels[0];
		result.name = model.getAttribute("name") || "";
		result.type = model.getAttribute("workflow-type") || "TopLevelWorkflow";
		result.version = model.getAttribute("name-affix") || "";
		result.displayNames = parseMultilingualString(
			model.getAttribute("display-name") || "",
		);
	}

	return result;
}

// --- Script Extraction ---

function extractScripts(doc) {
	const scripts = new Set();
	const scriptDetails = [];

	// Find all transfer-refs that reference scripts (top-level only, not parameters)
	const transferRefs = findByLocalName(doc, "transfer-ref");
	for (const ref of transferRefs) {
		const refId = ref.getAttribute("ref-id") || "";
		const match = refId.match(/^script:([^\\]+)$/);
		if (match) {
			scripts.add(match[1]);
		}
	}

	// Find simple-commands referencing scripts
	const simpleCommands = findByLocalName(doc, "workflow-simple-command");
	for (const cmd of simpleCommands) {
		const refId = cmd.getAttribute("ref-id") || "";
		const match = refId.match(/^script:([^\\]+)$/);
		if (match) {
			scripts.add(match[1]);
		}
	}

	// Build detailed script info
	for (const scriptName of scripts) {
		const mapping = SCRIPT_MAPPING[scriptName];
		scriptDetails.push({
			name: scriptName,
			status: mapping ? mapping.status : "unknown",
			cloudEquivalent: mapping ? mapping.cloudEquivalent : "Unknown",
			migrationComplexity: mapping
				? mapping.migrationComplexity
				: "Unknown",
			notes: mapping ? mapping.notes : null,
			link: mapping ? mapping.link : null,
		});
	}

	return {
		list: [...scripts],
		count: scripts.size,
		details: scriptDetails,
		withCloudEquivalent: scriptDetails.filter(
			(s) => s.status === "available",
		).length,
		needingWork: scriptDetails.filter((s) => s.status === "needs-work")
			.length,
		unsupported: scriptDetails.filter(
			(s) => s.status === "unsupported" || s.status === "deprecated",
		).length,
		planned: scriptDetails.filter((s) => s.status === "planned").length,
	};
}

// --- Dialog / User Task Detection ---

function extractDialogs(doc) {
	const statuses = findByLocalName(doc, "status");
	const fieldRefs = findByLocalName(doc, "field-refs");
	const fieldPages = findByLocalName(doc, "fieldpage-ref");

	return {
		hasDialogs: statuses.length > 0 || fieldRefs.length > 0,
		statusCount: statuses.length,
		fieldPageCount: fieldPages.length,
		details: statuses.map((s) => ({
			id: s.getAttribute("id"),
			name: s.getAttribute("name"),
			displayName: parseMultilingualString(
				s.getAttribute("display-name") || "",
			),
		})),
	};
}

// --- STPath Expression Extraction ---

function extractSTPath(doc, xmlString) {
	const expressions = [];

	// Decision patterns
	const decisions = findByLocalName(doc, "decision");
	for (const d of decisions) {
		const pattern = d.getAttribute("decision-pattern");
		if (pattern) {
			expressions.push({
				location: "decision-pattern",
				expression: pattern,
				element: d.getAttribute("name"),
			});
		}
	}

	// Visibility/enabled/skipped patterns
	const allElements = doc.querySelectorAll("*");
	for (const el of allElements) {
		for (const attr of [
			"is-visible-pattern",
			"is-enabled-pattern",
			"is-skipped-pattern",
		]) {
			const val = el.getAttribute(attr);
			if (val && val.trim()) {
				expressions.push({
					location: attr,
					expression: val,
					element: el.getAttribute("name") || el.getAttribute("id"),
				});
			}
		}
	}

	// Parameter expressions
	const paramValues = findByLocalName(doc, "workflow-script-parameter-value");
	for (const pv of paramValues) {
		if (pv.getAttribute("parameter-value-type") === "Expression") {
			const val = pv.getAttribute("value");
			if (val) {
				expressions.push({
					location: "parameter-expression",
					expression: val,
					element: pv.getAttribute("ref-id"),
				});
			}
		}
	}

	// Check for specific STPath function usage
	const hasCinfo = xmlString.includes("cinfo:");
	const hasSinfo = xmlString.includes("sinfo:");
	const hasDcm = xmlString.includes("dcm:");
	const hasOdGetstring = /od:getstring/i.test(xmlString);

	return {
		hasSTPath: expressions.length > 0 || hasCinfo || hasSinfo,
		expressionCount: expressions.length,
		expressions: expressions.slice(0, 20), // Limit for report
		functionUsage: {
			cinfo: hasCinfo,
			sinfo: hasSinfo,
			dcm: hasDcm,
			odGetstring: hasOdGetstring,
		},
	};
}

// --- Structure Extraction ---

function extractStructure(doc) {
	const transitions = findByLocalName(doc, "transition");
	const decisions = findByLocalName(doc, "decision");
	const autoTasks = findByLocalName(doc, "auto-task");
	const subworkflows = findByLocalName(doc, "subworkflow-ref");
	const fields = findByLocalName(doc, "field");
	const models = findByLocalName(doc, "workflow-model");

	// Workflow types
	const topLevel = models.filter(
		(m) => m.getAttribute("workflow-type") === "TopLevelWorkflow",
	).length;
	const subWf = models.filter(
		(m) => m.getAttribute("workflow-type") === "SubWorkflow",
	).length;
	const contextAction = models.filter(
		(m) => m.getAttribute("workflow-type") === "ContextAction",
	).length;

	return {
		transitionCount: transitions.length,
		decisionCount: decisions.length,
		autoTaskCount: autoTasks.length,
		subworkflowCount: subworkflows.length,
		fieldCount: fields.length,
		modelCount: models.length,
		workflowTypes: { topLevel, subWorkflow: subWf, contextAction },
		fields: fields
			.map((f) => ({
				name: f.getAttribute("name"),
				type: f.getAttribute("type"),
			}))
			.slice(0, 30), // Limit for report
	};
}

// --- Integration Detection ---

function detectIntegrations(doc, xmlString) {
	const scripts = extractScripts(doc).list;
	const integrations = [];

	for (const [key, pattern] of Object.entries(INTEGRATION_PATTERNS)) {
		if (pattern.scripts.some((s) => scripts.includes(s))) {
			integrations.push(pattern.label);
		}
	}

	// Check for config access patterns
	if (/od:getstring|ClientOptions|ServerOptions/i.test(xmlString)) {
		integrations.push("Konfigurationszugriff");
	}

	// Check for watched folder
	if (/watched.?folder|file.?watcher/i.test(xmlString)) {
		integrations.push("Watched Folder");
	}

	return [...new Set(integrations)];
}

// --- Non-Cloud Mechanism Detection ---

function detectNonCloudMechanisms(doc, xmlString) {
	const scripts = extractScripts(doc).list;
	const mechanisms = [];

	// Client-Commands
	if (
		scripts.some((s) =>
			NON_CLOUD_PATTERNS.clientCommands.scripts.includes(s),
		)
	) {
		mechanisms.push("Client-Commands");
	}

	// Client-Info
	if (xmlString.includes("cinfo:")) {
		mechanisms.push("Client-Info (cinfo:)");
	}

	// Server-Production
	if (
		scripts.some((s) =>
			NON_CLOUD_PATTERNS.serverProduction.scripts.includes(s),
		)
	) {
		mechanisms.push("Server-Produktion");
	}

	// Filesystem
	if (
		scripts.some((s) => NON_CLOUD_PATTERNS.filesystem.scripts.includes(s))
	) {
		mechanisms.push("Lokales Dateisystem");
	}

	// Watched Folder
	if (/watched.?folder|file.?watcher/i.test(xmlString)) {
		mechanisms.push("Watched Folder");
	}

	// Local config
	if (/od:getstring/i.test(xmlString)) {
		mechanisms.push("Lokale Konfiguration");
	}

	// Subworkflows
	const subworkflows = findByLocalName(doc, "subworkflow-ref");
	if (subworkflows.length > 0) {
		mechanisms.push("Subworkflows");
	}

	return mechanisms;
}

// --- Utility Functions ---

function findByLocalName(doc, localName) {
	// XPath with local-name() to handle namespace-prefixed elements
	const results = [];
	const xpathResult = doc.evaluate(
		`//*[local-name()='${localName}']`,
		doc,
		null,
		XPathResult.ORDERED_NODE_SNAPSHOT_TYPE,
		null,
	);
	for (let i = 0; i < xpathResult.snapshotLength; i++) {
		results.push(xpathResult.snapshotItem(i));
	}
	return results;
}

function parseMultilingualString(str) {
	if (!str) return {};
	const result = {};
	const matches = str.matchAll(/(de|en|fr|ja):(.+?)(?=(?:de|en|fr|ja):|$)/gs);
	for (const match of matches) {
		result[match[1]] = match[2].trim();
	}
	if (Object.keys(result).length === 0 && str.trim()) {
		result.default = str.trim();
	}
	return result;
}
