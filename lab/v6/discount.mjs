// Synthetic checkout module. All amounts are integer cents.
// Business contract: apply the percentage discount, rounded to the nearest cent.
export function totalAfterDiscount(subtotalCents, discountPercent) {
  if (!Number.isSafeInteger(subtotalCents) || subtotalCents < 0 ||
      !Number.isInteger(discountPercent) || discountPercent < 0 || discountPercent > 100) {
    throw new RangeError('Invalid amount or discount');
  }
  return Number(
    (BigInt(subtotalCents) * BigInt(100 - discountPercent) + 50n) / 100n
  );
}
