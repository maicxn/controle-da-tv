import { Children, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Botao, Icone, type NomeIcone } from '../componentes/Botao.tsx';
import { Titulo } from '../componentes/Titulo.tsx';
import { Superficie } from '../componentes/Vidro.tsx';
import type { Monitor, Programa, Som } from '../rede/clientePc.ts';
import { LETRA_MAX, RAIO, cor } from '../tema.ts';
import type { Controle, EstadoPc } from '../useControle.ts';
import { usePc } from '../usePc.ts';
import { vibrarToque } from '../vibrar.ts';

const SITUACAO: Record<EstadoPc, string> = { procurando: 'Procurando o PC…', ligado: 'Ligado', ligando: 'Ligando o PC…', desligado: 'Desligado' };

function Secao({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <Text accessibilityRole="header" maxFontSizeMultiplier={LETRA_MAX} style={estilos.secao}>{titulo}</Text>
      {children}
    </View>
  );
}

/** Uma placa por seção, com as linhas dentro dela. */
function Painel({ opcoes, children }: { opcoes?: boolean; children: ReactNode }) {
  return (
    <Superficie>
      <View accessibilityRole={opcoes ? 'radiogroup' : undefined} style={estilos.recorte}>
        {Children.toArray(children).map((linha, i) => <View key={i} style={i > 0 && estilos.divisa}>{linha}</View>)}
      </View>
    </Superficie>
  );
}

function Textos({ nome, detalhe }: { nome: string; detalhe?: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Text numberOfLines={1} maxFontSizeMultiplier={LETRA_MAX} style={estilos.nome}>{nome}</Text>
      {detalhe && <Text numberOfLines={1} maxFontSizeMultiplier={LETRA_MAX} style={estilos.detalhe}>{detalhe}</Text>}
    </View>
  );
}

/** A linha inteira é o interruptor: dá para acertar sem olhar. */
function LinhaMonitor({ m, unico, mudando, travado, onPress }: {
  m: Monitor; unico: boolean; mudando: boolean; travado: boolean; onPress: () => void;
}) {
  const detalhe = unico ? 'Único ligado: fica assim' : !m.ligado ? 'Desligado' : m.principal ? 'Principal' : 'Ligado';
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={`${m.nome}, ${detalhe}`}
      accessibilityState={{ checked: m.ligado, disabled: travado || unico, busy: mudando }}
      disabled={travado || unico}
      onPress={() => {
        vibrarToque();
        onPress();
      }}
      style={({ pressed }) => [estilos.linha, { minHeight: 64 }, pressed && { backgroundColor: cor.toque }]}>
      <Icone nome={m.nome === 'TV' ? 'television' : m.ligado ? 'monitor' : 'monitor-off'} tom={m.ligado ? cor.texto : cor.apagado} />
      <Textos nome={m.nome} detalhe={detalhe} />
      {mudando
        ? <View style={estilos.girando}><ActivityIndicator color={cor.texto} /></View>
        : (
          <View style={[estilos.trilho, m.ligado && { backgroundColor: cor.certo }, unico && { opacity: 0.5 }]}>
            <View style={[estilos.bola, m.ligado && { alignSelf: 'flex-end', backgroundColor: cor.fundo }]} />
          </View>
        )}
    </Pressable>
  );
}

function Opcao({ nome, marcada, mudando, travado, onPress }: {
  nome: string; marcada: boolean; mudando: boolean; travado: boolean; onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={nome}
      accessibilityState={{ checked: marcada, disabled: travado, busy: mudando }}
      disabled={travado}
      onPress={() => {
        if (marcada) return;
        vibrarToque();
        onPress();
      }}
      style={({ pressed }) => [estilos.linha, pressed && { backgroundColor: cor.toque }]}>
      {mudando
        ? <View style={{ width: 26 }}><ActivityIndicator color={cor.texto} /></View>
        : <Icone nome={marcada ? 'radiobox-marked' : 'radiobox-blank'} tom={marcada ? cor.certo : cor.apagado} />}
      <Textos nome={nome} />
    </Pressable>
  );
}

/** Mostra onde o programa toca; tocar nele abre as opções. */
function LinhaPrograma({ p, som, aberto, abrir, ocupado, trocar }: {
  p: Programa; som: Som; aberto: boolean; abrir: () => void; ocupado: string | null; trocar: (saida: string) => void;
}) {
  const opcoes = [{ id: 'padrao', nome: 'Saída do PC' }, ...som.saidas];
  const atual = opcoes.find(o => o.id === p.saida)?.nome ?? 'Saída que está desligada';
  const seta: NomeIcone = aberto ? 'chevron-up' : 'chevron-down';
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${p.nome}, som em: ${atual}`}
        accessibilityState={{ expanded: aberto }}
        onPress={() => {
          vibrarToque();
          abrir();
        }}
        style={({ pressed }) => [estilos.linha, { minHeight: 60 }, pressed && { backgroundColor: cor.toque }]}>
        <Textos nome={p.nome} detalhe={atual} />
        <Icone nome={seta} tom={cor.apagado} />
      </Pressable>
      {aberto && opcoes.map(o => (
        <Opcao key={o.id} nome={o.nome} marcada={o.id === p.saida} mudando={ocupado === `som/${p.id}/${o.id}`} travado={!!ocupado} onPress={() => trocar(o.id)} />
      ))}
    </>
  );
}

export function TelaPc({ c }: { c: Controle }) {
  const margem = useSafeAreaInsets();
  const p = usePc(c);
  const [aberto, setAberto] = useState<string | null>(null);
  const { monitores, som } = p;
  const ligados = monitores?.filter(m => m.ligado).length ?? 0;

  return (
    <View style={{ flex: 1 }}>
      <View style={[estilos.topo, { paddingTop: margem.top + 4 }]}>
        <View style={{ width: 48 }} />
        <Titulo nome="PC" estado={SITUACAO[c.estadoPc]} erro={c.estadoPc === 'desligado'} aviso={c.aviso} />
        <Botao
          rotulo="Atualizar"
          icone="refresh"
          desligado={!!c.ocupado}
          onPress={() => (c.estadoPc === 'ligado' ? void p.carregar() : c.procurarPc())}
        />
      </View>

      <ScrollView
        style={{ flex: 1 }}
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={[estilos.tela, { paddingBottom: margem.bottom + 16 }]}>
        {c.estadoPc === 'desligado' && (
          <View style={{ gap: 14 }}>
            <Text maxFontSizeMultiplier={LETRA_MAX} style={estilos.recado}>O PC não respondeu. Ligue-o para ver os monitores e o som.</Text>
            <Botao rotulo="Ligar o PC" texto="Ligar PC" icone="power" destaque desligado={!!c.ocupado} onPress={c.ligarPc} estilo={{ height: 56 }} />
          </View>
        )}
        {(c.estadoPc === 'ligando' || c.estadoPc === 'procurando' || (c.estadoPc === 'ligado' && !monitores && !p.erro)) &&
          <ActivityIndicator color={cor.apagado} style={{ marginTop: 40 }} />}

        {c.estadoPc === 'ligado' && p.erro && (
          <Superficie estilo={estilos.erro}>
            <Icone nome="alert-circle-outline" tom={cor.erro} />
            <Text maxFontSizeMultiplier={LETRA_MAX} style={[estilos.recado, { flex: 1, color: cor.erro }]}>{p.erro}</Text>
          </Superficie>
        )}
        {c.estadoPc === 'ligado' && monitores && (
          <Secao titulo="Monitores">
            <Painel>
              {monitores.map(m => (
                <LinhaMonitor
                  key={m.id}
                  m={m}
                  unico={m.ligado && ligados === 1}
                  mudando={c.ocupado === `monitor/${m.id}`}
                  travado={!!c.ocupado}
                  onPress={() => void p.mudarMonitor(m)}
                />
              ))}
            </Painel>
            {ligados < monitores.length &&
              <Botao rotulo="Religar todos os monitores" texto="Religar todos" icone="monitor-multiple" desligado={!!c.ocupado} onPress={() => void p.religar()} />}
          </Secao>
        )}
        {c.estadoPc === 'ligado' && som && (
          <Secao titulo="Som do PC">
            {som.anterior && (
              <Botao
                rotulo={`Voltar o som para ${som.anterior.nome}`}
                texto={`Voltar para ${som.anterior.nome}`}
                icone="undo-variant"
                desligado={!!c.ocupado}
                onPress={() => som.anterior && void p.trocarSom(som.anterior.id)}
              />
            )}
            <Painel opcoes>
              {som.saidas.map(s => (
                <Opcao key={s.id} nome={s.nome} marcada={s.padrao} mudando={c.ocupado === `som/${s.id}`} travado={!!c.ocupado} onPress={() => void p.trocarSom(s.id)} />
              ))}
            </Painel>
          </Secao>
        )}
        {c.estadoPc === 'ligado' && som?.programas && (
          <Secao titulo="Por programa">
            {som.programas.length
              ? <Painel>{som.programas.map(x => (
                <LinhaPrograma
                  key={x.id}
                  p={x}
                  som={som}
                  aberto={aberto === x.id}
                  abrir={() => setAberto(aberto === x.id ? null : x.id)}
                  ocupado={c.ocupado}
                  trocar={saida => void p.trocarPrograma(x.id, saida)}
                />
              ))}</Painel>
              : <Text maxFontSizeMultiplier={LETRA_MAX} style={estilos.recado}>Nenhum programa está usando o som agora.</Text>}
          </Secao>
        )}
      </ScrollView>
    </View>
  );
}

const estilos = StyleSheet.create({
  tela: { gap: 20, paddingHorizontal: 16, width: '100%', maxWidth: 480, alignSelf: 'center' },
  topo: {
    flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingBottom: 8,
    width: '100%', maxWidth: 480, alignSelf: 'center',
  },
  secao: { color: cor.apagado, fontSize: 15, fontWeight: '600' },
  recorte: { borderRadius: RAIO, overflow: 'hidden' },
  divisa: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: cor.linha },
  linha: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 52, paddingHorizontal: 16, paddingVertical: 6 },
  nome: { color: cor.texto, fontSize: 17, fontWeight: '600' },
  detalhe: { color: cor.apagado, fontSize: 14 },
  trilho: { width: 60, height: 34, borderRadius: 17, padding: 4, backgroundColor: cor.trilho },
  bola: { width: 26, height: 26, borderRadius: 13, backgroundColor: cor.apagado },
  girando: { width: 60, alignItems: 'center' },
  erro: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 },
  recado: { color: cor.texto, fontSize: 15, lineHeight: 21 },
});
