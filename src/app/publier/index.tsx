import Feather from '@expo/vector-icons/Feather';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { api, type ListingUniverse, type MyPublication, type PublicationStatus } from '@/api';
import { AppText } from '@/components/AppText';
import { Tag } from '@/components/Badge';
import { Button } from '@/components/Button';
import { IconButton } from '@/components/IconButton';
import { LoginSheet } from '@/components/LoginSheet';
import { Screen } from '@/components/Screen';
import { SectionCard } from '@/components/SectionCard';
import { TransferSheet } from '@/components/TransferSheet';
import { useAccount } from '@/data/account';
import { keys, useMyPublications } from '@/data/queries';
import { queryClient } from '@/data/queryClient';
import { colors, radius, space } from '@/theme';
import { formatFcfa } from '@/utils/format';
import { LISTING_UNIVERSES } from '@/utils/listingUniverses';
import { useGoBack } from '@/utils/navigation';

const STATUS: Record<PublicationStatus, { label: string; tone: 'green' | 'orange' | 'neutral' }> = {
  published: { label: 'En ligne', tone: 'green' },
  pending: { label: 'En vérification', tone: 'orange' },
  awaiting_payment: { label: 'À payer', tone: 'orange' },
  payment_check: { label: 'Paiement en vérification', tone: 'orange' },
  refused: { label: 'Refusée', tone: 'neutral' },
};

const WHAT: Record<ListingUniverse, string> = {
  immobilier: 'Un bien à vendre ou à louer. Vérifié par LOCAPPCI avant d’être en ligne.',
  annonces: 'Un événement ou une annonce. Vérifié par LOCAPPCI avant d’être en ligne.',
  emploi: 'Une offre d’emploi ou de stage. Publication : 500 FCFA (gratuit avec le Pass recruteur).',
};

/**
 * Publier (gateway 0.18.0): choose what to publish, and follow « Mes publications »
 * (in validation, online, to pay). A job offer to pay opens the same transfer sheet as orders.
 */
export default function PublierScreen() {
  const router = useRouter();
  const goBack = useGoBack();
  const account = useAccount();
  const mine = useMyPublications(!!account);
  const [loginOpen, setLoginOpen] = useState(false);
  const [paying, setPaying] = useState<MyPublication | undefined>();

  const open = (u: ListingUniverse) =>
    account ? router.push({ pathname: '/publier/[universe]', params: { universe: u } }) : setLoginOpen(true);

  return (
    <Screen>
      <View style={styles.header}>
        <IconButton icon="arrow-left" accessibilityLabel="Retour" bordered onPress={goBack} />
        <AppText variant="headerTitle" accessibilityRole="header">
          Publier
        </AppText>
      </View>

      <View style={styles.list}>
        {(Object.keys(WHAT) as ListingUniverse[]).map((u) => {
          const meta = LISTING_UNIVERSES[u];
          return (
            <Pressable
              key={u}
              accessibilityRole="button"
              accessibilityLabel={`Publier dans ${meta.title}. ${WHAT[u]}`}
              onPress={() => open(u)}
              style={({ pressed }) => [styles.choice, { backgroundColor: meta.tint }, pressed && styles.pressed]}>
              <View style={styles.icon}>
                <Feather name={meta.icon} size={20} color={meta.ink} />
              </View>
              <View style={styles.flex}>
                <AppText variant="bodyStrong">{meta.title}</AppText>
                <AppText variant="meta" color={colors.text.body}>
                  {WHAT[u]}
                </AppText>
              </View>
              <Feather name="chevron-right" size={18} color={meta.ink} />
            </Pressable>
          );
        })}
      </View>

      {account ? (
        <SectionCard title="Mes publications">
          {mine.isPending ? (
            <AppText variant="meta" color={colors.text.muted}>
              Chargement…
            </AppText>
          ) : (mine.data ?? []).length === 0 ? (
            <AppText variant="meta" color={colors.text.muted}>
              Vos annonces publiées depuis l’appli apparaîtront ici.
            </AppText>
          ) : (
            mine.data!.map((p, i) => (
              <View key={p.id} style={[styles.row, i > 0 && styles.separated]}>
                <View style={styles.flex}>
                  <AppText variant="caption" color={LISTING_UNIVERSES[p.universe].ink}>
                    {LISTING_UNIVERSES[p.universe].title.toUpperCase()}
                  </AppText>
                  <AppText variant="secondaryStrong" numberOfLines={2}>
                    {p.title}
                  </AppText>
                  <Tag label={STATUS[p.status].label} tone={STATUS[p.status].tone} style={styles.tag} />
                </View>
                {p.status === 'awaiting_payment' && p.payment ? (
                  <Button label={`Payer ${formatFcfa(p.payment.total)}`} onPress={() => setPaying(p)} />
                ) : null}
              </View>
            ))
          )}
        </SectionCard>
      ) : (
        <AppText variant="meta" color={colors.text.muted}>
          Connectez-vous à votre compte LOCAPPCI pour publier et suivre vos annonces.
        </AppText>
      )}

      <LoginSheet visible={loginOpen} onClose={() => setLoginOpen(false)} />
      {paying?.payment ? (
        <TransferSheet
          visible
          onClose={() => setPaying(undefined)}
          order={paying.payment}
          note={`Publication ${paying.payment.number}. LOCAPPCI vérifie le transfert puis met votre offre en ligne.`}
          onSubmit={async (reference) => {
            try {
              await api.submitPublicationReference(paying.payment!.orderId, reference);
              await queryClient.invalidateQueries({ queryKey: keys.myPublications });
              setPaying(undefined);
              return undefined;
            } catch (e) {
              return e instanceof Error ? e.message : 'Réessayez dans un instant.';
            }
          }}
        />
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingTop: space.md },
  list: { gap: space.md },
  choice: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.lg },
  pressed: { opacity: 0.85 },
  icon: { width: 40, height: 40, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface.card },
  flex: { flex: 1, gap: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  separated: { borderTopWidth: 1, borderTopColor: colors.border.default, paddingTop: space.md },
  tag: { marginTop: space.xs },
});
