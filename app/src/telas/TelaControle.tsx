import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Botao, Icone, Tecla, type NomeIcone } from '../componentes/Botao.tsx';
import { Direcional } from '../componentes/Direcional.tsx';
import { PainelTexto } from '../componentes/PainelTexto.tsx';
import { Prateleira } from '../componentes/Prateleira.tsx';
import { Titulo } from '../componentes/Titulo.tsx';
import { Grupo } from '../componentes/Vidro.tsx';
import type { Tecla as NomeTecla } from '../rede/clienteTv.ts';
import { cor } from '../tema.ts';
import type { Controle, EstadoTv, Pendente } from '../useControle.ts';

function situacao(tv: EstadoTv) {
  if (tv === undefined) return 'Procurando a TV…';
  if (tv === null) return 'Sem contato com a TV';
  return tv.ligada ? 'Ligada' : 'Em espera';
}

/** Ocupa o lugar dos atalhos do meio: fica ao alcance do polegar e nada muda de posição. */
function Cancelar({ pendente, onPress }: { pendente: Pendente; onPress: () => void }) {
  const falta = () => Math.max(0, Math.ceil((pendente.ate - Date.now()) / 1000));
  const [segundos, setSegundos] = useState(falta);
  useEffect(() => {
    setSegundos(falta());
    const relogio = setInterval(() => setSegundos(falta()), 250);
    return () => clearInterval(relogio);
  }, [pendente]);
  return (
    <Botao
      rotulo="Cancelar o desligamento"
      texto={`Cancelar (${segundos} s)`}
      icone="close"
      tom={cor.erro}
      onPress={onPress}
      borda={cor.erro}
      estilo={estilos.metade}
    />
  );
}

export type AbrirAjustes = (modo: 'editar' | 'procurar') => void;

export function TelaControle({ c, abrirAjustes }: { c: Controle; abrirAjustes: AbrirAjustes }) {
  const margem = useSafeAreaInsets();
  const [alturaTela, setAlturaTela] = useState(0);
  const [alturaConteudo, setAlturaConteudo] = useState(0);
  const [digitando, setDigitando] = useState(false);

  // O resto da tela ocupa 416 px; o direcional fica com o que sobra, sem exagero. A margem de baixo inclui a barra de abas de vidro.
  const direcional = Math.max(200, Math.min(264, alturaTela - margem.top - margem.bottom - 416));
  const tv = c.infoTv;

  const tecla = (nome: NomeTecla, rotulo: string, icone: NomeIcone, repetir = false) => (
    <Tecla rotulo={rotulo} repetir={repetir} acao={() => c.tecla(nome)} raio={18} estilo={estilos.tecla}>
      <Icone nome={icone} />
    </Tecla>
  );

  return (
    <>
      <ScrollView
        style={{ flex: 1 }}
        onLayout={e => {
          // Zero é a tela escondida atrás da outra aba.
          if (e.nativeEvent.layout.height) setAlturaTela(e.nativeEvent.layout.height);
        }}
        onContentSizeChange={(_, altura) => setAlturaConteudo(altura)}
        scrollEnabled={alturaConteudo > alturaTela + 1}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={[estilos.tela, { paddingTop: margem.top + 4, paddingBottom: margem.bottom + 8 }]}>
        <View style={estilos.topo}>
          <Botao
            rotulo={tv ? (tv.ligada ? 'Desligar a TV' : 'Ligar a TV') : 'Ligar ou desligar a TV'}
            icone="power"
            tom={tv?.ligada ? cor.certo : cor.texto}
            desligado={!!c.ocupado}
            onPress={c.energia}
          />
          <Titulo nome={tv?.local ? `TV · ${tv.local}` : 'TV'} estado={situacao(tv)} erro={tv === null} aviso={c.aviso} />
          {tv === null
            ? <Botao rotulo="Procurar a TV" texto="Procurar" desligado={!!c.pendente} onPress={() => abrirAjustes('procurar')} />
            : <Botao rotulo="Ajustes" icone="cog-outline" desligado={!!c.pendente} onPress={() => abrirAjustes('editar')} />}
        </View>

        <Prateleira c={c} />

        <Grupo estilo={estilos.linha}>
          {c.pendente
            ? <Cancelar pendente={c.pendente} onPress={() => void c.cancelarDesligar()} />
            : (
              <>
                <Botao rotulo="Mostrar o PC na TV, HDMI 2" texto="HDMI 2" icone="monitor" desligado={!!c.ocupado} onPress={c.abrirPc} estilo={estilos.metade} />
                <Botao rotulo="Abrir a nossa tela na TV" texto="Nossa tela" icone="television-classic" desligado={!!c.ocupado} onPress={c.abrirNossaTela} estilo={estilos.metade} />
                <Botao rotulo="Boa noite: desligar a TV e o PC" icone="weather-night" desligado={!!c.ocupado} onPress={c.menuDesligar} estilo={estilos.noite} />
              </>
            )}
        </Grupo>

        <Direcional tamanho={direcional} enviar={c.tecla} />

        <Grupo estilo={{ gap: 10 }}>
          <View style={estilos.linha}>
            {tecla('Back', 'Voltar', 'arrow-left')}
            {tecla('Home', 'Início', 'home-outline')}
            {tecla('Info', 'Opções', 'asterisk')}
            {tecla('Play', 'Tocar ou pausar', 'play-pause')}
          </View>
          <View style={estilos.linha}>
            {tecla('VolumeMute', 'Mudo', 'volume-off')}
            {tecla('VolumeDown', 'Diminuir o volume', 'volume-minus', true)}
            {tecla('VolumeUp', 'Aumentar o volume', 'volume-plus', true)}
            <Botao
              rotulo="Digitar na TV"
              icone="keyboard-outline"
              tamanhoIcone={26}
              raio={18}
              onPress={() => setDigitando(true)}
              estilo={estilos.tecla}
            />
          </View>
        </Grupo>
      </ScrollView>
      {/* Fora da rolagem, que fecharia o teclado do iPhone a cada toque. */}
      <PainelTexto c={c} aberto={digitando} fechar={() => setDigitando(false)} />
    </>
  );
}

const estilos = StyleSheet.create({
  tela: { flexGrow: 1, justifyContent: 'space-between', gap: 8, width: '100%', maxWidth: 480, alignSelf: 'center' },
  topo: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, minHeight: 48 },
  linha: { flexDirection: 'row', gap: 10, paddingHorizontal: 16 },
  metade: { flex: 1, height: 52 },
  noite: { width: 56, height: 52 },
  tecla: { flex: 1, height: 58 },
});
