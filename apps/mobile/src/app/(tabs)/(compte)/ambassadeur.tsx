import { Redirect } from 'expo-router';
import { ScrollView, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AmbassadorProgress } from '@/ambassador/AmbassadorProgress';
import { IntroStep } from '@/ambassador/IntroStep';
import { PhotoStep } from '@/ambassador/PhotoStep';
import { SentStep } from '@/ambassador/SentStep';
import { StoryStep } from '@/ambassador/StoryStep';
import { TicketStep } from '@/ambassador/TicketStep';
import { useAmbassadorFlow } from '@/ambassador/useAmbassadorFlow';
import { TAB_BAR_CLEARANCE } from '@/components/layout';
import { BackButton, Loading, Screen } from '@/components/ui';
import { progressIndex } from '@/lib/ambassador';
import { useLoyalty } from '@/loyalty/LoyaltyProvider';

/**
 * Ambassadeur (lots 15 et 17, ADR 0019 et 0022) : ticket → photo du produit (analysée, jamais
 * conservée) avec le cadre de l'enseigne → story Instagram taguée. Une participation par achat,
 * enregistrée « en attente » : les points sont crédités après la mention et le délai de
 * vérification de l'enseigne. Le compte Instagram du client est mémorisé.
 */
export default function AmbassadorScreen() {
  const { member } = useLoyalty();
  const insets = useSafeAreaInsets();
  const flow = useAmbassadorFlow();
  const { program, step } = flow;

  if (!program.data) return <Loading />;
  if (!program.data.enabled) return <Redirect href="/" />;
  const { instagramHandle, bonusPoints } = program.data;
  const progress = progressIndex(step);

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + 8, paddingBottom: TAB_BAR_CLEARANCE + 24 },
        ]}
        keyboardShouldPersistTaps="handled"
      >
        <BackButton />
        {progress >= 0 ? <AmbassadorProgress progress={progress} /> : null}
        {step === 'intro' ? (
          <IntroStep
            instagramHandle={instagramHandle}
            bonusPoints={bonusPoints}
            isMember={member !== null}
            onStart={() => flow.setStep('ticket')}
          />
        ) : null}
        {step === 'ticket' ? <TicketStep flow={flow} /> : null}
        {step === 'photo' ? <PhotoStep flow={flow} /> : null}
        {step === 'story' ? <StoryStep instagramHandle={instagramHandle} flow={flow} /> : null}
        {step === 'sent' ? <SentStep created={flow.created} bonusPoints={bonusPoints} /> : null}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, gap: 14 },
});
