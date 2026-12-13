# FORIRA payment rules

## Methods
- Cash: settled directly between customer and captain.
- InstaPay: customer transfers directly to the captain after the captain accepts the order.

## Manual InstaPay sequence
1. The accepted order exposes the captain's saved InstaPay alias/phone to the customer.
2. The customer sends the exact order amount using their own InstaPay app.
3. The customer taps "I sent the transfer". This is only a notification, not proof of payment.
4. The captain checks their own bank/InstaPay account and taps "Confirm received".
5. The order payment is marked received only after the captain confirmation.

## Important safeguards
- No receipt upload is required.
- No admin approval is part of this flow.
- A customer report must never mark payment as received.
- Store the customer report and captain confirmation timestamps with the order.
- Do not expose a captain's payment alias until that captain has accepted the order.
- If the captain says the transfer was not received, keep the payment pending and let customer and captain resolve it directly.
- The UI must clearly distinguish "customer says sent" from "captain confirmed received".

The current app contains the customer-side payment selection UI and a typed workflow helper. Actual cross-device updates require the backend and captain app integration; they are not live yet.
