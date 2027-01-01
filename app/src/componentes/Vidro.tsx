import { useSyncExternalStore, type ReactNode } from 'react';
import { GlassContainer, GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { AccessibilityInfo, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { RAIO, cor } from '../tema.ts';

const temVidro = Platform.OS === 'ios' && isLiquidGlassAvailable() && isGlassEffectAPIAvailable();

// O iOS não conta "Reduzir transparência" na resposta acima.
let reduzida = false;
const ouvintes = new Set<() => void>();
if (temVidro) {
  const mudou = (valor: boolean) => {
    reduzida = valor;
    ouvintes.forEach(f => f());
  };
  AccessibilityInfo.addEventListener('reduceTransparencyChanged', mudou);
  void AccessibilityInfo.isReduceTransparencyEnabled().then(mudou).catch(() => {});
}
const ouvir = (f: () => void) => {
  ouvintes.add(f);
  return () => void ouvintes.delete(f);
};

/** Se o Liquid Glass do iOS 26 ou mais novo pode ser usado agora. */
export const useVidro = () => useSyncExternalStore(ouvir, () => temVidro && !reduzida, () => false);

type PropsSuperficie = {
  /** Reage ao dedo, como os botões do iOS. Não muda depois de montada. */
  interativa?: boolean;
  /** Só para o botão principal da tela. */
  destaque?: boolean;
  raio?: number;
  estilo?: StyleProp<ViewStyle>;
  children: ReactNode;
};

/**
 * Toda placa do app: vidro nativo ou, sem ele, cor opaca.
 * Não ponha uma dentro da outra nem opacidade nela ou nos pais: o vidro some. O conteúdo pode ter.
 */
export function Superficie({ interativa = false, destaque, raio = RAIO, estilo, children }: PropsSuperficie) {
  const vidro = useVidro();
  if (!vidro) {
    const fundo = destaque ? cor.teclaDestaque : interativa ? cor.tecla : cor.placa;
    return <View style={[{ borderRadius: raio, overflow: 'hidden', backgroundColor: fundo }, estilo]}>{children}</View>;
  }
  return (
    <GlassView
      colorScheme="dark"
      isInteractive={interativa}
      tintColor={destaque ? cor.destaque : undefined}
      style={[{ borderRadius: raio }, estilo]}>
      {children}
    </GlassView>
  );
}

/** Junta vidros vizinhos num desenho só. A distância é menor que o vão entre eles: parados, não se fundem. */
export function Grupo({ estilo, children }: { estilo?: StyleProp<ViewStyle>; children: ReactNode }) {
  return useVidro()
    ? <GlassContainer spacing={6} style={estilo}>{children}</GlassContainer>
    : <View style={estilo}>{children}</View>;
}

/** Luz suave, como a da tela da TV: sem algo atrás, o vidro não aparece. Sem vidro, cor lisa, para as placas se destacarem. */
export function Fundo({ children }: { children: ReactNode }) {
  return <View style={[estilos.fundo, useVidro() && estilos.luz]}>{children}</View>;
}

const estilos = StyleSheet.create({
  fundo: { flex: 1, backgroundColor: cor.fundo },
  luz: {
    backgroundImage:
      'radial-gradient(circle at 75% 0%, #36424F 0%, #1E262F 35%, #10131700 70%), '
      + 'radial-gradient(circle at 15% 100%, #2B3744 0%, #10131700 55%)',
  },
});
