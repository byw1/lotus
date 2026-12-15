/**
 * Facts the printable invoice and acknowledgment letter need, kept in one
 * place like `site.ts`. Same rule: `null` until the board confirms it. A
 * guessed remittance address sends a sponsor's check somewhere else.
 */
export const finance = {
  /**
   * TODO(confirm): where sponsors mail checks, and to whom checks are payable.
   * Some sponsorships may be paid to the City (Recreation and Parks) rather
   * than the nonprofit; the board decides which, per sponsor.
   */
  remitAddress: null as string | null,
  payableTo: "Los Angeles Lotus Festival, Inc.",
  /** TODO(confirm): the officer who signs acknowledgment letters, e.g. "Name, Treasurer". */
  signer: null as string | null,
  /** Days from invoice to due date, when no due date is set on the sponsorship. */
  termsDays: 30,
} as const;
