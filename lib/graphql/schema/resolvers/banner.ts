import { bannerService } from "@/lib/services/banner";
import { GraphQLError } from "graphql";

export const bannerResolvers = {
  Query: {
    appBanners: async (_: any, { context }: { context: string }) => {
      return await bannerService.getActiveBanners(context);
    },
  },
  Mutation: {
    uploadBanner: async (_: any, { file, context: bannerContext }: { file: Promise<any>; context: string }, context: any) => {
      const resolvedFile = await file;
      
      // Handle both standard File (Web API) and graphql-upload structures
      const mimetype = resolvedFile.mimetype || resolvedFile.type;
      const filename = resolvedFile.filename || resolvedFile.name;

      if (!mimetype) {
        throw new GraphQLError("Could not determine file type.");
      }

      if (!mimetype.startsWith("image/")) {
        throw new GraphQLError(
          `Only image files are allowed. Received: ${mimetype}`
        );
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

      return await bannerService.uploadBanner(buffer, filename, bannerContext);
    },

    deleteBanner: async (_: any, { id }: { id: string }, context: any) => {
      return await bannerService.deleteBanner(parseInt(id, 10));
    },
  },
};
