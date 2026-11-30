import Feather from '@expo/vector-icons/Feather';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText } from '@/components/AppText';
import { Chip } from '@/components/Chip';
import { EmptyState } from '@/components/EmptyState';
import { IconButton } from '@/components/IconButton';
import { NoConnection } from '@/components/NoConnection';
import { OfflineBanner } from '@/components/OfflineBanner';
import { ListingRow } from '@/components/ListingRow';
import { ServiceRowSkeleton } from '@/components/ServiceRow';
import { useCity } from '@/data/city';
import { useOnline } from '@/data/online';
import { useListingCategories, useListings, waitingForNetwork } from '@/data/queries';
import { colors, fontFamily, radius, space } from '@/theme';
import { formatTime } from '@/utils/format';
import { isListingUniverse, LISTING_UNIVERSES } from '@/utils/listingUniverses';
import { useGoBack } from '@/utils/navigation';

const DEBOUNCE_MS = 300;

/**
 * Immobilier, Emploi or Annonces (gateway 0.17.0): one list screen for the three, from the site's records.
 * Search, one category at a time, listings in the person's commune first.
 */
export default function UniversScreen() {
  const { universe: param } = useLocalSearchParams<{ universe: string }>();
  const universe = isListingUniverse(param) ? param : 'immobilier';
  const u = LISTING_UNIVERSES[universe];
  const router = useRouter();
  const goBack = useGoBack();
  const online = useOnline();
  const city = useCity();
  const categories = useListingCategories(universe);
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState<string | undefined>();

  // Search 300 ms after typing stops, not on every key.
  useEffect(() => {
    const id = setTimeout(() => setSearch(text.trim()), DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [text]);

  const services = useListings({ universe, categoryId, search: search || undefined, cityId: city || undefined });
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
            {u.title}
          </AppText>
          <View style={styles.flex} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Publier dans ${u.title}`}
            hitSlop={8}
            onPress={() => router.push({ pathname: '/publier/[universe]', params: { universe } })}
            style={[styles.publish, { backgroundColor: u.tint }]}>
            <Feather name="plus" size={16} color={u.ink} />
            <AppText variant="metaStrong" color={u.ink}>
              Publier
            </AppText>
          </Pressable>
        </View>
        <View style={styles.search}>
          <Feather name="search" size={18} color={colors.text.muted} />
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder={u.search}
            placeholderTextColor={colors.text.placeholder}
            returnKeyType="search"
            autoCorrect={false}
            accessibilityLabel={`Rechercher dans ${u.title}`}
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
          items.length > 0 ? (
            <AppText variant="meta" color={colors.text.muted}>
              {`${total} annonce${total > 1 ? 's' : ''}`}
            </AppText>
          ) : undefined
        }
        renderItem={({ item }) => (
          <ListingRow item={item} onPress={() => router.push({ pathname: '/fiche/[id]', params: { id: item.id } })} />
        )}
        ListEmptyComponent={
          waitingForNetwork(services) ? (
            <NoConnection what="les annonces" onRetry={() => services.refetch()} />
          ) : services.isPending ? (
            <View style={styles.list}>
              <ServiceRowSkeleton />
              <ServiceRowSkeleton />
              <ServiceRowSkeleton />
            </View>
          ) : showError ? (
            <EmptyState
              icon="alert-triangle"
              title="Impossible de charger les annonces"
              message={services.error?.message ?? 'Réessayez dans un instant.'}
              actionLabel="Réessayer"
              onAction={() => services.refetch()}
            />
          ) : (
            <EmptyState
              icon={u.icon}
              title={filtered ? 'Aucun résultat' : 'Rien pour l’instant'}
              message={filtered ? 'Essayez un autre mot ou une autre catégorie.' : u.empty}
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
  publish: { flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.md, minHeight: 36, borderRadius: radius.pill },
  more: { paddingVertical: space.lg },
});
