// Scoring & Routing Engine
// Calculates complexity score and assigns migration lane

import { ROUTING_RULES } from "./knowledgeBase.js";

/**
 * Calculate complexity score for a parsed workflow
 * @param {object} features - Output from parseWfdexport()
 * @returns {object} Scoring result with breakdown
 */
export function calculateScore(features) {
	if (features.error) {
		return { totalScore: 0, complexity: "N/A", breakdown: [], error: true };
	}

	const breakdown = [];

	// Script count (1 point per script)
	const scriptPoints = features.scripts.count;
	breakdown.push({
		criterion: "Script count",
		value: features.scripts.count,
		points: scriptPoints,
	});

	// User tasks / statuses (2 points each)
	const statusPoints = features.dialogs.statusCount * 2;
	breakdown.push({
		criterion: "User tasks (status elements)",
		value: features.dialogs.statusCount,
		points: statusPoints,
	});

	// Decisions (2 points each)
	const decisionPoints = features.structure.decisionCount * 2;
	breakdown.push({
		criterion: "Decisions",
		value: features.structure.decisionCount,
		points: decisionPoints,
	});

	// Subworkflows (4 points each)
	const subwfPoints = features.structure.subworkflowCount * 4;
	breakdown.push({
		criterion: "Subworkflows",
		value: features.structure.subworkflowCount,
		points: subwfPoints,
	});

	// Transition density (floor(count/3))
	const transPoints = Math.floor(features.structure.transitionCount / 3);
	breakdown.push({
		criterion: "Transition density",
		value: features.structure.transitionCount,
		points: transPoints,
	});

	// File size factor
	let sizePoints = 0;
	if (features.fileSizeKB > 150) sizePoints = 8;
	else if (features.fileSizeKB > 80) sizePoints = 5;
	else if (features.fileSizeKB > 40) sizePoints = 3;
	breakdown.push({
		criterion: "File size",
		value: `${features.fileSizeKB} KB`,
		points: sizePoints,
	});

	// External integrations (1 point each)
	const integrationPoints = features.integrations.length;
	breakdown.push({
		criterion: "External integrations",
		value: features.integrations.length,
		points: integrationPoints,
	});

	const totalScore =
		scriptPoints +
		statusPoints +
		decisionPoints +
		subwfPoints +
		transPoints +
		sizePoints +
		integrationPoints;

	let complexity;
	if (totalScore >= 30) complexity = "High";
	else if (totalScore >= 15) complexity = "Medium";
	else complexity = "Low";

	return { totalScore, complexity, breakdown, error: false };
}

/**
 * Route a workflow to a migration lane based on features and score
 * @param {object} features - Parsed features
 * @param {object} scoring - Score result
 * @returns {object} Routing decision with justification
 */
export function routeToLane(features, scoring) {
	if (features.error || scoring.error) {
		return {
			lane: "Undecidable",
			confidence: 0,
			reasons: ["Datei konnte nicht geparst werden"],
			appliedRule: null,
		};
	}

	// Build feature flags for routing rules
	const flags = {
		hasDialogs: features.dialogs.hasDialogs,
		hasSubworkflows: features.structure.subworkflowCount > 0,
		hasProduction: features.integrations.includes("Produktion"),
		hasHTTPAPI: features.integrations.includes("HTTP/API"),
		hasCDSUpload: features.integrations.includes("CDS-Upload"),
		hasWatchedFolder:
			features.nonCloudMechanisms.includes("Watched Folder"),
		hasClientCommands:
			features.nonCloudMechanisms.includes("Client-Commands"),
		nonCloudMechanisms: features.nonCloudMechanisms,
		nonCloudMechanismCount: features.nonCloudMechanisms.length,
		integrations: features.integrations,
		externalIntegrationCount: features.integrations.filter(
			(i) => i !== "Transformation",
		).length,
	};

	// Apply routing rules in priority order
	for (const rule of ROUTING_RULES) {
		if (rule.condition(flags, scoring.totalScore)) {
			const reasons = buildReasons(flags, scoring, rule);
			const confidence = calculateConfidence(flags, scoring, rule);

			return {
				lane: rule.lane,
				confidence,
				reasons,
				appliedRule: rule.id,
				ruleDescription: rule.description,
			};
		}
	}

	// Should never reach here due to fallback rule
	return {
		lane: "Undecidable",
		confidence: 50,
		reasons: ["Keine Regel anwendbar"],
		appliedRule: null,
	};
}

/**
 * Build human-readable reasons for the routing decision
 */
function buildReasons(flags, scoring, rule) {
	const reasons = [];

	if (scoring.totalScore > 50)
		reasons.push(`Score ${scoring.totalScore} > 50`);
	else if (scoring.totalScore > 25)
		reasons.push(`Score ${scoring.totalScore} (Medium/High)`);
	else reasons.push(`Score ${scoring.totalScore} (Low)`);

	if (flags.hasSubworkflows) reasons.push("Subworkflows vorhanden");
	if (flags.hasProduction) reasons.push("Server-Produktion");
	if (flags.hasHTTPAPI) reasons.push("HTTP/API-Aufrufe");
	if (flags.hasCDSUpload) reasons.push("CDS-Upload");
	if (flags.hasWatchedFolder) reasons.push("Watched Folder");
	if (flags.hasClientCommands) reasons.push("Client-Commands");
	if (flags.hasDialogs && rule.lane === "Automatic")
		reasons.push("Keine Dialoge");
	if (!flags.hasDialogs && rule.lane !== "Automatic")
		reasons.push("Keine Dialoge");
	if (flags.nonCloudMechanismCount >= 3)
		reasons.push(
			`${flags.nonCloudMechanismCount} nicht-cloud-faehige Mechanismen`,
		);

	return reasons;
}

/**
 * Calculate confidence score (0-100) for the routing decision
 */
function calculateConfidence(flags, scoring, rule) {
	let confidence = 70; // Base confidence

	// Higher score extremes → higher confidence
	if (scoring.totalScore <= 5 && rule.lane === "Automatic") confidence += 20;
	if (scoring.totalScore > 80 && rule.lane === "Outsourced") confidence += 20;

	// Multiple confirming signals → higher confidence
	if (rule.lane === "Outsourced") {
		if (flags.hasSubworkflows) confidence += 5;
		if (flags.hasProduction) confidence += 5;
		if (flags.hasHTTPAPI) confidence += 5;
		if (scoring.totalScore > 60) confidence += 5;
	}

	if (rule.lane === "Automatic") {
		if (!flags.hasDialogs) confidence += 5;
		if (flags.nonCloudMechanismCount <= 1) confidence += 10;
		if (scoring.totalScore <= 5) confidence += 10;
	}

	if (rule.lane === "DIY") {
		if (!flags.hasHTTPAPI && !flags.hasSubworkflows) confidence += 10;
		if (scoring.totalScore <= 15) confidence += 5;
	}

	return Math.min(confidence, 98); // Never 100% - always human review possible
}

/**
 * Generate migration readiness percentage
 */
export function calculateMigrationReadiness(features) {
	if (features.error) return { percentage: 0, details: {} };

	const total = features.scripts.count;
	if (total === 0)
		return {
			percentage: 100,
			details: { message: "Keine Scripts - rein struktureller Workflow" },
		};

	const available = features.scripts.withCloudEquivalent;
	const planned = features.scripts.planned;
	const needsWork = features.scripts.needingWork;
	const unsupported = features.scripts.unsupported;

	// Weighted readiness: available = 100%, planned = 50%, needs-work = 25%, unsupported = 0%
	const readiness = Math.round(
		((available * 100 + planned * 50 + needsWork * 25) / (total * 100)) *
			100,
	);

	return {
		percentage: readiness,
		available,
		planned,
		needsWork,
		unsupported,
		total,
	};
}
