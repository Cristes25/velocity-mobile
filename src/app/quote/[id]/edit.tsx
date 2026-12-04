import { useLocalSearchParams } from 'expo-router';

import { QuoteEditorScreen } from '@/features/quotes/quote-editor-screen';

export default function EditQuoteRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <QuoteEditorScreen key={String(id)} quoteId={String(id ?? '')} />;
}
