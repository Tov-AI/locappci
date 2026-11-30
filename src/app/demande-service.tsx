import Feather from '@expo/vector-icons/Feather';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { ServiceRequestReceipt, ServiceUrgency } from '@/api';
import { AppText } from '@/components/AppText';
import { BottomActionBar } from '@/components/BottomActionBar';
import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { IconButton } from '@/components/IconButton';
import { LoginSheet } from '@/components/LoginSheet';
import { OfflineBanner } from '@/components/OfflineBanner';
import { SectionCard } from '@/components/SectionCard';
import { TextField } from '@/components/TextField';
import { useAccount } from '@/data/account';
import { useCity } from '@/data/city';
import { useSavedCustomer } from '@/data/customer';
import { useOnline } from '@/data/online';
import { useCities, useSendServiceRequest, useServiceCategories } from '@/data/queries';
import { colors, radius, space } from '@/theme';
import { useGoBack } from '@/utils/navigation';
import { formatPhone, normalizePhone, PHONE_HELP, PHONE_PLACEHOLDER } from '@/utils/phone';

const URGENCY: ServiceUrgency[] = ['Normal', 'Urgent', 'Très urgent', 'À planifier'];
const MAX_DESCRIPTION = 2000;

type Errors = { title?: string; city?: string; phone?: string; whatsapp?: string; description?: string };

/** Same answers → same key: a retry never sends the request twice. */
function requestKey(parts: string[]) {
  const text = parts.join('|');
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return `srq-${h.toString(36)}`;
}

/**
 * Demander un service (gateway 0.16.0), like the website's /demandes-services/ form:
 * what is needed, category, town, budget, urgency, phone, description. Saved on the site for the
 * prestataires, who contact the customer. Needs an account, as on the site.
 * Opened from a service page, it starts with that service's category and name.
 */
export default function DemandeServiceScreen() {
  const router = useRouter();
  const goBack = useGoBack();
  const online = useOnline();
  const account = useAccount();
  const customer = useSavedCustomer();
  const myCity = useCity();
  const cities = useCities();
  const categories = useServiceCategories();
  const send = useSendServiceRequest();
  const params = useLocalSearchParams<{ serviceId?: string; categoryId?: string; title?: string }>();

  const cityName = useMemo(() => cities.data?.find((c) => c.id === myCity)?.name ?? '', [cities.data, myCity]);

  const [title, setTitle] = useState(params.title ?? '');
  const [categoryId, setCategoryId] = useState<string | undefined>(params.categoryId || undefined);
  const [city, setCity] = useState('');
  const [budget, setBudget] = useState('');
  const [urgency, setUrgency] = useState<ServiceUrgency>('Normal');
  const [phone, setPhone] = useState(() => {
    const p = account?.phone || customer?.phone;
    return p ? formatPhone(p) : '';
  });
  const [whatsapp, setWhatsapp] = useState('');
  const [description, setDescription] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [notice, setNotice] = useState<string | undefined>();
  const [loginOpen, setLoginOpen] = useState(false);
  const [receipt, setReceipt] = useState<ServiceRequestReceipt | undefined>();

  // The person's commune, until they type another town.
  const town = city || cityName;

  const submit = () => {
    setNotice(undefined);
    const p = normalizePhone(phone);
    const w = whatsapp.trim() ? normalizePhone(whatsapp) : undefined;
    const next: Errors = {
      title: title.trim().length < 3 ? 'Indiquez en quelques mots le service recherché.' : undefined,
      city: town.trim().length < 2 ? 'Indiquez la ville ou la commune.' : undefined,
      phone: p ? undefined : PHONE_HELP,
      whatsapp: w === null ? 'Numéro WhatsApp invalide (ex. 07 00 00 00 00 ou +33 6…).' : undefined,
      description: description.trim().length < 10 ? 'Décrivez votre besoin en quelques phrases (lieu, délai, détails).' : undefined,
    };
    setErrors(next);
    if (Object.values(next).some(Boolean) || !p) return;
    if (!account) {
      setNotice('Connectez-vous pour envoyer votre demande aux prestataires.');
      setLoginOpen(true);
      return;
    }
    const body = {
      title: title.trim(),
      categoryId,
      city: town.trim(),
      budget: budget.trim() || undefined,
      urgency,
      phone: p,
      whatsapp: w && w !== p ? w : undefined,
      description: description.trim(),
      serviceId: params.serviceId || undefined,
    };
    send.mutate(
      { ...body, idempotencyKey: requestKey([body.title, body.city, body.phone, body.description, body.categoryId ?? '']) },
      { onSuccess: setReceipt, onError: (e) => setNotice(e.message) },
    );
  };

  if (receipt) {
    return (
      <SafeAreaView edges={['top']} style={styles.fill}>
        <Header onBack={goBack} />
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.sent} accessibilityRole="summary">
            <Feather name="check-circle" size={28} color={colors.brand.green} />
            <AppText variant="cardTitle">Demande envoyée</AppText>
            <AppText variant="secondary" color={colors.text.body}>
              {`Votre demande « ${title.trim()} » (${receipt.category}, réf. ${receipt.reference}) est transmise aux prestataires LOCAPPCI. Ils vous contactent par téléphone ou WhatsApp.`}
            </AppText>
          </View>
          <Button label="Voir les services" variant="outline" onPress={() => router.dismissTo('/services')} />
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['top']} style={styles.fill}>
      <Header onBack={goBack} />
      {!online ? <OfflineBanner message="Hors connexion. L’envoi de la demande demande du réseau." /> : null}
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.fill}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <AppText variant="meta" color={colors.text.body}>
            Décrivez votre besoin : les prestataires LOCAPPCI vous contactent avec leur proposition.
          </AppText>
          {notice ? (
            <View style={styles.notice} accessibilityRole="alert" accessibilityLiveRegion="polite">
              <Feather name="alert-circle" size={18} color={colors.status.danger} />
              <AppText variant="secondary" style={styles.flex}>
                {notice}
              </AppText>
            </View>
          ) : null}

          <SectionCard title="Votre besoin">
            <TextField
              label="Service recherché"
              placeholder="Ex. Réparer une fuite d’eau"
              value={title}
              onChangeText={(v) => (setTitle(v), setErrors((e) => ({ ...e, title: undefined })))}
              maxLength={120}
              error={errors.title}
            />
            {(categories.data?.length ?? 0) > 0 ? (
              <View style={styles.group}>
                <AppText variant="secondaryStrong">Catégorie</AppText>
                <View style={styles.wrap}>
                  {categories.data!.map((c) => (
                    <Chip
                      key={c.id}
                      label={c.name}
                      active={categoryId === c.id}
                      onPress={() => setCategoryId(categoryId === c.id ? undefined : c.id)}
                    />
                  ))}
                </View>
              </View>
            ) : null}
            <TextField
              label="Ville / commune"
              placeholder="Ex. Cocody, Yopougon, San-Pedro"
              value={town}
              onChangeText={(v) => (setCity(v), setErrors((e) => ({ ...e, city: undefined })))}
              error={errors.city}
            />
            <TextField
              label="Budget (facultatif)"
              placeholder="Ex. 10 000 FCFA, à discuter"
              value={budget}
              onChangeText={setBudget}
              maxLength={60}
            />
            <View style={styles.group}>
              <AppText variant="secondaryStrong">Urgence</AppText>
              <View style={styles.wrap}>
                {URGENCY.map((u) => (
                  <Chip key={u} label={u} active={urgency === u} onPress={() => setUrgency(u)} />
                ))}
              </View>
            </View>
            <TextField
              label="Description"
              placeholder="Le problème, le lieu, le délai souhaité, les détails importants."
              value={description}
              onChangeText={(v) => (setDescription(v), setErrors((e) => ({ ...e, description: undefined })))}
              multiline
              maxLength={MAX_DESCRIPTION}
              error={errors.description}
            />
          </SectionCard>

          <SectionCard title="Vos coordonnées">
            <AppText variant="meta" color={colors.text.muted}>
              Les prestataires vous contactent à ce numéro.
            </AppText>
            <TextField
              label="Téléphone"
              placeholder={PHONE_PLACEHOLDER}
              keyboardType="phone-pad"
              value={phone}
              onChangeText={(v) => (setPhone(v), setErrors((e) => ({ ...e, phone: undefined })))}
              autoComplete="tel"
              textContentType="telephoneNumber"
              error={errors.phone}
            />
            <TextField
              label="WhatsApp (si différent)"
              placeholder="Facultatif"
              keyboardType="phone-pad"
              value={whatsapp}
              onChangeText={(v) => (setWhatsapp(v), setErrors((e) => ({ ...e, whatsapp: undefined })))}
              error={errors.whatsapp}
            />
          </SectionCard>

          {!account ? (
            <AppText variant="meta" color={colors.text.muted}>
              Pour envoyer votre demande, connectez-vous à votre compte LOCAPPCI (comme sur le site).
            </AppText>
          ) : null}
        </ScrollView>
        <BottomActionBar>
          <Button label="Envoyer ma demande" loading={send.isPending} disabled={!online} onPress={submit} style={styles.flex} />
        </BottomActionBar>
      </KeyboardAvoidingView>
      <LoginSheet visible={loginOpen} onClose={() => setLoginOpen(false)} />
    </SafeAreaView>
  );
}

function Header({ onBack }: { onBack: () => void }) {
  return (
    <View style={styles.header}>
      <IconButton icon="arrow-left" accessibilityLabel="Retour" bordered onPress={onBack} />
      <AppText variant="headerTitle" accessibilityRole="header">
        Demander un service
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.surface.ground },
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.gutter, paddingVertical: space.sm },
  content: { padding: space.gutter, paddingTop: space.sm, gap: space.lg, paddingBottom: space.xxl },
  notice: {
    flexDirection: 'row',
    gap: space.sm,
    alignItems: 'flex-start',
    padding: space.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.status.danger,
    backgroundColor: colors.surface.card,
  },
  sent: { gap: space.sm, padding: space.lg, borderRadius: radius.lg, backgroundColor: colors.surface.card },
  group: { gap: space.sm },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
