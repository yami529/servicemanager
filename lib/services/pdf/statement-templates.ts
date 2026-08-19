/**
 * Statement PDF template registry
 *
 * Maps template ids to their human-readable label and generator function.
 */

import { generateStatementPDF, type StatementPDFOptions } from './statement-generator';
import { generateMozStatementPDF } from './statement-generator-moz';

export type StatementPdfTemplateId = "mal" | "moz";

export const STATEMENT_PDF_TEMPLATES: Record<StatementPdfTemplateId, {
    label: string;
    generate: (options: StatementPDFOptions) => Promise<Buffer>;
}> = {
    mal: { label: "MAL", generate: generateStatementPDF },
    moz: { label: "MOZ", generate: generateMozStatementPDF },
};

export const STATEMENT_PDF_TEMPLATE_IDS = Object.keys(
    STATEMENT_PDF_TEMPLATES
) as StatementPdfTemplateId[];
