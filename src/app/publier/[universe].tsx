import Feather from '@expo/vector-icons/Feather';
import * as ImagePicker from 'expo-image-picker';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import type { JobContract, MyPublication, PropertyType } from '@/api';
import { AppText } from '@/components/AppText';
import { BottomActionBar } from '@/components/BottomActionBar';
import { Button } from '@/components/Button';
import { Chip } from '@/components/Chip';
import { IconButton } from '@/components/IconButton';
import { LoginSheet } from '@/components/LoginSheet';
import { OptionCard } from '@/components/OptionCard';
import { SectionCard } from '@/components/SectionCard';
import { TextField } from '@/components/TextField';
import { showToast } from '@/components/Toast';
import { useAccount } from '@/data/account';
import { useCity } from '@/data/city';
import { useOnline } from '@/data/online';
import { useCities, useJobRights, useListingCategories, usePublish } from '@/data/queries';
import { colors, radius, space } from '@/theme';
import { formatFcfa } from '@/utils/format';
import { isListingUniverse, LISTING_UNIVERSES } from '@/utils/listingUniverses';
import { useGoBack } from '@/utils/navigation';
import { formatPhone, normalizePhone, PHONE_HELP, PHONE_PLACEHOLDER } from '@/utils/phone';

const PROPERTY_TYPES: PropertyType[] = ['Appartement', 'Maison', 'Studio', 'Villa', 'Terrain', 'Bureau', 'Magasin', 'Immeuble', 'Autre'];
const CONTRACTS: JobContract[] = ['CDI', 'CDD', 'Stage', 'Freelance', 'Intérim', 'Temps partiel', 'Autre'];
const MAX_PHOTOS = 5;

/** « 24/12/2026 » → « 2026-12-24 »; '' when empty; null when not a real date. */
function isoDate(text: string): string | null {
  const t = text.trim();
  if (!t) return '';
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
  if (!m) return null;
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCDate() !== d || date.getUTCMonth() !== mo - 1) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

function key(parts: string[]) {
  const text = parts.join('|');
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return `pub-${h.toString(36)}`;
}

/**
 * Publier (gateway 0.18.0): one form for a property, an event or a job offer, with the same fields as the website's forms.
 * Property and event: checked by LOCAPPCI before going online. Job: online at once with the recruiter pass or a credit,
 * otherwise 500 FCFA by transfer first (« Publication Standard », as on the site).
 */
export default function PublierFormScreen() {
  const { universe: param } = useLocalSearchParams<{ universe: string }>();
  const universe = isListingUniverse(param) ? param : 'immobilier';
  const meta = LISTING_UNIVERSES[universe];
  const router = useRouter();
  const goBack = useGoBack();
  const online = useOnline();
  const account = useAccount();
  const myCity = useCity();
  const cities = useCities();
  const eventCategories = useListingCategories('annonces');
  const rights = useJobRights(universe === 'emploi' && !!account);
  const publish = usePublish();

  const cityName = useMemo(() => cities.data?.find((c) => c.id === myCity)?.name ?? '', [cities.data, myCity]);
  const [f, setF] = useState<Record<string, string>>({ phone: account?.phone ? formatPhone(account.phone) : '' });
  const set = (k: string) => (v: string) => {
    setF((x) => ({ ...x, [k]: v }));
    setErrors((e) => ({ ...e, [k]: undefined }));
  };
  const v = (k: string) => f[k] ?? '';
  const [propertyType, setPropertyType] = useState<PropertyType | undefined>();
  const [transaction, setTransaction] = useState<'à vendre' | 'à louer'>('à louer');
  const [contract, setContract] = useState<JobContract | undefined>();
  const [categoryId, setCategoryId] = useState<string | undefined>();
  const [method, setMethod] = useState<'wave' | 'orange_money'>('wave');
  const [photos, setPhotos] = useState<{ uri: string; base64: string }[]>([]);
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [notice, setNotice] = useState<string | undefined>();
  const [loginOpen, setLoginOpen] = useState(false);
  const [done, setDone] = useState<MyPublication | undefined>();

  const city = f.city ?? cityName;
  const needsPayment = universe === 'emploi' && !!rights.data && !rights.data.recruiter && rights.data.credits < 1;

  const pick = async (camera: boolean) => {
    if (photos.length >= MAX_PHOTOS) return showToast(`${MAX_PHOTOS} photos au plus.`);
    if (camera) {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) return showToast('Autorisez l’appareil photo dans les réglages du téléphone, ou choisissez une photo.');
    }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.6, base64: true };
    const result = camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
    if (result.canceled || !result.assets[0]?.base64) return;
    const a = result.assets[0];
    setPhotos((p) => [...p, { uri: a.uri, base64: a.base64! }].slice(0, MAX_PHOTOS));
    setErrors((e) => ({ ...e, photos: undefined }));
  };

  const submit = () => {
    setNotice(undefined);
    const phone = normalizePhone(v('phone'));
    const wa = v('whatsapp').trim() ? normalizePhone(v('whatsapp')) : undefined;
    const date = isoDate(v(universe === 'emploi' ? 'deadline' : 'eventDate'));
    const e: Record<string, string | undefined> = {
      title: v('title').trim().length < (universe === 'emploi' ? 3 : 5) ? 'Indiquez un titre clair.' : undefined,
      city: city.trim().length < 2 ? 'Indiquez la ville ou la commune.' : undefined,
      description: v('description').trim().length < 20 ? 'Décrivez en quelques phrases (20 caractères au moins).' : undefined,
      phone: phone ? undefined : PHONE_HELP,
      whatsapp: wa === null ? 'Numéro WhatsApp invalide.' : undefined,
    };
    if (universe === 'immobilier') {
      e.propertyType = propertyType ? undefined : 'Choisissez le type de bien.';
      e.price = v('price').trim() ? undefined : 'Indiquez le prix.';
      e.photos = photos.length ? undefined : 'Ajoutez au moins une photo.';
    }
    if (universe === 'annonces') {
      e.type = v('type').trim().length < 2 ? 'Indiquez le type (concert, salon, formation…).' : undefined;
      e.eventDate = date === null ? 'Date au format JJ/MM/AAAA.' : undefined;
    }
    if (universe === 'emploi') {
      e.company = v('company').trim().length < 2 ? 'Indiquez l’entreprise ou l’agence.' : undefined;
      e.contract = contract ? undefined : 'Choisissez le type de contrat.';
      e.deadline = date === null ? 'Date au format JJ/MM/AAAA.' : undefined;
    }
    setErrors(e);
    if (Object.values(e).some(Boolean) || !phone) {
      setNotice('Vérifiez les champs en rouge.');
      return;
    }
    if (!account) {
      setLoginOpen(true);
      return;
    }
    const common = {
      title: v('title').trim(),
      city: city.trim(),
      description: v('description').trim(),
      phone,
      whatsapp: wa && wa !== phone ? wa : undefined,
    };
    const idempotencyKey = key([universe, common.title, common.description, phone]);
    const opt = (k: string) => v(k).trim() || undefined;
    const request =
      universe === 'immobilier'
        ? ({ universe, body: { ...common, idempotencyKey, propertyType: propertyType!, transaction, price: v('price').trim(), surface: opt('surface'), rooms: opt('rooms'), photos: photos.map((p) => p.base64) } } as const)
        : universe === 'annonces'
          ? ({ universe, body: { ...common, idempotencyKey, type: v('type').trim(), categoryId, location: opt('location'), eventDate: date || undefined, eventTime: opt('eventTime'), organizer: opt('organizer'), price: opt('price'), photos: photos.map((p) => p.base64) } } as const)
          : ({ universe, body: { ...common, idempotencyKey, company: v('company').trim(), contract: contract!, category: opt('category'), salary: opt('salary'), deadline: date || undefined, experience: opt('experience'), education: opt('education'), profile: opt('profile'), howToApply: opt('howToApply'), paymentMethod: method } } as const);
    publish.mutate(request, { onSuccess: setDone, onError: (err) => setNotice(err.message) });
  };

  if (done) {
    const text =
      done.status === 'published'
        ? 'Votre offre est en ligne.'
        : done.status === 'awaiting_payment'
          ? `Votre offre est enregistrée. Payez ${formatFcfa(done.payment?.total ?? 500)} depuis « Mes publications » : elle sera en ligne dès que LOCAPPCI aura vérifié le transfert.`
          : 'Votre annonce est envoyée. LOCAPPCI la vérifie et la met en ligne, en général sous 24 h.';
    return (
      <SafeAreaView edges={['top']} style={styles.fill}>
        <Header title={meta.title} onBack={goBack} />
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.sent} accessibilityRole="summary">
            <Feather name="check-circle" size={28} color={colors.brand.green} />
            <AppText variant="cardTitle">{done.status === 'awaiting_payment' ? 'Plus qu’une étape' : 'Merci !'}</AppText>
            <AppText variant="secondary" color={colors.text.body}>
              {text}
            </AppText>
          </View>
          <Button label="Mes publications" onPress={() => router.dismissTo('/publier')} />
        </ScrollView>
      </SafeAreaView>
    );
  }

  const field = (k: string, label: string, placeholder: string, extra: Partial<Parameters<typeof TextField>[0]> = {}) => (
    <TextField label={label} placeholder={placeholder} value={v(k)} onChangeText={set(k)} error={errors[k]} {...extra} />
  );

  return (
    <SafeAreaView edges={['top']} style={styles.fill}>
      <Header title={`Publier · ${meta.title}`} onBack={goBack} />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.fill}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {universe === 'emploi' && rights.data ? (
            <View style={[styles.banner, { backgroundColor: meta.tint }]}>
              <Feather name="info" size={18} color={meta.ink} />
              <AppText variant="meta" color={colors.text.body} style={styles.flex}>
                {rights.data.recruiter
                  ? 'Pass recruteur actif : votre offre sera en ligne tout de suite.'
                  : rights.data.credits > 0
                    ? `Vous avez ${rights.data.credits} publication${rights.data.credits > 1 ? 's' : ''} disponible${rights.data.credits > 1 ? 's' : ''} : votre offre sera en ligne tout de suite.`
                    : `Publication : ${formatFcfa(rights.data.price)} par transfert Wave ou Orange Money. L’offre est en ligne dès que LOCAPPCI a vérifié le paiement.`}
              </AppText>
            </View>
          ) : (
            <AppText variant="meta" color={colors.text.body}>
              LOCAPPCI vérifie votre annonce avant de la mettre en ligne. Vos numéros ne sont pas affichés publiquement.
            </AppText>
          )}
          {notice ? (
            <View style={styles.notice} accessibilityRole="alert">
              <Feather name="alert-circle" size={18} color={colors.status.danger} />
              <AppText variant="secondary" style={styles.flex}>
                {notice}
              </AppText>
            </View>
          ) : null}

          <SectionCard title="L’annonce">
            {field('title', universe === 'emploi' ? 'Poste' : 'Titre', universe === 'immobilier' ? 'Ex. Appartement 3 pièces à Cocody' : universe === 'emploi' ? 'Ex. Commercial terrain' : 'Ex. Concert de Noël', { maxLength: 120 })}

            {universe === 'immobilier' ? (
              <>
                <View style={styles.choices} accessibilityRole="radiogroup">
                  <OptionCard label="À louer" compact selected={transaction === 'à louer'} onSelect={() => setTransaction('à louer')} style={styles.flex} />
                  <OptionCard label="À vendre" compact selected={transaction === 'à vendre'} onSelect={() => setTransaction('à vendre')} style={styles.flex} />
                </View>
                <Choice label="Type de bien" error={errors.propertyType}>
                  {PROPERTY_TYPES.map((t) => (
                    <Chip key={t} label={t} active={propertyType === t} onPress={() => (setPropertyType(t), setErrors((x) => ({ ...x, propertyType: undefined })))} />
                  ))}
                </Choice>
                {field('price', transaction === 'à louer' ? 'Loyer (FCFA)' : 'Prix (FCFA)', transaction === 'à louer' ? 'Ex. 150 000 / mois' : 'Ex. 25 000 000')}
                <View style={styles.choices}>
                  <View style={styles.flex}>{field('surface', 'Surface (facultatif)', 'Ex. 120 m²')}</View>
                  <View style={styles.flex}>{field('rooms', 'Pièces (facultatif)', 'Ex. 3')}</View>
                </View>
              </>
            ) : null}

            {universe === 'annonces' ? (
              <>
                {field('type', 'Type', 'Ex. Concert, salon, formation')}
                {(eventCategories.data?.length ?? 0) > 0 ? (
                  <Choice label="Catégorie (facultatif)">
                    {eventCategories.data!.map((c) => (
                      <Chip key={c.id} label={c.name} active={categoryId === c.id} onPress={() => setCategoryId(categoryId === c.id ? undefined : c.id)} />
                    ))}
                  </Choice>
                ) : null}
                <View style={styles.choices}>
                  <View style={styles.flex}>{field('eventDate', 'Date', 'JJ/MM/AAAA', { keyboardType: 'numbers-and-punctuation' })}</View>
                  <View style={styles.flex}>{field('eventTime', 'Heure', 'Ex. 20h')}</View>
                </View>
                {field('location', 'Lieu (facultatif)', 'Ex. Palais de la Culture')}
                {field('organizer', 'Organisateur (facultatif)', 'Ex. LOCAPPCI Events')}
                {field('price', 'Prix (facultatif)', 'Ex. 5 000 FCFA, gratuit')}
              </>
            ) : null}

            {universe === 'emploi' ? (
              <>
                {field('company', 'Entreprise ou agence', 'Ex. Ivoire Distribution')}
                <Choice label="Type de contrat" error={errors.contract}>
                  {CONTRACTS.map((c) => (
                    <Chip key={c} label={c} active={contract === c} onPress={() => (setContract(c), setErrors((x) => ({ ...x, contract: undefined })))} />
                  ))}
                </Choice>
                {field('category', 'Catégorie (facultatif)', 'Ex. Commerce, informatique')}
                {field('salary', 'Salaire (facultatif)', 'Ex. 250 000 FCFA, à discuter')}
                <View style={styles.choices}>
                  <View style={styles.flex}>{field('experience', 'Expérience', 'Ex. 2 ans')}</View>
                  <View style={styles.flex}>{field('education', 'Niveau d’études', 'Ex. BTS')}</View>
                </View>
                {field('deadline', 'Date limite (facultatif)', 'JJ/MM/AAAA', { keyboardType: 'numbers-and-punctuation' })}
              </>
            ) : null}

            <TextField
              label={universe === 'immobilier' ? 'Ville / commune' : 'Ville'}
              placeholder="Ex. Cocody, Yopougon, San-Pedro"
              value={city}
              onChangeText={set('city')}
              error={errors.city}
            />
            {field('description', 'Description', universe === 'emploi' ? 'Les missions, le lieu, les horaires.' : 'Tous les détails utiles.', { multiline: true, maxLength: 4000 })}
            {universe === 'emploi' ? (
              <>
                {field('profile', 'Profil recherché (facultatif)', 'Compétences, qualités…', { multiline: true, maxLength: 3000 })}
                {field('howToApply', 'Comment postuler (facultatif)', 'Ex. CV et lettre de motivation', { multiline: true, maxLength: 1000 })}
              </>
            ) : null}
          </SectionCard>

          {universe !== 'emploi' ? (
            <SectionCard title={`Photos${universe === 'immobilier' ? '' : ' (facultatif)'} · ${MAX_PHOTOS} au plus`}>
              {photos.length ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photos}>
                  {photos.map((p, i) => (
                    <View key={p.uri + i}>
                      <Image source={{ uri: p.uri }} style={styles.photo} accessibilityLabel={`Photo ${i + 1}`} />
                      <Pressable style={styles.remove} accessibilityLabel={`Retirer la photo ${i + 1}`} onPress={() => setPhotos((x) => x.filter((_, j) => j !== i))}>
                        <AppText variant="caption" color={colors.text.inverse}>
                          ✕
                        </AppText>
                      </Pressable>
                    </View>
                  ))}
                </ScrollView>
              ) : null}
              <View style={styles.choices}>
                <Button label="Appareil photo" icon="camera" variant="outline" style={styles.flex} onPress={() => pick(true)} />
                <Button label="Galerie" icon="image" variant="outline" style={styles.flex} onPress={() => pick(false)} />
              </View>
              {errors.photos ? (
                <AppText variant="meta" color={colors.status.danger}>
                  {errors.photos}
                </AppText>
              ) : null}
            </SectionCard>
          ) : null}

          <SectionCard title="Vos coordonnées">
            <AppText variant="meta" color={colors.text.muted}>
              Pour que LOCAPPCI puisse vous joindre. Elles ne sont pas affichées dans l’appli.
            </AppText>
            {field('phone', 'Téléphone', PHONE_PLACEHOLDER, { keyboardType: 'phone-pad', autoComplete: 'tel' })}
            {field('whatsapp', 'WhatsApp (si différent)', 'Facultatif', { keyboardType: 'phone-pad' })}
          </SectionCard>

          {needsPayment ? (
            <SectionCard title="Paiement de la publication">
              <View style={styles.choices} accessibilityRole="radiogroup">
                <OptionCard label="Wave" compact selected={method === 'wave'} onSelect={() => setMethod('wave')} style={styles.flex} />
                <OptionCard label="Orange Money" compact selected={method === 'orange_money'} onSelect={() => setMethod('orange_money')} style={styles.flex} />
              </View>
            </SectionCard>
          ) : null}
        </ScrollView>
        <BottomActionBar>
          <Button
            label={needsPayment ? `Enregistrer et payer ${formatFcfa(rights.data!.price)}` : 'Publier'}
            loading={publish.isPending}
            disabled={!online}
            onPress={submit}
            style={styles.flex}
          />
        </BottomActionBar>
      </KeyboardAvoidingView>
      <LoginSheet visible={loginOpen} onClose={() => setLoginOpen(false)} />
    </SafeAreaView>
  );
}

function Header({ title, onBack }: { title: string; onBack: () => void }) {
  return (
    <View style={styles.header}>
      <IconButton icon="arrow-left" accessibilityLabel="Retour" bordered onPress={onBack} />
      <AppText variant="headerTitle" accessibilityRole="header" numberOfLines={1} style={styles.flex}>
        {title}
      </AppText>
    </View>
  );
}

function Choice({ label, error, children }: { label: string; error?: string; children: React.ReactNode }) {
  return (
    <View style={styles.group}>
      <AppText variant="secondaryStrong">{label}</AppText>
      <View style={styles.wrap}>{children}</View>
      {error ? (
        <AppText variant="meta" color={colors.status.danger}>
          {error}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: colors.surface.ground },
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.gutter, paddingVertical: space.sm },
  content: { padding: space.gutter, paddingTop: space.sm, gap: space.lg, paddingBottom: space.xxl },
  banner: { flexDirection: 'row', gap: space.sm, padding: space.md, borderRadius: radius.md, alignItems: 'flex-start' },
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
  choices: { flexDirection: 'row', gap: space.sm },
  group: { gap: space.sm },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  photos: { gap: space.sm },
  photo: { width: 96, height: 96, borderRadius: radius.md },
  remove: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 24,
    height: 24,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.overlay,
  },
});
