/**
 * T10 audit — Migration-risk check after d8fc83aa
 * ("refactor(billers): remove legacy dispatcher cases, wire dynamic param/response
 * mapping in workflow editor").
 *
 * Background:
 *   `ValidationServiceDispatcher.handleBillerService()`
 *   (lib/services/workflow/validation-service-dispatcher.ts) is reached whenever a
 *   `WorkflowStep` of type VALIDATION has `config.serviceId === "billers"`. Since
 *   d8fc83aa it HARD-REQUIRES `params.endpointId` (no fallback) and routes exclusively
 *   through `billerService.executeById(endpointId, params)`. `params.endpointId` is
 *   populated at runtime from `config.parameterMapping.endpointId`
 *   (see `WorkflowExecutor.handleServerValidationStep`, which builds `resolvedParams`
 *   only from `Object.entries(config.parameterMapping)`).
 *
 *   Any VALIDATION+"billers" step whose `config.parameterMapping.endpointId` is
 *   missing/empty was silently broken by that commit — before it, the same step would
 *   have fallen through to the old `billerType`+hardcoded-methodId switch
 *   (water_lookup/masm_lookup/account_lookup/invoice_lookup).
 *
 *   BILL_TRANSACTION steps are a *separate* code path
 *   (`WorkflowExecutor.handleDirectBillerTransaction`) that reads `config.endpointId`
 *   directly and, importantly, still has a working fallback:
 *   `billerService.processPayment(billerType, ...)` when `endpointId` is falsy. That
 *   method is still DB-driven (`dynamicCall(billerType, BillerEndpointType.PAYMENT, ...)`)
 *   and was NOT deleted by d8fc83aa, so a missing `config.endpointId` on a
 *   BILL_TRANSACTION step is lower risk (different, working route) — flagged
 *   separately here for completeness, not as a hard break.
 *
 *   `triggerConfig` was also checked per the task brief: it drives `makeAPICall()`,
 *   which does a plain outbound `fetch()` to `step.triggerEndpoint` — an unrelated
 *   execution path that never touches `billerService`/`endpointId` at all. It is
 *   queried below for completeness but is not expected to ever carry `endpointId`.
 *
 * Usage:
 *   npx tsx scripts/audit-workflow-step-endpoints.ts
 */

import { prisma } from "../lib/db/prisma";

type Finding = {
    stepId: string;
    workflowId: string;
    workflowName: string;
    order: number;
    label: string;
    type: string;
    serviceId?: string;
    methodId?: string;
    billerType?: string;
    configEndpointId?: string | null;
    parameterMappingEndpointId?: string | null;
    risk: "HARD_BROKEN" | "DEGRADED_FALLBACK" | "INFO";
    reason: string;
};

function isBlank(v: unknown): boolean {
    return v === undefined || v === null || (typeof v === "string" && v.trim() === "");
}

async function main() {
    console.log("--- T10 audit: WorkflowStep endpointId coverage after d8fc83aa ---\n");

    // Biller-related step types per the dispatch()/execution code paths:
    //  - VALIDATION steps route through ValidationServiceDispatcher when
    //    config.serviceId === "billers" (handleBillerService — hard requires endpointId).
    //  - BILL_TRANSACTION steps route through handleDirectBillerTransaction, which reads
    //    config.endpointId directly but still has a working billerType-based fallback.
    const steps = await prisma.workflowStep.findMany({
        where: {
            type: { in: ["VALIDATION", "BILL_TRANSACTION"] },
        },
        orderBy: [{ workflowId: "asc" }, { order: "asc" }],
    });

    console.log(`Fetched ${steps.length} VALIDATION/BILL_TRANSACTION WorkflowStep rows.\n`);

    if (steps.length === 0) {
        console.log("No biller-related workflow steps found. Nothing to audit.");
        await prisma.$disconnect();
        return;
    }

    const workflowIds = Array.from(new Set(steps.map((s) => s.workflowId)));
    const workflows = await prisma.workflow.findMany({
        where: { id: { in: workflowIds } },
        select: { id: true, name: true, isActive: true },
    });
    const workflowById = new Map(workflows.map((w) => [w.id, w]));

    const findings: Finding[] = [];
    let triggerConfigWithEndpointId = 0;

    for (const step of steps) {
        const config = (step.config as any) || {};
        const workflow = workflowById.get(step.workflowId);
        const workflowName = workflow?.name ?? "(unknown workflow)";

        // Sanity-check triggerConfig too, per the task brief, even though this
        // execution path (makeAPICall -> fetch(step.triggerEndpoint)) never consults
        // billerService/endpointId. Purely informational.
        const triggerConfig = (step.triggerConfig as any) || {};
        if (!isBlank(triggerConfig.endpointId)) {
            triggerConfigWithEndpointId++;
        }

        if (step.type === "VALIDATION") {
            const serviceId = config.serviceId;
            const methodId = config.methodId;
            if (serviceId !== "billers") {
                continue; // not a biller-dispatch VALIDATION step, out of scope
            }

            const parameterMapping = config.parameterMapping || {};
            const mappedEndpointId = parameterMapping.endpointId;
            const configEndpointId = config.endpointId;

            if (isBlank(mappedEndpointId)) {
                findings.push({
                    stepId: step.id,
                    workflowId: step.workflowId,
                    workflowName,
                    order: step.order,
                    label: step.label,
                    type: step.type,
                    serviceId,
                    methodId,
                    configEndpointId: configEndpointId ?? null,
                    parameterMappingEndpointId: mappedEndpointId ?? null,
                    risk: "HARD_BROKEN",
                    reason:
                        "VALIDATION step with serviceId=\"billers\" has no " +
                        "config.parameterMapping.endpointId — this is exactly what " +
                        "ValidationServiceDispatcher.handleBillerService() requires post-d8fc83aa, " +
                        "with no fallback. This step will fail every execution with " +
                        "\"No biller endpoint configured for method: " + methodId + "\".",
                });
            }
        } else if (step.type === "BILL_TRANSACTION") {
            const billerType = config.billerType;
            const configEndpointId = config.endpointId;

            if (isBlank(configEndpointId)) {
                findings.push({
                    stepId: step.id,
                    workflowId: step.workflowId,
                    workflowName,
                    order: step.order,
                    label: step.label,
                    type: step.type,
                    billerType,
                    configEndpointId: null,
                    parameterMappingEndpointId: null,
                    risk: "DEGRADED_FALLBACK",
                    reason:
                        "BILL_TRANSACTION step has no config.endpointId. This still works " +
                        "today via billerService.processPayment(billerType, ...) (DB-driven, " +
                        "not deleted by d8fc83aa) unless billerType is AIRTEL_AIRTIME/TNM_AIRTIME " +
                        "(those route through handleAirtimeTransaction instead). Lower risk than " +
                        "the VALIDATION case, but should still be backfilled with an explicit " +
                        "endpointId to match the new admin-editor pattern and avoid relying on " +
                        "billerType-based inference long-term.",
                });
            }
        }
    }

    const hardBroken = findings.filter((f) => f.risk === "HARD_BROKEN");
    const degraded = findings.filter((f) => f.risk === "DEGRADED_FALLBACK");

    console.log(`=== HARD_BROKEN (VALIDATION + serviceId=billers, no endpointId): ${hardBroken.length} ===`);
    for (const f of hardBroken) {
        const workflow = workflowById.get(f.workflowId);
        console.log(
            `  - stepId=${f.stepId} workflowId=${f.workflowId} workflow="${f.workflowName}" ` +
            `(active=${workflow?.isActive}) order=${f.order} label="${f.label}" methodId=${f.methodId}`
        );
    }

    console.log(`\n=== DEGRADED_FALLBACK (BILL_TRANSACTION, no endpointId): ${degraded.length} ===`);
    for (const f of degraded) {
        const workflow = workflowById.get(f.workflowId);
        console.log(
            `  - stepId=${f.stepId} workflowId=${f.workflowId} workflow="${f.workflowName}" ` +
            `(active=${workflow?.isActive}) order=${f.order} label="${f.label}" billerType=${f.billerType}`
        );
    }

    console.log(`\n=== triggerConfig.endpointId present (informational, unexpected path): ${triggerConfigWithEndpointId} ===`);

    console.log("\n--- Summary ---");
    console.log(`Total VALIDATION/BILL_TRANSACTION steps scanned: ${steps.length}`);
    console.log(`HARD_BROKEN (will fail every run): ${hardBroken.length}`);
    console.log(`DEGRADED_FALLBACK (works via legacy billerType routing, but should be backfilled): ${degraded.length}`);

    await prisma.$disconnect();

    // Machine-readable summary for CI / follow-up tooling.
    console.log("\n--- JSON ---");
    console.log(
        JSON.stringify(
            {
                scannedCount: steps.length,
                hardBrokenCount: hardBroken.length,
                degradedCount: degraded.length,
                hardBroken,
                degraded,
            },
            null,
            2
        )
    );
}

main().catch((e) => {
    console.error(e);
    process.exit(1);
});
