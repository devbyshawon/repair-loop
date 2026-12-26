import { useParams } from "react-router-dom";
import InvoiceListPage from "./InvoiceListPage";

export default function InvoiceAdjustmentPage() {
    const { id } = useParams();
    return <InvoiceListPage initialInvoiceId={id} initialAdjustOpen />;
}