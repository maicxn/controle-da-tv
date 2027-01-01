import { StyleSheet, Text, View } from 'react-native';
import type { Tecla as NomeTecla } from '../rede/clienteTv.ts';
import { cor } from '../tema.ts';
import { Icone, TeclaSolta, type NomeIcone } from './Botao.tsx';
import { Superficie } from './Vidro.tsx';

type Seta = { tecla: NomeTecla; rotulo: string; icone: NomeIcone };

// As teclas são giradas 45°: cada quarto do disco vira uma fatia inteira, sem cantos mortos.
const LINHAS: Seta[][] = [
  [
    { tecla: 'Up', rotulo: 'Cima', icone: 'chevron-up' },
    { tecla: 'Right', rotulo: 'Direita', icone: 'chevron-right' },
  ],
  [
    { tecla: 'Left', rotulo: 'Esquerda', icone: 'chevron-left' },
    { tecla: 'Down', rotulo: 'Baixo', icone: 'chevron-down' },
  ],
];

/** Um disco só de vidro, com as cinco teclas dentro dele. */
export function Direcional({ tamanho, enviar }: { tamanho: number; enviar: (t: NomeTecla) => Promise<boolean> }) {
  const meio = tamanho * 0.4;
  return (
    <Superficie interativa raio={tamanho / 2} estilo={{ width: tamanho, height: tamanho, alignSelf: 'center', alignItems: 'center', justifyContent: 'center' }}>
      <View style={[estilos.disco, { borderRadius: tamanho / 2 }]}>
        {LINHAS.map((linha, i) => (
          <View key={i} style={estilos.linha}>
            {linha.map(s => (
              <TeclaSolta key={s.tecla} rotulo={s.rotulo} repetir acao={() => enviar(s.tecla)} estilo={estilos.fatia}>
                <View style={estilos.desgirar}>
                  <Icone nome={s.icone} tamanho={40} />
                </View>
              </TeclaSolta>
            ))}
          </View>
        ))}
      </View>
      {/* O vão em volta do OK não aciona nada: evita a seta errada. */}
      <View style={[estilos.aro, { width: meio + 16, height: meio + 16, borderRadius: meio }]}>
        <TeclaSolta rotulo="OK" acao={() => enviar('Select')} estilo={{ width: meio, height: meio, borderRadius: meio / 2, overflow: 'hidden' }}>
          <View style={[estilos.ok, { borderRadius: meio / 2 }]}>
            <Text allowFontScaling={false} style={estilos.textoOk}>OK</Text>
          </View>
        </TeclaSolta>
      </View>
    </Superficie>
  );
}

const estilos = StyleSheet.create({
  disco: { ...StyleSheet.absoluteFill, overflow: 'hidden', transform: [{ rotate: '45deg' }] },
  linha: { flex: 1, flexDirection: 'row' },
  fatia: { flex: 1 },
  desgirar: { transform: [{ rotate: '-45deg' }] },
  aro: { alignItems: 'center', justifyContent: 'center' },
  ok: {
    ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center',
    backgroundColor: cor.destaque, borderWidth: 1, borderColor: cor.linha,
  },
  textoOk: { color: cor.texto, fontSize: 24, fontWeight: '700' },
});
