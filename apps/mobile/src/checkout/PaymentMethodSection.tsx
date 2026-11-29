import { messages } from '@splash360/i18n';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';
import { titleStyle } from '@/components/brand';
import { PaymentMethodCards } from '@/components/PaymentMethodCards';
import { useTenant } from '@/tenant/TenantProvider';
import { checkoutStyles } from './styles';

export type PaymentMethod = 'online' | 'on_site';

/**
 * « Comment veux-tu payer ? » (ADR 0010) : en ligne ou sur place (réservé aux membres du club) ;
 * rien à choisir pour une commande entièrement offerte.
 */
export function PaymentMethodSection({
  free,
  payment,
  method,
  isMember,
  onSelect,
}: {
  free: boolean;
  payment: { readonly online: boolean; readonly onSite: boolean };
  method: PaymentMethod;
  isMember: boolean;
  onSelect: (method: PaymentMethod) => void;
}) {
  const { palette, style: brand } = useTenant();
  return (
    <View style={checkoutStyles.section}>
      <Text style={[checkoutStyles.h2, titleStyle(brand), { color: palette.text }]}>
        {messages.pay.choose}
      </Text>
      {free ? (
        <Text style={{ color: palette.loyalty, fontWeight: '700' }}>{messages.pay.freeHint}</Text>
      ) : payment.online || payment.onSite ? (
        <PaymentMethodCards
          online={payment.online}
          onSite={payment.onSite}
          onSiteLocked={!isMember}
          selected={method}
          onSelect={onSelect}
        />
      ) : (
        <Text style={{ color: palette.accent }}>{messages.pay.onlineUnavailable}</Text>
      )}
      {!free && method === 'on_site' ? (
        <Text style={{ color: palette.textMuted }}>{messages.pay.onSiteHint}</Text>
      ) : null}
      {!free && method === 'on_site' && !isMember ? (
        <Pressable accessibilityRole="link" onPress={() => router.navigate('/carte')}>
          <Text style={{ color: palette.accent, fontWeight: '700' }}>
            {messages.pay.onSiteMembersOnly} →
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
