import { notFound } from "next/navigation";
import { getBillerWithEndpoints } from "./actions";
import { BillerDetailClientView } from "./client-view";

export const dynamic = "force-dynamic";

interface PageProps {
    params: Promise<{ id: string }>;
}

export default async function BillerDetailPage({ params }: PageProps) {
    const { id } = await params;
    const biller = await getBillerWithEndpoints(id);

    if (!biller) notFound();

    return <BillerDetailClientView biller={biller} />;
}
