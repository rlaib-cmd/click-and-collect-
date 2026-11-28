import {
  memberConsentsSchema,
  type MemberConsentsDto,
  type MemberConsentsUpdate,
} from '@splash360/contracts';
import { messages } from '@splash360/i18n';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Redirect, router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { apiGet, apiPatch } from '@/api/client';
import { titleStyle } from '@/components/brand';
import { TAB_BAR_CLEARANCE } from '@/components/layout';
import { BackButton, ErrorState, Loading } from '@/components/ui';
import { formatAcceptedOn, legalHref, type LegalSection } from '@/loyalty/consents';
import { useLoyalty } from '@/loyalty/LoyaltyProvider';
import { useTenant } from '@/tenant/TenantProvider';

const t = messages.consents;

/**
 * Compte → Mes préférences (RGPD, ADR 0032) : offres par SMS et par e-mail, à retirer aussi
 * simplement qu'à donner (chaque changement est journalisé côté serveur), et documents acceptés.
 */
export default function PreferencesScreen() {
  const { palette, style, radii, config } = useTenant();
  const { member, memberLoading, memberToken } = useLoyalty();
  const insets = useSafeAreaInsets();
  const client = useQueryClient();
  const sub = config.tenant.subdomain;
  const key = ['loyalty-consents', sub, memberToken];
  const path = `/v1/tenants/${sub}/loyalty/me/consents`;

  const consents = useQuery({
    queryKey: key,
    queryFn: () =>
      apiGet(path, memberConsentsSchema, (input, init) =>
        fetch(input, { ...init, headers: { Authorization: `Bearer ${memberToken ?? ''}` } }),
      ),
    enabled: memberToken !== null,
  });
  const update = useMutation({
    mutationFn: (body: MemberConsentsUpdate) =>
      apiPatch(path, body, memberConsentsSchema, memberToken ?? ''),
    onSuccess: (next) => client.setQueryData(key, next),
  });

  if (memberLoading) return <Loading />;
  if (!member) return <Redirect href="/carte" />;

  const data: MemberConsentsDto | undefined = consents.data;
  const toggle = (label: string, value: boolean, body: (v: boolean) => MemberConsentsUpdate) => (
    <View style={[styles.switchRow, { borderColor: palette.border }]}>
      <Text style={[styles.switchLabel, { color: palette.text }]}>{label}</Text>
      <Switch
        accessibilityLabel={label}
        value={value}
        disabled={update.isPending}
        onValueChange={(v) => update.mutate(body(v))}
      />
    </View>
  );
  const docLink = (section: LegalSection, label: string) => (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.push(legalHref(section))}
      style={styles.link}
    >
      <Text style={{ color: palette.accent, textDecorationLine: 'underline' }}>{label}</Text>
    </Pressable>
  );

  return (
    <ScrollView
      style={{ backgroundColor: palette.background }}
      contentContainerStyle={[
        styles.page,
        { paddingTop: insets.top + 8, paddingBottom: TAB_BAR_CLEARANCE + insets.bottom },
      ]}
    >
      <BackButton color={palette.accent} />
      <Text
        style={[styles.h1, titleStyle(style), { color: palette.text }]}
        accessibilityRole="header"
      >
        {t.title}
      </Text>
      {consents.isPending ? <Loading /> : null}
      {consents.isError ? (
        <ErrorState message={t.loadError} onRetry={() => void consents.refetch()} />
      ) : null}
      {data ? (
        <>
          <View
            style={[styles.box, { backgroundColor: palette.surface, borderRadius: radii.card + 4 }]}
          >
            <Text style={[styles.h2, { color: palette.text }]} accessibilityRole="header">
              {t.communications}
            </Text>
            <Text style={{ color: palette.textMuted }}>
              {t.communicationsIntro(config.tenant.name)}
            </Text>
            {toggle(t.sms, data.marketingSms, (v) => ({ marketingSms: v }))}
            {toggle(t.email, data.marketingEmail, (v) => ({ marketingEmail: v }))}
            <Text style={{ color: palette.textMuted, fontSize: 13 }}>{t.pushHint}</Text>
            {update.isError ? (
              <Text style={{ color: palette.accent }} accessibilityRole="alert">
                {t.error}
              </Text>
            ) : null}
            {update.isSuccess ? (
              <Text
                style={{ color: palette.textMuted, fontSize: 13 }}
                accessibilityLiveRegion="polite"
              >
                {t.saved}
              </Text>
            ) : null}
          </View>

          <View
            style={[styles.box, { backgroundColor: palette.surface, borderRadius: radii.card + 4 }]}
          >
            <Text style={[styles.h2, { color: palette.text }]} accessibilityRole="header">
              {t.documents}
            </Text>
            <Text style={{ color: palette.text }}>
              {data.termsAcceptedAt
                ? t.termsAcceptedOn(formatAcceptedOn(data.termsAcceptedAt))
                : t.notRecorded}
            </Text>
            {docLink('cgu', t.termsLink)}
            {data.loyaltyRulesAcceptedAt ? (
              <Text style={{ color: palette.text }}>
                {t.loyaltyRulesAcceptedOn(formatAcceptedOn(data.loyaltyRulesAcceptedAt))}
              </Text>
            ) : null}
            {docLink('fidelite', t.loyaltyRulesLink)}
            {docLink('confidentialite', t.privacyLink)}
          </View>
        </>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { paddingHorizontal: 16, gap: 16, maxWidth: 560, width: '100%', alignSelf: 'center' },
  h1: { fontSize: 28, fontWeight: '900' },
  h2: { fontSize: 18, fontWeight: '800' },
  box: { padding: 16, gap: 10 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 52,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  switchLabel: { flex: 1, fontSize: 16, fontWeight: '600' },
  link: { minHeight: 44, justifyContent: 'center' },
});
