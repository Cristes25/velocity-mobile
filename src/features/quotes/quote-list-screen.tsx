import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { useServices } from '@/app-shell/services';
import { useViewModel } from '@/core/use-view-model';
import { Button } from '@/ui/components/button';
import { FilterChips, SearchField } from '@/ui/components/form';
import { EmptyState } from '@/ui/components/states';
import { spacing } from '@/ui/theme';

import { LocalStateScreen } from '../shared/local-state-screen';
import { SyncIndicator } from '../shared/sync-badge';
import { QuoteCard } from './quote-card';
import { type QuoteFilter, QuoteListViewModel, VALIDITY_FILTER_LABEL, type ValidityFilter } from './quote-list-view-model';

const FILTER_LABELS: Record<QuoteFilter, string> = {
  all: 'Todas',
  draft: 'Borrador',
  open: 'Enviadas',
  accepted: 'Aceptadas',
  rejected: 'Rechazadas',
};

export function QuoteListScreen() {
  const services = useServices();
  const [state, vm] = useViewModel(
    () => new QuoteListViewModel(services.quotes, services.connectivity, services.changes),
  );
  // Text input value is presentation state; the ViewModel owns the filtering.
  const [query, setQuery] = useState('');

  return (
    <LocalStateScreen
      title="Cotizaciones"
      accessory={<SyncIndicator onPress={() => router.push('/profile')} />}
      placement="tab"
      state={state}
      onRefresh={() => {
        vm.refresh();
        services.sync.requestSync();
      }}
      footer={() => <Button label="Nueva cotización" icon="add" grow onPress={() => router.push('/quote/new')} />}>
      {(view) =>
        view.total === 0 ? (
          <EmptyState
            icon="quotes"
            title="Sin cotizaciones"
            message="Las cotizaciones se guardan cifradas en este dispositivo y se pueden crear sin conexión."
          />
        ) : (
          <>
            <View style={styles.controls}>
              <SearchField
                value={query}
                onChangeText={(v) => {
                  setQuery(v);
                  vm.setQuery(v);
                }}
                placeholder="Buscar por cliente o código"
              />
              <FilterChips
                label="Filtrar por estado"
                value={view.filter}
                onChange={(f) => vm.setFilter(f)}
                options={(Object.keys(FILTER_LABELS) as QuoteFilter[]).map((f) => ({
                  value: f,
                  label: FILTER_LABELS[f],
                  count: view.counts[f],
                }))}
              />
              <FilterChips
                label="Filtrar por vigencia"
                value={view.validity}
                onChange={(v) => vm.setValidityFilter(v)}
                options={(Object.keys(VALIDITY_FILTER_LABEL) as ValidityFilter[]).map((v) => ({
                  value: v,
                  label: VALIDITY_FILTER_LABEL[v],
                  count: view.validityCounts[v],
                }))}
              />
              {view.serviceOptions.length > 2 ? (
                <FilterChips label="Filtrar por servicio" value={view.service} onChange={(v) => vm.setServiceFilter(v)} options={view.serviceOptions} />
              ) : null}
            </View>
            {view.items.length === 0 ? (
              <EmptyState icon="search" title="Sin resultados" message="Ninguna cotización coincide con la búsqueda o el filtro." />
            ) : (
              <View style={styles.list}>
                {view.items.map((q) => (
                  <QuoteCard key={q.id} item={q} onPress={() => router.push(`/quote/${q.id}`)} />
                ))}
              </View>
            )}
          </>
        )
      }
    </LocalStateScreen>
  );
}

const styles = StyleSheet.create({
  controls: { gap: spacing.md },
  list: { gap: spacing.md },
});
