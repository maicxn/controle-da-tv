import { StyleSheet, Text, View } from 'react-native';
import { LETRA_MAX, cor } from '../tema.ts';
import type { Aviso } from '../useControle.ts';

/** Nome e situação do aparelho. O aviso do momento ocupa o mesmo lugar, para nada se mexer. */
export function Titulo({ nome, estado, erro, aviso }: { nome: string; estado: string; erro: boolean; aviso: Aviso | null }) {
  return (
    <View style={estilos.titulo} accessibilityLiveRegion="polite">
      {aviso ? (
        <Text numberOfLines={2} maxFontSizeMultiplier={LETRA_MAX} style={[estilos.aviso, aviso.erro && { color: cor.erro }]}>
          {aviso.texto}
        </Text>
      ) : (
        <>
          <Text numberOfLines={1} maxFontSizeMultiplier={LETRA_MAX} style={estilos.nome}>{nome}</Text>
          <Text numberOfLines={1} maxFontSizeMultiplier={LETRA_MAX} style={[estilos.estado, erro && { color: cor.erro }]}>{estado}</Text>
        </>
      )}
    </View>
  );
}

const estilos = StyleSheet.create({
  titulo: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  nome: { color: cor.texto, fontSize: 17, fontWeight: '700' },
  estado: { color: cor.apagado, fontSize: 14 },
  aviso: { color: cor.texto, fontSize: 15, fontWeight: '600', textAlign: 'center' },
});
