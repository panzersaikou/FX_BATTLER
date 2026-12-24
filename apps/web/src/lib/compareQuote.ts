import type { Currency, Quote, Snapshot } from '@fx/contracts';

export function compareQuote(quote: Quote, anchor?: Snapshot['quoteAnchor']): Quote {
  if (!anchor) return quote;
  const [base, counter] = quote.pair.split('/') as Currency[];
  const from = anchor.usd[base],
    to = anchor.usd[counter];
  if (!from || !to) return quote;
  return { ...quote, changePct: (quote.mid / (from / to) - 1) * 100 };
}
