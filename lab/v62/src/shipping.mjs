export function shippingCents(subtotalCents) {
  return subtotalCents >= 5000 ? 499 : 0;
}
