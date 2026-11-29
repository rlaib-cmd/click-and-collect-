import AsyncStorage from '@react-native-async-storage/async-storage';
import type { LoyaltyMemberDto } from '@splash360/contracts';
import { formatFrenchPhone } from '@splash360/core';
import { useEffect, useState } from 'react';

const CONTACT_KEY = 'contact';

export type Contact = { name: string; phone: string; email: string };

/**
 * Coordonnées du récapitulatif : reprises de la dernière commande sur cet appareil, complétées
 * par celles du membre du club connecté. `save` les garde pour la prochaine commande.
 */
export function useCheckoutContact(member: LoyaltyMemberDto | null) {
  const [contact, setContact] = useState<Contact>({ name: '', phone: '', email: '' });

  useEffect(() => {
    AsyncStorage.getItem(CONTACT_KEY)
      .then((raw) => {
        if (raw) setContact((c) => ({ ...c, ...(JSON.parse(raw) as Partial<Contact>) }));
      })
      .catch(() => undefined);
  }, []);
  // Membre du club : nom et e-mail préremplis.
  useEffect(() => {
    const m = member;
    if (m)
      setContact((c) => ({
        ...c,
        name: c.name || m.name,
        email: c.email || (m.email ?? ''),
        phone: c.phone || (m.phone ? formatFrenchPhone(m.phone) : ''),
      }));
  }, [member]);

  const save = (value: Contact) => {
    AsyncStorage.setItem(CONTACT_KEY, JSON.stringify(value)).catch(() => undefined);
  };

  return { contact, setContact, save };
}
