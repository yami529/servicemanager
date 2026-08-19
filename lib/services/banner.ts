import { BUCKETS, uploadFile } from "@/lib/storage/minio";
import { prisma } from "@/lib/db/prisma";

export interface AppBannerDto {
  id: string;
  url: string;
  context: string;
  sortOrder: number;
  createdAt: string;
}

class BannerService {
  async uploadBanner(buffer: Buffer, filename: string, context: string): Promise<AppBannerDto> {
    const now = new Date();
    const uniqueFilename = `${now.getTime()}-${filename}`;

    const result = await uploadFile(BUCKETS.BANNERS, uniqueFilename, buffer);

    const banner = await prisma.appBanner.create({
      data: { filename: uniqueFilename, url: result.url, context: context as any },
    });

    return {
      id: banner.id.toString(),
      url: banner.url,
      context: banner.context,
      sortOrder: banner.sortOrder,
      createdAt: banner.createdAt.toISOString(),
    };
  }

  async getActiveBanners(context: string): Promise<AppBannerDto[]> {
    const banners = await prisma.appBanner.findMany({
      where: { isActive: true, context: context as any },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    });

    return banners.map((b) => ({
      id: b.id.toString(),
      url: `/api/files/banners/${b.filename}`,
      context: b.context,
      sortOrder: b.sortOrder,
      createdAt: b.createdAt.toISOString(),
    }));
  }

  async deleteBanner(id: number): Promise<boolean> {
    await prisma.appBanner.update({
      where: { id },
      data: { isActive: false },
    });
    return true;
  }
}

export const bannerService = new BannerService();
