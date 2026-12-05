import { messages } from '@splash360/i18n';
import { Image } from 'expo-image';
import { Text } from 'react-native';
import { titleStyle } from '@/components/brand';
import { PrimaryButton } from '@/components/ui';
import { photoFeedback } from '@/lib/ambassador';
import { useTenant } from '@/tenant/TenantProvider';
import { ambassadorStyles } from './styles';
import type { useAmbassadorFlow } from './useAmbassadorFlow';

const t = messages.ambassador;

type Flow = ReturnType<typeof useAmbassadorFlow>;

/**
 * Étape « photo » (applications seulement) : photo du produit reconnue sur le téléphone, jamais
 * envoyée (lot 30, ADR 0039) ; « Reprendre la photo » si on n'y voit pas à manger, « Suivant »
 * sinon.
 */
export function PhotoStep({
  flow,
}: {
  flow: Pick<Flow, 'story' | 'photo' | 'analyzing' | 'choosePhoto' | 'setStep' | 'error'>;
}) {
  const { config, palette, style, radii } = useTenant();
  const brand = config.tenant.name;
  const { story, photo } = flow;
  const feedback = photo ? photoFeedback(photo.verdict) : null;
  return (
    <>
      <Text style={[ambassadorStyles.h1, titleStyle(style), { color: palette.text }]}>
        {t.steps.photo}
      </Text>
      <Text style={{ color: palette.textMuted }}>{t.steps.photoHint(brand)}</Text>
      {story ? (
        <Image
          source={{ uri: story.url }}
          style={[ambassadorStyles.preview, { borderRadius: radii.card }]}
          contentFit="contain"
          accessibilityLabel={t.previewTitle}
        />
      ) : null}
      {flow.analyzing ? (
        <Text style={{ color: palette.textMuted }}>{t.analyzing}</Text>
      ) : feedback ? (
        <Text
          accessibilityLiveRegion="polite"
          style={{
            color: feedback.blocking ? palette.accent : palette.text,
            fontWeight: '700',
          }}
        >
          {feedback.text}
        </Text>
      ) : null}
      {flow.error ? <Text style={{ color: palette.accent }}>{flow.error}</Text> : null}
      <Text style={{ color: palette.textMuted, fontSize: 13 }}>{t.consent}</Text>
      <PrimaryButton
        label={story ? t.retakePhoto : t.takePhoto}
        disabled={flow.analyzing}
        onPress={() => void flow.choosePhoto()}
      />
      {story && photo && !feedback?.blocking ? (
        <PrimaryButton label={t.next} onPress={() => flow.setStep('story')} />
      ) : null}
    </>
  );
}
