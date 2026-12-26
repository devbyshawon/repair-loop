import { useParams } from "react-router-dom";
import PaymentHistoryPage from "./PaymentHistoryPage";

export default function PaymentDetailsPage() {
    const { id } = useParams();
    return <PaymentHistoryPage initialPaymentId={id} />;
}