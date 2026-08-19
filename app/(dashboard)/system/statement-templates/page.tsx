import { ConfigurationService } from "@/lib/services/configuration-service";
import { STATEMENT_PDF_TEMPLATES, type StatementPdfTemplateId } from "@/lib/services/pdf/statement-templates";
import { StatementTemplatesForm } from "./statement-templates-form";

export const dynamic = "force-dynamic";

export default async function StatementTemplatesPage() {
    const currentTemplate = await ConfigurationService.getStatementPdfTemplate();

    const templates = (Object.keys(STATEMENT_PDF_TEMPLATES) as StatementPdfTemplateId[]).map((id) => ({
        id,
        label: STATEMENT_PDF_TEMPLATES[id].label,
    }));

    return <StatementTemplatesForm templates={templates} currentTemplate={currentTemplate} />;
}
