export type PaymentMethod = "cash" | "instapay";

export type InstapayStatus =
  | "not_started"
  | "customer_reported_sent"
  | "captain_confirmed_received";

export interface ManualInstapayPayment {
  method: "instapay";
  amountEgp: number;
  status: InstapayStatus;
  customerReportedAt?: string;
  captainConfirmedAt?: string;
}

/** Customer can report a transfer, but cannot mark it as received. */
export function customerReportsInstapaySent(
  payment: ManualInstapayPayment,
  now = new Date().toISOString()
): ManualInstapayPayment {
  if (payment.status !== "not_started") {
    throw new Error("تم الإبلاغ عن التحويل بالفعل أو تم تأكيد الاستلام");
  }
  return {
    ...payment,
    status: "customer_reported_sent",
    customerReportedAt: now,
  };
}

/** Only a captain-side action should call this after checking their own account. */
export function captainConfirmsInstapayReceived(
  payment: ManualInstapayPayment,
  now = new Date().toISOString()
): ManualInstapayPayment {
  if (payment.status !== "customer_reported_sent") {
    throw new Error("لا يمكن تأكيد الاستلام قبل إبلاغ العميل بالتحويل");
  }
  return {
    ...payment,
    status: "captain_confirmed_received",
    captainConfirmedAt: now,
  };
}

export function isPaymentSettled(
  method: PaymentMethod,
  instapay?: ManualInstapayPayment
): boolean {
  if (method === "cash") return false;
  return instapay?.status === "captain_confirmed_received";
}
