import { privacyService } from "@/lib/services/privacy";
import { GraphQLError } from "graphql";

export const privacyResolvers = {
    Query: {
        privacyPolicies: async () => {
            return await privacyService.listPrivacy();
        },
        latestPrivacyPolicy: async () => {
            const policies = await privacyService.listPrivacy();
            return policies.find(p => p.isPublished) || null;
        },
    },
    Mutation: {
        uploadPrivacyPolicy: async (_: any, { file }: { file: Promise<any> }, context: any) => {
            const session = context.user;
            const resolvedFile = await file;
            
            // Handle both standard File (Web API) and graphql-upload structures
            const mimetype = resolvedFile.mimetype || resolvedFile.type;
            const filename = resolvedFile.filename || resolvedFile.name;

            if (!mimetype) {
                throw new GraphQLError("Could not determine file type.");
            }

            if (mimetype !== "application/pdf") {
                throw new GraphQLError(`Only PDF files are allowed. Received: ${mimetype}`);
            }

            let buffer: Buffer;
            
            if (typeof resolvedFile.createReadStream === "function") {
                const stream = resolvedFile.createReadStream();
                const chunks: Uint8Array[] = [];
                for await (const chunk of stream) {
                    chunks.push(chunk);
                }
                buffer = Buffer.concat(chunks);
            } else if (typeof resolvedFile.arrayBuffer === "function") {
                buffer = Buffer.from(await resolvedFile.arrayBuffer());
            } else {
                throw new GraphQLError("Unsupported file upload format.");
            }

            return await privacyService.uploadPrivacy(buffer, filename, {
                name: session.name || "Admin",
                email: session.email || "admin@fdh.co.mw"
            });
        },

        publishPrivacyPolicy: async (_: any, { id }: { id: string }) => {
            return await privacyService.publishPrivacy(id);
        },
    },
};
