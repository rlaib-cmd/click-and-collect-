import { messages } from '@splash360/i18n';
import { Image } from 'expo-image';
import { StyleSheet, Text, View } from 'react-native';
import { titleStyle } from '@/components/brand';
import { PrimaryButton } from '@/components/ui';
import { displayHandle } from '@/lib/ambassador';
import { useTenant } from '@/tenant/TenantProvider';
import { InstagramHandleField } from './InstagramHandleField';
import { ambassadorStyles } from './styles';
import { TicketBadge } from './TicketBadge';
import { LinkButton } from './TicketStep';
import type { useAmbassadorFlow } from './useAmbassadorFlow';

const t = messages.ambassador;

type Flow = ReturnType<typeof useAmbassadorFlow>;

/**
 * Étape « story » : compte à taguer, compte Instagram du client, aperçu de la story, puis
 * « Partager sur Instagram » et « C'est publié ».
 */
export function StoryStep({
  instagramHandle,
  flow,
}: {
  instagramHandle: string;
  flow: Pick<
    Flow,
    | 'memberToken'
    | 'created'
    | 'story'
    | 'setStep'
    | 'toast'
    | 'error'
    | 'share'
    | 'published'
    | 'sending'
  >;
}) {
  const { config, palette, style, radii } = useTenant();
  const { story } = flow;
  return (
    <>
      <Text style={[ambassadorStyles.h1, titleStyle(style), { color: palette.text }]}>
        {t.previewTitle}
      </Text>
      {flow.created ? <TicketBadge ticketRef={flow.created.ticketRef} /> : null}
      <View
        style={[styles.account, { backgroundColor: palette.surface, borderColor: palette.primary }]}
      >
        <Text style={{ color: palette.text, fontWeight: '700' }}>{t.accountTitle}</Text>
        <Text selectable style={[ambassadorStyles.handle, { color: palette.accent }]}>
          {displayHandle(instagramHandle)}
        </Text>
        <Text style={{ color: palette.textMuted }}>{t.steps.tagHint}</Text>
      </View>
      <InstagramHandleField memberToken={flow.memberToken} />
      {story ? (
        <>
          <Image
            source={{ uri: story.url }}
            style={[ambassadorStyles.preview, { borderRadius: radii.card }]}
            contentFit="contain"
            accessibilityLabel={t.previewTitle}
          />
          <LinkButton label={t.editPhoto} onPress={() => flow.setStep('photo')} />
        </>
      ) : (
        <Text style={{ color: palette.textMuted }}>{t.appOnly(config.tenant.name)}</Text>
      )}
      {flow.toast ? (
        <View
          accessibilityLiveRegion="polite"
          style={[styles.toast, { backgroundColor: palette.text }]}
        >
          <Text style={{ color: palette.background, fontWeight: '700' }}>{flow.toast}</Text>
        </View>
      ) : null}
      {flow.error ? <Text style={{ color: palette.accent }}>{flow.error}</Text> : null}
      <PrimaryButton label={t.shareInstagram} onPress={flow.share} />
      <PrimaryButton
        label={flow.sending ? t.sending : t.shared}
        disabled={flow.sending}
        onPress={flow.published}
      />
    </>
  );
}

const styles = StyleSheet.create({
  account: { padding: 16, gap: 6, borderLeftWidth: 4, borderRadius: 12 },
  toast: { borderRadius: 12, paddingVertical: 12, paddingHorizontal: 16 },
});
