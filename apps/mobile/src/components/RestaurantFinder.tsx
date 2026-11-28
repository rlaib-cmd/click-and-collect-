import type { RestaurantDto } from '@splash360/contracts';
import { messages } from '@splash360/i18n';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useAddressSearch } from '@/api/hooks';
import { formatDistance, sortByDistance, type GeoPoint } from '@/lib/distance';
import { locateMe } from '@/location/locate';
import { useTenant } from '@/tenant/TenantProvider';
import { Icon } from './icons';
import { Card, cardBackground, onInk, radius, space, strongText } from './ui';

const f = messages.finder;

interface Origin {
  readonly point: GeoPoint;
  readonly label: string;
}

/**
 * Choix du restaurant façon McDonald's / Burger King : « Autour de moi » (géolocalisation demandée
 * au geste), adresse ou ville tapée (géocodeur via l'API), ou la liste complète. Les restaurants
 * sont triés par distance dès qu'une position est connue ; ceux sans position restent à la fin.
 */
export function RestaurantFinder({
  restaurants,
  selectedId,
  onChoose,
}: {
  restaurants: readonly RestaurantDto[];
  selectedId: string | null;
  onChoose: (restaurantId: string) => void;
}) {
  const { palette, radii, style } = useTenant();
  const [origin, setOrigin] = useState<Origin | null>(null);
  const [locating, setLocating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [typing, setTyping] = useState(false);
  const search = useAddressSearch(typing ? query : '', 'place');
  const suggestions = search.data ?? [];
  const sorted = sortByDistance(restaurants, origin?.point ?? null);

  const nearMe = async () => {
    setLocating(true);
    setNotice(null);
    const result = await locateMe();
    setLocating(false);
    if (result.ok) {
      setOrigin({ point: result.point, label: f.nearYou });
      setQuery('');
      setTyping(false);
    } else {
      setNotice(result.reason === 'denied' ? f.denied : f.unavailable);
    }
  };

  return (
    <View style={styles.finder}>
      <Pressable
        accessibilityRole="button"
        onPress={() => void nearMe()}
        disabled={locating}
        style={({ pressed }) => [
          styles.nearMe,
          {
            backgroundColor: palette.text,
            borderRadius: radii.button,
            opacity: pressed ? 0.85 : 1,
          },
        ]}
      >
        {locating ? (
          <ActivityIndicator color={onInk(palette)} />
        ) : (
          <Icon name="pin" color={onInk(palette)} size={20} />
        )}
        <Text style={[styles.nearMeText, strongText(style), { color: onInk(palette) }]}>
          {locating ? f.locating : f.nearMe}
        </Text>
      </Pressable>

      <View>
        <TextInput
          value={query}
          onChangeText={(text) => {
            setQuery(text);
            setTyping(true);
          }}
          placeholder={f.searchPlaceholder}
          placeholderTextColor={palette.textMuted}
          accessibilityLabel={f.searchLabel}
          autoCorrect={false}
          returnKeyType="search"
          style={[
            styles.input,
            {
              backgroundColor: cardBackground(palette),
              borderColor: palette.border,
              color: palette.text,
              borderRadius: radii.button,
            },
          ]}
        />
        {typing && query.trim().length >= 3 ? (
          <Card style={styles.suggestions}>
            {search.isPending ? (
              <ActivityIndicator style={styles.suggestion} />
            ) : suggestions.length === 0 ? (
              <Text style={[styles.suggestion, { color: palette.textMuted }]}>{f.noResult}</Text>
            ) : (
              suggestions.map((s, i) => (
                <Pressable
                  key={`${s.label}-${i}`}
                  accessibilityRole="button"
                  disabled={s.latitude === null || s.longitude === null}
                  onPress={() => {
                    if (s.latitude === null || s.longitude === null) return;
                    setOrigin({
                      point: { latitude: s.latitude, longitude: s.longitude },
                      label: s.label,
                    });
                    setQuery(s.label);
                    setTyping(false);
                    setNotice(null);
                  }}
                  style={[
                    styles.suggestion,
                    i > 0
                      ? { borderTopWidth: StyleSheet.hairlineWidth, borderColor: palette.border }
                      : null,
                  ]}
                >
                  <Icon name="pin" color={palette.textMuted} size={18} />
                  <Text style={[styles.suggestionText, { color: palette.text }]} numberOfLines={1}>
                    {s.label}
                  </Text>
                </Pressable>
              ))
            )}
          </Card>
        ) : null}
      </View>

      {notice ? (
        <Text style={[styles.notice, { color: palette.text }]} accessibilityRole="alert">
          {notice}
        </Text>
      ) : null}

      {origin ? (
        <View style={styles.originRow}>
          <Text style={[styles.origin, { color: palette.textMuted }]} numberOfLines={1}>
            {origin.label === f.nearYou ? f.nearYou : f.from(origin.label)}
          </Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={f.clearLabel}
            onPress={() => {
              setOrigin(null);
              setQuery('');
            }}
            hitSlop={8}
            style={styles.clear}
          >
            <Text style={[styles.clearText, { color: palette.text }]}>{f.clear}</Text>
          </Pressable>
        </View>
      ) : null}

      <View style={styles.list}>
        {sorted.map(({ item: r, meters }) => {
          const selected = r.id === selectedId;
          const distance = meters === null ? null : formatDistance(meters);
          return (
            <Card
              key={r.id}
              style={[
                styles.restaurant,
                selected ? { borderColor: palette.text, borderWidth: 2 } : {},
              ]}
            >
              <View style={styles.restaurantText}>
                <Text style={[styles.name, strongText(style), { color: palette.text }]}>
                  {r.name}
                </Text>
                <Text style={{ color: palette.textMuted }} numberOfLines={1}>
                  {r.addressLine}, {r.postalCode} {r.city}
                </Text>
                <View style={styles.meta}>
                  {distance ? (
                    <Text style={[styles.distance, { color: palette.text }]} numberOfLines={1}>
                      {distance}
                    </Text>
                  ) : null}
                  <View
                    style={[
                      styles.dot,
                      { backgroundColor: r.status === 'active' ? palette.primary : palette.border },
                    ]}
                  />
                  <Text style={[styles.status, { color: palette.textMuted }]} numberOfLines={1}>
                    {r.status === 'active' ? f.open : f.paused}
                  </Text>
                </View>
              </View>
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ checked: selected }}
                accessibilityLabel={f.chooseLabel(r.name, distance)}
                onPress={() => onChoose(r.id)}
                style={({ pressed }) => [
                  styles.choose,
                  {
                    borderRadius: radius.pill,
                    backgroundColor: selected ? palette.text : palette.primary,
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}
              >
                {selected ? <Icon name="check" color={onInk(palette)} size={16} /> : null}
                <Text
                  style={[
                    styles.chooseText,
                    { color: selected ? onInk(palette) : palette.onPrimary },
                  ]}
                >
                  {selected ? f.chosen : f.choose}
                </Text>
              </Pressable>
            </Card>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  finder: { gap: space.md },
  nearMe: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  nearMeText: { fontSize: 17 },
  input: { borderWidth: 1, minHeight: 50, paddingHorizontal: space.lg, fontSize: 16 },
  suggestions: { marginTop: space.xs, overflow: 'hidden' },
  suggestion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 48,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  suggestionText: { flex: 1, fontSize: 15 },
  notice: { fontSize: 14, lineHeight: 20 },
  originRow: { flexDirection: 'row', alignItems: 'center', gap: space.sm },
  origin: { flex: 1, fontSize: 14 },
  clear: { minHeight: 44, justifyContent: 'center' },
  clearText: { fontWeight: '700', textDecorationLine: 'underline' },
  list: { gap: space.md },
  restaurant: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg },
  restaurantText: { flex: 1, gap: 3 },
  name: { fontSize: 17 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  distance: { fontSize: 14, fontWeight: '800', marginRight: 4, flexShrink: 0 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  status: { fontSize: 13, flexShrink: 1 },
  choose: {
    minHeight: 44,
    minWidth: 88,
    paddingHorizontal: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  chooseText: { fontSize: 15, fontWeight: '800' },
});
