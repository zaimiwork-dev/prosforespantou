/** What the shopper typed is the number under a barcode (8, 12, 13 or 14 digits), not a word. */
export const isBarcode = (q: string): boolean => /^\d{8}$|^\d{12,14}$/.test(q.replace(/[\s-]/g, ''));
