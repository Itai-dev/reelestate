// Business details shown on the terms, privacy, contact and pricing pages.
// Fill these in before going live. Every empty field shows a neutral
// fallback on the site, so nothing invented ever appears to customers.
export const BUSINESS = {
  brand: "Reel Estate",
  owner: "", // TODO before launch: שם בעל העסק
  status: "עוסק פטור",
  statusEn: "VAT-exempt dealer (osek patur)",
  businessId: "", // TODO before launch: מספר עוסק
  email: "", // TODO before launch: כתובת לפניות, לתמיכה ולביטולים
  phone: "", // TODO before launch: טלפון או וואטסאפ לתמיכה (למשל 0501234567)
  address: "תל אביב",
  addressEn: "Tel Aviv",
  updated: "12 בדצמבר 2026",
  updatedEn: "12 December 2026",
};

// Refund and cancellation terms shown on /terms. A draft that follows the
// defaults of the Israeli Consumer Protection Law for remote sales and ongoing
// transactions. TODO before launch: have a lawyer confirm these numbers.
export const REFUNDS = {
  cancelDays: 14, // days from the purchase to cancel a remote sale
  feePct: 5, // cancellation fee, percent of the price
  feeMax: 100, // cancellation fee cap, in ILS
  noticeBusinessDays: 3, // a subscription stops within this many business days of notice
};

// Is there any way for a customer to reach the business?
export const hasContact = () => Boolean(BUSINESS.email || BUSINESS.phone);
