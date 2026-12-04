import { useLocalSearchParams } from 'expo-router';

import { QuoteStudioScreen } from '@/features/quotes/quote-studio-screen';

export default function QuoteStudioRoute() {
  // The id is validated in the ViewModel (deep links are untrusted input).
  const { id } = useLocalSearchParams<{ id: string }>();
  return <QuoteStudioScreen key={String(id)} quoteId={String(id ?? '')} />;
}
