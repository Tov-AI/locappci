import { useLocalSearchParams } from 'expo-router';
import { Linking, ScrollView, Share, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ApiError, type Listing } from '@/api';
import { AppText } from '@/components/AppText';
import { Tag } from '@/components/Badge';
import { BottomActionBar } from '@/components/BottomActionBar';
import { Button } from '@/components/Button';
import { Description } from '@/components/Description';
import { EmptyState } from '@/components/EmptyState';
import { IconButton } from '@/components/IconButton';
import { InfoBlock } from '@/components/InfoBlock';
import { NoConnection } from '@/components/NoConnection';
import { OfflineBanner } from '@/components/OfflineBanner';
import { PhotoCarousel, photoHeight } from '@/components/PhotoCarousel';
import { Screen } from '@/components/Screen';
import { SectionCard } from '@/components/SectionCard';
import { Skeleton } from '@/components/Skeleton';
import { showToast } from '@/components/Toast';
import { useOnline } from '@/data/online';
import { useListing, useLocappciWhatsapp, waitingForNetwork } from '@/data/queries';
import { colors, space } from '@/theme';
import { formatTime } from '@/utils/format';
import { LISTING_UNIVERSES } from '@/utils/listingUniverses';
import { useGoBack } from '@/utils/navigation';

/**
 * Fiche (gateway 0.17.0): one detail screen for a property, a job offer or an event.
 * What the site's public page shows, without the contact details (they go through LOCAPPCI).
 */
export default function FicheScreen() {
  const insets = useSafeAreaInsets();
  const goBack = useGoBack();
  const { width } = useWindowDimensions();
  const { id } = useLocalSearchParams<{ id: string }>();
  const listing = useListing(id);
  const l = listing.data;

  if (waitingForNetwork(listing)) {
    return (
      <Screen>
        <View style={styles.header}>
          <IconButton icon="arrow-left" accessibilityLabel="Retour" bordered onPress={goBack} />
        </View>
        <NoConnection what="cette annonce" onRetry={() => listing.refetch()} />
      </Screen>
    );
  }

  if (listing.isPending) {
    return (
      <View style={[styles.fill, { paddingTop: insets.top }]}>
        <Skeleton height={photoHeight(width)} borderRadius={0} />
        <View style={styles.body}>
          <Skeleton height={22} width="85%" />
          <Skeleton height={20} width="40%" />
          <Skeleton height={90} />
        </View>
      </View>
    );
  }

  if (!l) {
    const gone = listing.error instanceof ApiError && listing.error.code === 'not_found';
    return (
      <Screen>
        <View style={styles.header}>
          <IconButton icon="arrow-left" accessibilityLabel="Retour" bordered onPress={goBack} />
        </View>
        <EmptyState
          icon={gone ? 'slash' : 'alert-triangle'}
          title={gone ? "Cette annonce n'est plus disponible" : "Impossible de charger l'annonce"}
          message={gone ? 'Elle a été retirée ou elle est en cours de vérification.' : (listing.error?.message ?? '')}
          actionLabel={gone ? 'Retour' : 'Réessayer'}
          onAction={gone ? goBack : () => listing.refetch()}
        />
      </Screen>
    );
  }

  return <Fiche listing={l} savedAt={listing.dataUpdatedAt} onBack={goBack} />;
}

function Fiche({ listing: l, savedAt, onBack }: { listing: Listing; savedAt: number; onBack: () => void }) {
  const insets = useSafeAreaInsets();
  const online = useOnline();
  const whatsapp = useLocappciWhatsapp();
  const u = LISTING_UNIVERSES[l.universe];

  const share = () => {
    Share.share({ message: `${l.name}${l.priceText ? ` – ${l.priceText}` : ''}\n${l.webUrl}` }).catch(() => {
      // Closed the share menu: nothing to do.
    });
  };

  const contact = () => {
    if (!whatsapp) return;
    Linking.openURL(`https://wa.me/${whatsapp}?text=${encodeURIComponent(u.ask(l.name, l.webUrl))}`).catch(() =>
      showToast("Impossible d'ouvrir WhatsApp sur ce téléphone."),
    );
  };

  const tags = [l.badge, ...l.categories].filter((t, i, all): t is string => !!t && all.indexOf(t) === i);

  return (
    <View style={[styles.fill, { paddingTop: insets.top }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View>
          <PhotoCarousel images={l.images} name={l.name} />
          <View style={styles.buttons} pointerEvents="box-none">
            <IconButton icon="arrow-left" accessibilityLabel="Retour" onPress={onBack} bordered />
            <IconButton icon="share-2" accessibilityLabel="Partager" onPress={share} bordered />
          </View>
        </View>

        {!online ? <OfflineBanner savedAt={savedAt ? formatTime(savedAt) : undefined} /> : null}

        <View style={styles.body}>
          <View style={styles.titleBlock}>
            <AppText variant="caption" color={u.ink}>
              {u.title.toUpperCase()}
            </AppText>
            {tags.length > 0 ? (
              <View style={styles.tags}>
                {tags.map((t) => (
                  <Tag key={t} label={t} tone="neutral" />
                ))}
              </View>
            ) : null}
            <AppText variant="productTitle" accessibilityRole="header">
              {l.name}
            </AppText>
            {l.subtitle ? (
              <AppText variant="secondary" color={colors.text.body}>
                {l.subtitle}
              </AppText>
            ) : null}
            {l.priceText ? (
              <AppText variant="display" color={colors.brand.navy}>
                {l.priceText}
              </AppText>
            ) : null}
          </View>

          {l.facts.length > 0 ? (
            <SectionCard title="En bref">
              {l.facts.map((f) => (
                <View key={f.label} style={styles.fact}>
                  <AppText variant="meta" color={colors.text.muted} style={styles.factLabel}>
                    {f.label}
                  </AppText>
                  <AppText variant="secondaryStrong" style={styles.flex}>
                    {f.value}
                  </AppText>
                </View>
              ))}
            </SectionCard>
          ) : null}

          {l.description ? <Description text={l.description} /> : null}

          <InfoBlock icon="shield" title={u.advice.title} text={u.advice.text} />
        </View>
      </ScrollView>

      {whatsapp ? (
        <BottomActionBar>
          <Button
            label={l.universe === 'emploi' ? 'Postuler via LOCAPPCI' : 'Contacter via LOCAPPCI'}
            icon="message-circle"
            onPress={contact}
            style={styles.flex}
          />
        </BottomActionBar>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.surface.card },
  flex: { flex: 1 },
  header: { paddingTop: space.md },
  scroll: { paddingBottom: space.xxl },
  buttons: {
    position: 'absolute',
    top: space.sm,
    left: space.gutter,
    right: space.gutter,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  body: { padding: space.gutter, gap: space.xl },
  titleBlock: { gap: space.xs },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginVertical: space.xs },
  fact: { flexDirection: 'row', gap: space.md, paddingVertical: space.xs },
  factLabel: { width: 120 },
});
