import * as Haptics from 'expo-haptics';

// Nem todo aparelho vibra (modo de pouca energia, iPad): sem vibração o botão funciona igual.
export const vibrarToque = () => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
export const vibrarErro = () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
