import Feather from '@expo/vector-icons/Feather';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText } from '@/components/AppText';
import { Chip } from '@/components/Chip';
import { EmptyState } from '@/components/EmptyState';
import { IconButton } from '@/components/IconButton';
import { NoConnection } from '@/components/NoConnection';
import { OfflineBanner } from '@/components/OfflineBanner';
import { ServiceRow, ServiceRowSkeleton } from '@/components/ServiceRow';
import { useCity } from '@/data/city';
import { useOnline } from '@/data/online';
import { useServiceCategories, useServices, waitingForNetwork } from '@/data/queries';
import { colors, fontFamily, radius, space } from '@/theme';
import { formatTime } from '@/utils/format';
import { useGoBack } from '@/utils/navigation';

const DEBOUNCE_MS = 300;

/**
 * Services (gateway 0.15.0): the site's « Nos services » catalogue.
 * Search, one category at a time, services in the person's commune first.
 */
export default function ServicesScreen() {
  const router = useRouter();
  const goBack = useGoBack();
  const online = useOnline();
  const city = useCity();
  const categories = useServiceCategories();
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState<string | undefined>();

  // Search 300 ms after typing stops, not on every key.
  useEffect(() => {
    const id = setTimeout(() => setSearch(text.trim()), DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [text]);

  const services = useServices({ categoryId, search: search || undefined, cityId: city || undefined });
  const items = services.data?.pages.flatMap((p) => p.items) ?? [];
  const total = services.data?.pages[0]?.total ?? 0;
  const showError = services.isError && items.length === 0;
  const filtered = !!search || !!categoryId;

  return (
    <View style={styles.fill}>
      <SafeAreaView edges={['top']} style={styles.header}>
        <View style={styles.titleRow}>
          <IconButton icon="arrow-left" accessibilityLabel="Retour" bordered onPress={goBack} />
          <AppText variant="headerTitle" accessibilityRole="header">
            Services
          </AppText>
        </View>
        <View style={styles.search}>
          <Feather name="search" size={18} color={colors.text.muted} />
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="Plombier, électricien, ménage…"
            placeholderTextColor={colors.text.placeholder}
            returnKeyType="search"
            autoCorrect={false}
            accessibilityLabel="Rechercher un service"
            style={styles.input}
          />
          {text ? (
            <Pressable accessibilityRole="button" accessibilityLabel="Effacer la recherche" hitSlop={10} onPress={() => setText('')}>
              <Feather name="x-circle" size={18} color={colors.text.muted} />
            </Pressable>
          ) : null}
        </View>
        {(categories.data?.length ?? 0) > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            <Chip label="Tous" active={!categoryId} onPress={() => setCategoryId(undefined)} />
            {categories.data!.map((c) => (
              <Chip
                key={c.id}
                label={`${c.name} · ${c.count}`}
                active={categoryId === c.id}
                onPress={() => setCategoryId(categoryId === c.id ? undefined : c.id)}
              />
            ))}
          </ScrollView>
        ) : null}
      </SafeAreaView>

      {!online ? (
        <OfflineBanner savedAt={services.dataUpdatedAt ? formatTime(services.dataUpdatedAt) : undefined} />
      ) : null}

      <FlatList
        data={services.isPending || showError ? [] : items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          <View style={styles.listHeader}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Demander un service. Décrivez votre besoin, les prestataires vous contactent."
              onPress={() => router.push('/demande-service')}
              style={({ pressed }) => [styles.ask, pressed && styles.pressed]}>
              <Feather name="edit-3" size={20} color={colors.brand.greenText} />
              <View style={styles.flex}>
                <AppText variant="secondaryStrong">Demander un service</AppText>
                <AppText variant="meta" color={colors.text.body}>
                  Décrivez votre besoin, les prestataires vous contactent.
                </AppText>
              </View>
              <Feather name="chevron-right" size={18} color={colors.brand.greenText} />
            </Pressable>
            {items.length > 0 ? (
              <AppText variant="meta" color={colors.text.muted}>
                {`${total} service${total > 1 ? 's' : ''}`}
              </AppText>
            ) : null}
          </View>
        }
        renderItem={({ item }) => (
          <ServiceRow item={item} onPress={() => router.push({ pathname: '/services/[id]', params: { id: item.id } })} />
        )}
        ListEmptyComponent={
          waitingForNetwork(services) ? (
            <NoConnection what="les services" onRetry={() => services.refetch()} />
          ) : services.isPending ? (
            <View style={styles.list}>
              <ServiceRowSkeleton />
              <ServiceRowSkeleton />
              <ServiceRowSkeleton />
            </View>
          ) : showError ? (
            <EmptyState
              icon="alert-triangle"
              title="Impossible de charger les services"
              message={services.error?.message ?? 'Réessayez dans un instant.'}
              actionLabel="Réessayer"
              onAction={() => services.refetch()}
            />
          ) : (
            <EmptyState
              icon="tool"
              title={filtered ? 'Aucun service trouvé' : 'Aucun service pour l’instant'}
              message={filtered ? 'Essayez un autre mot ou une autre catégorie.' : 'Les services des prestataires apparaîtront ici.'}
              actionLabel={filtered ? 'Tout afficher' : undefined}
              onAction={
                filtered
                  ? () => {
                      setText('');
                      setSearch('');
                      setCategoryId(undefined);
                    }
                  : undefined
              }
            />
          )
        }
        onEndReached={() => {
          if (services.hasNextPage && !services.isFetchingNextPage) services.fetchNextPage();
        }}
        onEndReachedThreshold={0.5}
        ListFooterComponent={
          services.isFetchingNextPage ? <ActivityIndicator color={colors.brand.navy} style={styles.more} /> : undefined
        }
        refreshControl={
          <RefreshControl
            refreshing={services.isRefetching && !services.isFetchingNextPage}
            onRefresh={() => {
              services.refetch();
              categories.refetch();
            }}
            colors={[colors.brand.navy]}
            tintColor={colors.brand.navy}
          />
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.surface.ground },
  header: {
    backgroundColor: colors.surface.card,
    borderBottomWidth: 1,
    borderBottomColor: colors.border.default,
    paddingTop: space.md,
    paddingBottom: space.md,
    gap: space.md,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.gutter },
  search: {
    marginHorizontal: space.gutter,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: radius.md,
    backgroundColor: colors.surface.field,
  },
  input: { flex: 1, minHeight: 48, fontFamily: fontFamily.regular, fontSize: 15, color: colors.text.primary },
  chips: { paddingHorizontal: space.gutter, gap: space.sm },
  content: { padding: space.gutter, paddingBottom: space.xxl * 2, gap: 10 },
  list: { gap: 10 },
  flex: { flex: 1 },
  listHeader: { gap: space.md, marginBottom: space.xs },
  ask: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.brand.greenTint,
  },
  pressed: { opacity: 0.85 },
  more: { paddingVertical: space.lg },
});
