export const FORIRA_BASE_FARE_EGP = 15;
export const FORIRA_PER_KM_EGP = 5;
export const FORIRA_MIN_FARE_EGP = 20;

/**
 * One tariff for both person rides and parcel delivery.
 * Distance must be a non-negative finite number in kilometers.
 */
export function calculateForiraFare(distanceKm: number): number {
  if (!Number.isFinite(distanceKm) || distanceKm < 0) {
    throw new Error("المسافة غير صحيحة");
  }

  return Math.max(
    FORIRA_MIN_FARE_EGP,
    FORIRA_BASE_FARE_EGP + FORIRA_PER_KM_EGP * distanceKm
  );
}

export function formatEgp(amount: number): string {
  return `${amount.toFixed(2)} جنيه`;
}
