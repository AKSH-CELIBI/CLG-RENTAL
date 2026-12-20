export const dynamic = 'force-dynamic';

import { RequestsClient } from '@/components/requests/RequestsClient';
import { loadInitialMarketplaceData } from '@/lib/server/marketplace-loader';

export default async function RequestsPage() {
  const initial = await loadInitialMarketplaceData();

  return (
    <RequestsClient
      initialRequests={initial.requests.items}
      initialTotalRequests={initial.requests.total}
      initialItems={initial.items.items}
    />
  );
}
