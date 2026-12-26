import { useParams } from "react-router-dom";
import InvoiceListPage from "./InvoiceListPage";

export default function InvoiceDetailsPage() {
    const { id } = useParams();
    return <InvoiceListPage initialInvoiceId={id} />;
}