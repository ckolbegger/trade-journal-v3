import { Link } from 'react-router';
import { useRuntime } from './runtime.tsx';
import type { LatestPrices } from './useLatestPrices.ts';

// W173's button and the words beside it (W174, W175, and the offline words). It is aria-disabled, not disabled, so the pressed button keeps focus while its fetch runs.
export function LatestPricesButton({ latest }: { readonly latest: LatestPrices }) {
  const { priceDataTo } = useRuntime();
  const off = latest.busy || latest.unavailable !== undefined;
  return (
    <div className="latest-prices">
      <button type="button" className="pill secondary" aria-busy={latest.busy} aria-disabled={off} onClick={latest.press}>
        Get latest prices
      </button>
      {latest.failure && <span role="status">{latest.failure === 'LimitUsed' ? 'Daily limit used up. Resets 9:30 AM.' : "Couldn't get prices. Try again later."}</span>}
      {latest.unavailable === 'OutsideSession' && <span>Available while the market is open.</span>}
      {latest.unavailable === 'Offline' && <span>Offline. Prices need a connection.</span>}
      {latest.unavailable === 'NoProvider' && (priceDataTo ? <Link to={priceDataTo}>Connect Price data first.</Link> : <span>Connect Price data first.</span>)}
    </div>
  );
}
