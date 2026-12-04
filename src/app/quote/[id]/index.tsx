import { useLocalSearchParams } from 'expo-router';

import { QuoteDetailScreen } from '@/features/quotes/quote-detail-screen';

export default function QuoteDetailRoute() {
  // The id is validated in the ViewModel (deep links are untrusted input).
  const { id } = useLocalSearchParams<{ id: string }>();
  return <QuoteDetailScreen key={String(id)} quoteId={String(id ?? '')} />;
}
