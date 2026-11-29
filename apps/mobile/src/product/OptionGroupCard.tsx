import type { OptionGroupDto } from '@splash360/contracts';
import { messages } from '@splash360/i18n';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { titleStyle } from '@/components/brand';
import { cardBackground } from '@/components/ui';
import { formatSupplement } from '@/lib/format';
import { groupDepth } from '@/menu/selection';
import { useTenant } from '@/tenant/TenantProvider';
import { groupHint } from './groupHint';
import { StepButton } from './StepButton';
import { productStyles } from './styles';

type OptionDto = OptionGroupDto['options'][number];

/** Retrait d'une étape imbriquée par niveau (formules Splash360, jusqu'à trois niveaux). */
const NESTED_INDENT = 16;

/**
 * Groupe d'options de la fiche produit : titre, « Obligatoire » ou « Facultatif », consigne, puis
 * une ligne par option : bouton radio (un seul choix), case à cocher (plusieurs), ou compteur
 * quand une même option peut être prise plusieurs fois (`max_par_produit` Splash360).
 */
export function OptionGroupCard({
  group,
  chosen,
  countOf,
  onToggle,
  onStep,
}: {
  group: OptionGroupDto;
  /** Options cochées du groupe. */
  chosen: readonly string[];
  /** Nombre de fois qu'une option est prise (groupes à compteur). */
  countOf: (optionId: string) => number;
  onToggle: (optionId: string) => void;
  onStep: (optionId: string, delta: 1 | -1) => void;
}) {
  const { palette, style: brand } = useTenant();
  // Même option plusieurs fois (`max_par_produit` Splash360) : un compteur par option.
  const stepper = group.maxPerOption > 1;
  return (
    <View
      style={[
        productStyles.group,
        productStyles.groupCard,
        { backgroundColor: cardBackground(palette), borderColor: palette.border },
        groupDepth(group) > 0
          ? [styles.nested, { paddingLeft: NESTED_INDENT * groupDepth(group) }]
          : null,
      ]}
      accessibilityRole={stepper ? undefined : 'radiogroup'}
    >
      <View style={styles.groupHead}>
        <Text style={[productStyles.groupTitle, titleStyle(brand), { color: palette.text }]}>
          {group.name}
        </Text>
        <Text
          style={[
            styles.badge,
            {
              backgroundColor: group.required ? palette.primary : palette.surface,
              color: group.required ? palette.onPrimary : palette.textMuted,
            },
          ]}
        >
          {group.required ? messages.product.required : messages.product.optional}
        </Text>
      </View>
      <Text style={{ color: palette.textMuted }}>{groupHint(group)}</Text>
      {group.options.map((option) =>
        stepper ? (
          <OptionStepperRow
            key={option.id}
            option={option}
            count={countOf(option.id)}
            onStep={(delta) => onStep(option.id, delta)}
          />
        ) : (
          <OptionChoiceRow
            key={option.id}
            option={option}
            single={group.max === 1}
            checked={chosen.includes(option.id)}
            onPress={() => onToggle(option.id)}
          />
        ),
      )}
    </View>
  );
}

/** Prix de l'option (« + 1,00 € ») ou « Indisponible ». */
function OptionPrice({ option }: { option: OptionDto }) {
  const { palette } = useTenant();
  return (
    <Text style={{ color: palette.textMuted }}>
      {option.available ? (formatSupplement(option.priceCents) ?? '') : messages.menu.unavailable}
    </Text>
  );
}

/** Option à compteur : nom, prix, « − », nombre, « + ». */
function OptionStepperRow({
  option,
  count,
  onStep,
}: {
  option: OptionDto;
  count: number;
  onStep: (delta: 1 | -1) => void;
}) {
  const { palette } = useTenant();
  return (
    <View
      style={[styles.option, { borderColor: palette.border, opacity: option.available ? 1 : 0.45 }]}
      accessibilityLabel={messages.product.optionQuantity(option.name, count)}
    >
      <Text style={[styles.optionName, { color: palette.text }]}>{option.name}</Text>
      <OptionPrice option={option} />
      {option.available ? (
        <>
          <StepButton
            label="−"
            a11y={messages.product.decreaseOption(option.name)}
            onPress={() => onStep(-1)}
          />
          <Text style={[productStyles.qty, { color: palette.text }]}>{count}</Text>
          <StepButton
            label="+"
            a11y={messages.product.increaseOption(option.name)}
            onPress={() => onStep(1)}
          />
        </>
      ) : null}
    </View>
  );
}

/** Option à cocher : bouton radio (`single`) ou case à cocher, nom et prix. */
function OptionChoiceRow({
  option,
  single,
  checked,
  onPress,
}: {
  option: OptionDto;
  single: boolean;
  checked: boolean;
  onPress: () => void;
}) {
  const { palette } = useTenant();
  return (
    <Pressable
      accessibilityRole={single ? 'radio' : 'checkbox'}
      accessibilityState={{ checked, disabled: !option.available }}
      disabled={!option.available}
      onPress={onPress}
      style={[styles.option, { borderColor: palette.border, opacity: option.available ? 1 : 0.45 }]}
    >
      <View
        style={[
          single ? styles.radio : styles.checkbox,
          {
            borderColor: checked ? palette.accent : palette.textMuted,
            backgroundColor: checked ? palette.accent : 'transparent',
          },
        ]}
      />
      <Text style={[styles.optionName, { color: palette.text }]}>{option.name}</Text>
      <OptionPrice option={option} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  /** Étape imbriquée d'une formule : en retrait sous l'option qui l'ouvre. */
  nested: { marginTop: 8 },
  groupHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  badge: {
    flexShrink: 0,
    marginTop: 3,
    fontSize: 12,
    fontWeight: '700',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: 'hidden',
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 48,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2 },
  checkbox: { width: 22, height: 22, borderRadius: 5, borderWidth: 2 },
  optionName: { flex: 1, fontSize: 16 },
});
