import { LOYALTY_RULES_VERSION, PRIVACY_POLICY_VERSION, TERMS_VERSION } from '@splash360/core';
import { messages } from '@splash360/i18n';
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';
import { z } from 'zod';
import { apiGet } from '@/api/client';
import { useAmbassador } from '@/api/hooks';
import { Loading, PrimaryButton, Screen } from '@/components/ui';
import { titleStyle } from '@/components/brand';
import { formatVersion, legalSection, type LegalSection } from '@/loyalty/consents';
import { useLoyalty } from '@/loyalty/LoyaltyProvider';
import { useTenant } from '@/tenant/TenantProvider';

const t = messages.legal;

/**
 * Informations légales : conditions générales et mentions légales saisies par l'enseigne au
 * back-office, règlement du programme de fidélité et politique de confidentialité (ADR 0032, textes
 * à compléter), conditions Ambassadeur. `?section=cgu|fidelite|confidentialite` ouvre la page sur
 * la section demandée (liens des cases de l'inscription).
 */
export default function LegalScreen() {
  const { config, palette, style: brand } = useTenant();
  const { enabled: club } = useLoyalty();
  const sub = config.tenant.subdomain;
  const name = config.tenant.name;
  const target = legalSection(useLocalSearchParams<{ section?: string }>().section);
  const scroll = useRef<ScrollViewInstance>(null);
  const [offsets, setOffsets] = useState<Partial<Record<LegalSection, number>>>({});
  // Lot 17 : conditions du programme ambassadeur (analyse de la photo), s'il est actif.
  const ambassador = useAmbassador();
  const legal = useQuery({
    queryKey: ['legal', sub],
    queryFn: () => apiGet(`/v1/tenants/${sub}/legal`, z.object({ text: z.string().nullable() })),
  });
  const targetY = target ? offsets[target] : undefined;
  useEffect(() => {
    if (targetY !== undefined) scroll.current?.scrollTo({ y: targetY, animated: false });
  }, [targetY]);
  if (legal.isPending) return <Loading />;

  const section = (id: LegalSection, title: string, version: string, body: ReactNode) => (
    <View
      key={id}
      style={styles.section}
      onLayout={(e) => {
        const y = e.nativeEvent.layout.y;
        setOffsets((o) => (o[id] === y ? o : { ...o, [id]: y }));
      }}
    >
      <Text style={[styles.subtitle, { color: palette.text }]} accessibilityRole="header">
        {title}
      </Text>
      <Text style={{ color: palette.textMuted, fontSize: 13 }}>
        {t.version(formatVersion(version))}
      </Text>
      <Text style={{ color: palette.text, lineHeight: 22 }}>{body}</Text>
    </View>
  );

  return (
    <Screen>
      <ScrollView ref={scroll} contentContainerStyle={styles.content}>
        <Text
          style={[styles.title, titleStyle(brand), { color: palette.text }]}
          accessibilityRole="header"
        >
          {t.title}
        </Text>
        {section('cgu', t.sections.terms, TERMS_VERSION, legal.data?.text ?? t.pending(name))}
        {/* À compléter : règlement et politique définitifs (documents juridiques en attente). */}
        {club
          ? section('fidelite', t.sections.loyalty, LOYALTY_RULES_VERSION, t.loyaltyPending(name))
          : null}
        {section(
          'confidentialite',
          t.sections.privacy,
          PRIVACY_POLICY_VERSION,
          t.privacyPending(name),
        )}
        {ambassador.data?.enabled ? (
          <>
            <Text style={[styles.subtitle, { color: palette.text }]} accessibilityRole="header">
              {messages.ambassador.legalTitle}
            </Text>
            <Text style={{ color: palette.text, lineHeight: 22 }}>
              {messages.ambassador.legal(name)}
            </Text>
          </>
        ) : null}
        <PrimaryButton label={messages.product.close} onPress={() => router.back()} />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: 24, gap: 16 },
  title: { fontSize: 24, fontWeight: '700' },
  section: { gap: 6 },
  subtitle: { fontSize: 18, fontWeight: '700' },
});
