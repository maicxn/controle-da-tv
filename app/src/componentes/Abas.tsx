import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaInsetsContext, SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Tabs } from 'react-native-screens';
import { LETRA_MAX, cor } from '../tema.ts';
import { vibrarToque } from '../vibrar.ts';
import { Icone, type NomeIcone } from './Botao.tsx';
import { Fundo, useVidro } from './Vidro.tsx';

export type Aba = 'tv' | 'pc';

// Aba nova (o ar-condicionado, por exemplo): entra em Aba, aqui e em TelaInicial. "simbolo" é o ícone do iOS (SF Symbols).
const ABAS: { id: Aba; nome: string; rotulo: string; icone: NomeIcone; simbolo: string }[] = [
  { id: 'tv', nome: 'TV', rotulo: 'Controle da TV', icone: 'remote-tv', simbolo: 'av.remote.fill' },
  { id: 'pc', nome: 'PC', rotulo: 'Monitores e som do PC', icone: 'desktop-tower-monitor', simbolo: 'desktopcomputer' },
];

/** Cada tela recebe se a aba dela está aberta. */
type Telas = Record<Aba, (aberta: boolean) => ReactNode>;
type Props = { telas: Telas; atual: Aba; mudar: (a: Aba) => void };

export function Abas({ telas }: { telas: Telas }) {
  const [atual, setAtual] = useState<Aba>('tv');
  const mudar = (a: Aba) => {
    if (a === atual) return;
    vibrarToque();
    setAtual(a);
  };
  const Barra = useVidro() ? AbasDoSistema : AbasOpacas;
  return <Barra telas={telas} atual={atual} mudar={mudar} />;
}

/** A barra é a do próprio iOS: vidro, indicador e acessibilidade vêm dele. */
function AbasDoSistema({ telas, atual, mudar }: Props) {
  // Só a aba inicial: daí em diante quem guarda a escolha é o iOS, que avisa em onTabSelected.
  const [inicial] = useState({ selectedScreenKey: atual as string, baseProvenance: 0 });
  return (
    <Tabs.Host
      colorScheme="dark"
      navStateRequest={inicial}
      nativeContainerStyle={{ backgroundColor: cor.fundo }}
      ios={{ tabBarTintColor: cor.certo, tabBarMinimizeBehavior: 'never' }}
      onTabSelected={e => mudar(e.nativeEvent.selectedScreenKey as Aba)}>
      {ABAS.map(a => (
        <Tabs.Screen
          key={a.id}
          screenKey={a.id}
          title={a.nome}
          tabBarItemAccessibilityLabel={a.rotulo}
          ios={{ icon: { type: 'sfSymbol', name: a.simbolo }, overrideScrollViewContentInsetAdjustmentBehavior: false }}>
          {/* Medida aqui dentro, a margem de baixo já inclui a barra, que fica por cima da tela. */}
          <SafeAreaProvider>
            <Fundo>{telas[a.id](a.id === atual)}</Fundo>
          </SafeAreaProvider>
        </Tabs.Screen>
      ))}
    </Tabs.Host>
  );
}

function AbasOpacas({ telas, atual, mudar }: Props) {
  const margem = useSafeAreaInsets();
  return (
    <View style={{ flex: 1 }}>
      <SafeAreaInsetsContext.Provider value={{ ...margem, bottom: 0 }}>
        {ABAS.map(a => (
          <View key={a.id} style={{ flex: 1, display: a.id === atual ? 'flex' : 'none' }}>{telas[a.id](a.id === atual)}</View>
        ))}
      </SafeAreaInsetsContext.Provider>
      {/* A barra avança um pouco sobre a margem do iPhone para o controle não encolher. */}
      <View accessibilityRole="tablist" style={[estilos.barra, { paddingBottom: Math.max(0, margem.bottom - 10) }]}>
        {ABAS.map(a => {
          const ativa = a.id === atual;
          const tom = ativa ? cor.texto : cor.apagado;
          return (
            <Pressable
              key={a.id}
              accessibilityRole="tab"
              accessibilityLabel={a.rotulo}
              accessibilityState={{ selected: ativa }}
              onPress={() => mudar(a.id)}
              style={({ pressed }) => [estilos.aba, pressed && { opacity: 0.6 }]}>
              <View style={[estilos.marca, ativa && { backgroundColor: cor.tecla }]}>
                <Icone nome={a.icone} tamanho={22} tom={tom} />
                <Text maxFontSizeMultiplier={LETRA_MAX} style={[estilos.nome, { color: tom }]}>{a.nome}</Text>
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const estilos = StyleSheet.create({
  barra: { flexDirection: 'row', backgroundColor: cor.placa, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: cor.linha },
  aba: { flex: 1, height: 48, alignItems: 'center', justifyContent: 'center' },
  marca: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 36, paddingHorizontal: 20, borderRadius: 18 },
  nome: { fontSize: 15, fontWeight: '700' },
});
