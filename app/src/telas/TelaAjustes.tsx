import { useEffect, useRef, useState } from 'react';
import { BackHandler, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Network from 'expo-network';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Botao } from '../componentes/Botao.tsx';
import { Superficie } from '../componentes/Vidro.tsx';
import { PORTA_PC, PORTA_TV, enderecoCurto, normalizarEndereco, subRede, type Ajustes } from '../rede/enderecos.ts';
import { procurarTv, type TvAchada } from '../rede/procurarTv.ts';
import { RAIO, cor } from '../tema.ts';

const AJUDA_REDE = Platform.OS === 'ios'
  ? 'Confira se o iPhone está no mesmo Wi-Fi da TV e se a Rede Local está permitida em Ajustes > Privacidade e Segurança > Rede Local.'
  : 'Confira se o celular está no mesmo Wi-Fi da TV.';

type Props = { ajustes: Ajustes; salvar: (a: Ajustes) => Promise<void>; voltar: () => void; procurarJa: boolean };

export function TelaAjustes({ ajustes, salvar, voltar, procurarJa }: Props) {
  const margem = useSafeAreaInsets();
  const [tv, setTv] = useState(enderecoCurto(ajustes.tv, PORTA_TV));
  const [pc, setPc] = useState(enderecoCurto(ajustes.pc, PORTA_PC));
  const [serie, setSerie] = useState(ajustes.serie);
  const [avanco, setAvanco] = useState<number | null>(null);
  const [outras, setOutras] = useState<TvAchada[]>([]);
  const [recado, setRecado] = useState<{ texto: string; erro: boolean } | null>(null);
  const busca = useRef<AbortController | null>(null);

  useEffect(() => {
    const ouvinte = BackHandler.addEventListener('hardwareBackPress', () => {
      voltar();
      return true;
    });
    return () => ouvinte.remove();
  }, [voltar]);
  useEffect(() => () => busca.current?.abort(), []);

  const usar = (achada: TvAchada) => {
    setTv(enderecoCurto(achada.endereco, PORTA_TV));
    setSerie(achada.serie);
    setOutras([]);
    setRecado({ texto: `TV escolhida: ${achada.nome}. Toque em Salvar.`, erro: false });
  };

  const procurar = async () => {
    if (busca.current) {
      busca.current.abort();
      return;
    }
    const controle = new AbortController();
    busca.current = controle;
    setRecado(null);
    setOutras([]);
    setAvanco(0);
    try {
      const ip = await Network.getIpAddressAsync().catch(() => null);
      const subRedes = [subRede(ip), subRede(ajustes.tv)].filter(s => s !== null);
      const { certa, outras: demais } = await procurarTv({ subRedes, serie, cancelar: controle.signal, aoAvancar: setAvanco });
      if (controle.signal.aborted) return;
      if (certa) {
        usar(certa);
      } else if (demais.length) {
        setOutras(demais);
        setRecado({ texto: 'Não achei a sua TV, mas achei estas:', erro: false });
      } else {
        setRecado({ texto: `Nenhuma TV encontrada. ${AJUDA_REDE}`, erro: true });
      }
    } finally {
      busca.current = null;
      setAvanco(null);
    }
  };

  // Só na abertura da tela, quando se chega pelo botão "Procurar".
  useEffect(() => {
    if (procurarJa) void procurar();
  }, []);

  const concluir = async () => {
    const novaTv = normalizarEndereco(tv, PORTA_TV);
    const novoPc = normalizarEndereco(pc, PORTA_PC);
    if (!novaTv || !novoPc) {
      setRecado({ texto: `Endereço ${novaTv ? 'do PC' : 'da TV'} inválido. Exemplo: 192.168.0.10`, erro: true });
      return;
    }
    try {
      await salvar({ tv: novaTv, pc: novoPc, serie });
      voltar();
    } catch {
      setRecado({ texto: 'Não consegui salvar no aparelho. Tente de novo.', erro: true });
    }
  };

  const campo = (rotulo: string, valor: string, mudar: (v: string) => void) => (
    <View style={{ gap: 6 }}>
      <Text style={estilos.rotulo}>{rotulo}</Text>
      <Superficie>
        <TextInput
          accessibilityLabel={rotulo}
          value={valor}
          onChangeText={mudar}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'default'}
          keyboardAppearance="dark"
          returnKeyType="done"
          style={estilos.campo}
        />
      </Superficie>
    </View>
  );

  return (
    <ScrollView
      style={{ flex: 1 }}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      contentInsetAdjustmentBehavior="never"
      contentContainerStyle={[estilos.tela, { paddingTop: margem.top + 4, paddingBottom: margem.bottom + 16 }]}>
      <View style={estilos.topo}>
        <Botao rotulo="Voltar ao controle" icone="arrow-left" onPress={voltar} />
        <Text accessibilityRole="header" style={estilos.titulo}>Ajustes</Text>
      </View>

      {campo('Endereço da TV', tv, setTv)}
      <Botao
        rotulo={avanco === null ? 'Procurar TV' : 'Parar a busca'}
        texto={avanco === null ? 'Procurar TV' : `Procurando… ${Math.round(avanco * 100)}% (tocar para parar)`}
        icone={avanco === null ? 'magnify' : 'close'}
        onPress={() => void procurar()}
      />
      {recado && (
        <Text accessibilityLiveRegion="polite" style={[estilos.recado, recado.erro && { color: cor.erro }]}>{recado.texto}</Text>
      )}
      {outras.map(o => (
        <Botao
          key={o.endereco}
          rotulo={`Usar a TV ${o.nome} ${o.local}`}
          texto={[o.nome, o.local, enderecoCurto(o.endereco, PORTA_TV)].filter(Boolean).join(' · ')}
          icone="television"
          onPress={() => usar(o)}
        />
      ))}

      {campo('Endereço do PC (jogos)', pc, setPc)}

      <Botao rotulo="Salvar" texto="Salvar" icone="check" destaque onPress={() => void concluir()} estilo={{ height: 56, marginTop: 8 }} />
      <Text style={estilos.ajuda}>{AJUDA_REDE}</Text>
    </ScrollView>
  );
}

const estilos = StyleSheet.create({
  tela: { gap: 16, paddingHorizontal: 16, width: '100%', maxWidth: 480, alignSelf: 'center' },
  topo: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  titulo: { color: cor.texto, fontSize: 22, fontWeight: '700' },
  rotulo: { color: cor.apagado, fontSize: 15, fontWeight: '600' },
  campo: {
    minHeight: 52, borderRadius: RAIO, borderWidth: 1, borderColor: cor.linha,
    color: cor.texto, fontSize: 18, paddingHorizontal: 14,
  },
  recado: { color: cor.texto, fontSize: 15, lineHeight: 21 },
  ajuda: { color: cor.apagado, fontSize: 14, lineHeight: 20 },
});
