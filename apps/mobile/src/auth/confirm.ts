import { Alert } from 'react-native';

/** Action sensible : on demande confirmation avant de déconnecter. */
export function confirmLogout(logout: () => Promise<void>) {
  Alert.alert('Se déconnecter ?', 'Vous devrez saisir à nouveau votre mot de passe.', [
    { text: 'Annuler', style: 'cancel' },
    { text: 'Se déconnecter', style: 'destructive', onPress: () => void logout() },
  ]);
}
