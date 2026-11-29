// An Instrument key to the provider's symbol (D11 T11.4, decision 77). A stock's key is its ticker; an option's key is
// the unpadded OCC symbol (root, YYMMDD, C or P, strike in thousandths over eight digits), which the provider takes
// as it is, so neither needs translating, only telling apart.
import { instrumentOf } from '../../../domain/instrument/index.ts';

export type ProviderSymbol = { readonly kind: 'Stock' | 'Option'; readonly symbol: string };

export function providerSymbolOf(instrumentKey: string): ProviderSymbol {
  return { kind: instrumentOf(instrumentKey).kind, symbol: instrumentKey };
}
