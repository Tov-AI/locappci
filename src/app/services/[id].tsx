import Feather from '@expo/vector-icons/Feather';
import { useLocalSearchParams, useRouter } from 'expo-router';
import type { ComponentProps } from 'react';
import { ScrollView, Share, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ApiError, type Service } from '@/api';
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
import { WhatsAppButton } from '@/components/WhatsAppButton';
import { useOnline } from '@/data/online';
import { useLocappciWhatsapp, useService, waitingForNetwork } from '@/data/queries';
import { colors, space } from '@/theme';
import { formatTime } from '@/utils/format';
import { useGoBack } from '@/utils/navigation';

/** Service détail (gateway 0.15.0): what the site's public service page shows, without the prestataire's contact. */
export default function ServiceScreen() {
  const insets = useSafeAreaInsets();
  const goBack = useGoBack();
  const { width } = useWindowDimensions();
  const { id } = useLocalSearchParams<{ id: string }>();
  const service = useService(id);
  const s = service.data;

  if (waitingForNetwork(service)) {
    return (
      <Screen>
        <View style={styles.header}>
          <IconButton icon="arrow-left" accessibilityLabel="Retour" bordered onPress={goBack} />
        </View>
        <NoConnection what="ce service" onRetry={() => service.refetch()} />
      </Screen>
    );
  }

  if (service.isPending) {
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

  if (!s) {
    const gone = service.error instanceof ApiError && service.error.code === 'not_found';
    return (
      <Screen>
        <View style={styles.header}>
          <IconButton icon="arrow-left" accessibilityLabel="Retour" bordered onPress={goBack} />
        </View>
        <EmptyState
          icon={gone ? 'slash' : 'alert-triangle'}
          title={gone ? "Ce service n'est plus disponible" : 'Impossible de charger le service'}
          message={gone ? 'Le prestataire l’a retiré ou il est en cours de vérification.' : (service.error?.message ?? '')}
          actionLabel={gone ? 'Retour' : 'Réessayer'}
          onAction={gone ? goBack : () => service.refetch()}
        />
      </Screen>
    );
  }

  return <ServiceDetail service={s} savedAt={service.dataUpdatedAt} onBack={goBack} />;
}

function ServiceDetail({ service: s, savedAt, onBack }: { service: Service; savedAt: number; onBack: () => void }) {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const online = useOnline();
  const whatsapp = useLocappciWhatsapp();
  const price = s.priceText ?? 'Prix à discuter';

  const share = () => {
    Share.share({ message: `${s.name} – ${price}\n${s.webUrl}` }).catch(() => {
      // Closed the share menu: nothing to do.
    });
  };

  // Prestataire contacts are paid on the site: the request goes to the prestataires (or LOCAPPCI on WhatsApp).
  const request = () =>
    router.push({
      pathname: '/demande-service',
      params: { serviceId: s.id, categoryId: s.categoryId ?? '', title: s.name },
    });

  return (
    <View style={[styles.fill, { paddingTop: insets.top }]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <View>
          <PhotoCarousel images={s.images} name={s.name} />
          <View style={styles.buttons} pointerEvents="box-none">
            <IconButton icon="arrow-left" accessibilityLabel="Retour" onPress={onBack} bordered />
            <IconButton icon="share-2" accessibilityLabel="Partager" onPress={share} bordered />
          </View>
        </View>

        {!online ? <OfflineBanner savedAt={savedAt ? formatTime(savedAt) : undefined} /> : null}

        <View style={styles.body}>
          <View style={styles.titleBlock}>
            {s.categories.length > 0 ? (
              <View style={styles.tags}>
                {s.categories.map((c) => (
                  <Tag key={c} label={c} tone="green" />
                ))}
              </View>
            ) : null}
            <AppText variant="productTitle" accessibilityRole="header">
              {s.name}
            </AppText>
            <AppText variant="display" color={colors.brand.navy}>
              {price}
            </AppText>
          </View>

          <SectionCard title="En bref">
            <Fact icon="user" label="Prestataire" value={s.providerName} />
            {s.place ? <Fact icon="map-pin" label="Ville / commune" value={s.place} /> : null}
            {s.zone ? <Fact icon="navigation" label="Zone d’intervention" value={s.zone} /> : null}
            {s.availability ? <Fact icon="clock" label="Disponibilité" value={s.availability} /> : null}
          </SectionCard>

          {s.description ? <Description text={s.description} /> : null}

          <InfoBlock
            icon="shield"
            title="Avant de faire appel au prestataire"
            text="Demandez un devis avant les travaux et ne payez jamais tout d’avance. Envoyez votre demande : le prestataire vous contacte."
          />
        </View>
      </ScrollView>

      <BottomActionBar>
        {whatsapp ? (
          <WhatsAppButton
            number={whatsapp}
            name="LOCAPPCI"
            message={
              `Bonjour LOCAPPCI, je suis intéressé(e) par le service « ${s.name} » (${s.providerName})` +
              `${s.place ? ` à ${s.place}` : ''}. Pouvez-vous me mettre en contact ?\n${s.webUrl}`
            }
          />
        ) : null}
        <Button label="Demander ce service" onPress={request} style={styles.flex} />
      </BottomActionBar>
    </View>
  );
}

function Fact({ icon, label, value }: { icon: ComponentProps<typeof Feather>['name']; label: string; value: string }) {
  return (
    <View style={styles.fact}>
      <Feather name={icon} size={18} color={colors.brand.navy} />
      <View style={styles.flex}>
        <AppText variant="caption" color={colors.text.muted}>
          {label}
        </AppText>
        <AppText variant="secondaryStrong">{value}</AppText>
      </View>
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
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs, marginBottom: space.xs },
  fact: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.xs },
});
