import { Pressable, StyleSheet, View } from 'react-native';

import type { ServiceSummary } from '@/api';
import { AppText } from '@/components/AppText';
import { Tag } from '@/components/Badge';
import { ProductPhoto } from '@/components/ProductPhoto';
import { Skeleton } from '@/components/Skeleton';
import { colors, radius, space } from '@/theme';

const THUMB = 92;

/** Full-width service row: photo, name, price as typed by the prestataire, town · provider, category. */
export function ServiceRow({ item, onPress }: { item: ServiceSummary; onPress: () => void }) {
  const price = item.priceText ?? 'Prix à discuter';
  const place = [item.place, item.providerName].filter(Boolean).join(' · ');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${item.name}, ${price}, ${place}`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <View style={styles.thumb}>
        <ProductPhoto uri={item.coverUrl} iconSize={26} />
      </View>
      <View style={styles.texts}>
        <AppText variant="secondaryStrong" numberOfLines={2}>
          {item.name}
        </AppText>
        <AppText variant="bodyStrong" numberOfLines={1}>
          {price}
        </AppText>
        <AppText variant="caption" color={colors.text.muted} numberOfLines={1}>
          {place}
        </AppText>
        {item.categoryName ? <Tag label={item.categoryName} tone="green" /> : null}
      </View>
    </Pressable>
  );
}

export function ServiceRowSkeleton() {
  return (
    <View style={styles.row}>
      <Skeleton width={THUMB} height={THUMB} />
      <View style={[styles.texts, { gap: space.sm }]}>
        <Skeleton height={14} width="85%" />
        <Skeleton height={16} width="45%" />
        <Skeleton height={12} width="60%" />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: space.md,
    padding: 10,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.border.default,
    backgroundColor: colors.surface.card,
  },
  pressed: { opacity: 0.85 },
  thumb: {
    width: THUMB,
    height: THUMB,
    borderRadius: radius.sm,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  texts: { flex: 1, gap: space.xs, alignItems: 'flex-start' },
});
