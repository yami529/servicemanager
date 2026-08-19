import { getBillers } from "./actions";
import { BillersClientView } from "./client-view";

export const dynamic = "force-dynamic";

export default async function BillersPage() {
    const billers = await getBillers();
    return <BillersClientView billers={billers} />;
}
