import { router } from 'expo-router';

/** Ouvre « Commander » (onglet central) depuis l'accueil. */
export const goOrder = () => router.navigate('/commander');
