import { Pressable, StyleSheet, View } from 'react-native';

import type { ListingSummary } from '@/api';
import { AppText } from '@/components/AppText';
import { Tag } from '@/components/Badge';
import { ProductPhoto } from '@/components/ProductPhoto';
import { colors, radius, space } from '@/theme';

const THUMB = 92;

/** A property, job offer or event in a list: photo, name, short line, price, place, badge. */
export function ListingRow({ item, onPress }: { item: ListingSummary; onPress: () => void }) {
  const lines = [item.subtitle, item.priceText, item.place].filter(Boolean).join(', ');
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${item.name}${item.badge ? `, ${item.badge}` : ''}${lines ? `, ${lines}` : ''}`}
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <View style={styles.thumb}>
        <ProductPhoto uri={item.coverUrl} iconSize={26} />
      </View>
      <View style={styles.texts}>
        <AppText variant="secondaryStrong" numberOfLines={2}>
          {item.name}
        </AppText>
        {item.subtitle ? (
          <AppText variant="meta" color={colors.text.body} numberOfLines={1}>
            {item.subtitle}
          </AppText>
        ) : null}
        {item.priceText ? (
          <AppText variant="bodyStrong" numberOfLines={1}>
            {item.priceText}
          </AppText>
        ) : null}
        {item.place ? (
          <AppText variant="caption" color={colors.text.muted} numberOfLines={1}>
            {item.place}
          </AppText>
        ) : null}
        {item.badge ? <Tag label={item.badge} tone="neutral" /> : null}
      </View>
    </Pressable>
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
  thumb: { width: THUMB, height: THUMB, borderRadius: radius.sm, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  texts: { flex: 1, gap: space.xs, alignItems: 'flex-start' },
});
