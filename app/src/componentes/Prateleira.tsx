import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View, type ImageSourcePropType } from 'react-native';
import { LETRA_MAX, RAIO, cor } from '../tema.ts';
import type { Controle } from '../useControle.ts';
import { vibrarToque } from '../vibrar.ts';
import { Botao, Icone, type NomeIcone } from './Botao.tsx';
import { Superficie, useVidro } from './Vidro.tsx';

/** Jogo ou atalho sem logo aqui mostra o nome. */
const LOGOS: Record<string, ImageSourcePropType | undefined> = {
  fc27: require('../../assets/jogo_fc27.png'),
  gta: require('../../assets/jogo_gta.png'),
  claude: require('../../assets/atalho_claude.png'),
};

type PropsCartao = {
  nome: string;
  rotulo: string;
  logo?: ImageSourcePropType;
  /** No lugar do logo que falta. */
  icone?: NomeIcone;
  /** Só no último jogo. */
  quando?: string;
  abrindo: boolean;
  desligado: boolean;
  apagado: boolean;
  onPress: () => void;
};

/** Jogo ou atalho. O logo sozinho é a própria imagem; com texto, vai numa placa. */
function Cartao({ nome, rotulo, logo, icone, quando, abrindo, desligado, apagado, onPress }: PropsCartao) {
  const botao = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={rotulo}
      accessibilityState={{ disabled: desligado, busy: abrindo }}
      disabled={desligado}
      onPress={() => {
        vibrarToque();
        onPress();
      }}
      style={({ pressed }) => [estilos.cartao, apagado && { opacity: 0.55 }, pressed && { opacity: 0.6 }]}>
      {logo ? (
        <View style={estilos.logo}>
          <Image source={logo} resizeMode="cover" style={estilos.imagem} />
          {abrindo && <View style={estilos.abrindo}><ActivityIndicator color={cor.texto} /></View>}
        </View>
      ) : (
        <View style={estilos.semLogo}>
          {abrindo ? <ActivityIndicator color={cor.texto} /> : icone && <Icone nome={icone} tamanho={22} />}
          <Text numberOfLines={icone ? 1 : 2} maxFontSizeMultiplier={LETRA_MAX} style={estilos.nome}>{nome}</Text>
        </View>
      )}
      {quando && (
        <View style={estilos.ultimo}>
          <Text maxFontSizeMultiplier={LETRA_MAX} style={estilos.ultimoTitulo}>Último jogo</Text>
          <Text maxFontSizeMultiplier={LETRA_MAX} style={estilos.ultimoQuando}>{quando}</Text>
        </View>
      )}
    </Pressable>
  );
  return logo && !quando ? botao : <Superficie interativa>{botao}</Superficie>;
}

/** Ícone que a própria TV entrega; sem ele, o nome do app numa placa. */
function CartaoApp({ nome, uri, aberto, desligado, onPress }: {
  nome: string; uri: string; aberto: boolean; desligado: boolean; onPress: () => void;
}) {
  const [falhou, setFalhou] = useState(false);
  const botao = (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Abrir ${nome}`}
      accessibilityState={{ disabled: desligado, selected: aberto }}
      disabled={desligado}
      onPress={() => {
        vibrarToque();
        onPress();
      }}
      style={({ pressed }) => [
        estilos.app, !falhou && { backgroundColor: cor.placa }, aberto && { borderColor: cor.claro }, pressed && { opacity: 0.6 },
      ]}>
      {falhou
        ? <Text numberOfLines={2} maxFontSizeMultiplier={LETRA_MAX} style={estilos.nomeApp}>{nome}</Text>
        : <Image source={{ uri }} onError={() => setFalhou(true)} resizeMode="cover" style={StyleSheet.absoluteFill} />}
    </Pressable>
  );
  return falhou ? <Superficie interativa>{botao}</Superficie> : botao;
}

/** O vidro cresce sob o dedo: a fila não pode cortá-lo. */
function Fila({ children }: { children: ReactNode }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={useVidro() && { overflow: 'visible' }} contentContainerStyle={estilos.fila}>
      {children}
    </ScrollView>
  );
}

function Jogos({ c }: { c: Controle }) {
  const { jogos, ultimoJogo } = c.catalogo;
  const ultimo = jogos.find(j => j.id === ultimoJogo?.id);
  const emOrdem = ultimo ? [ultimo, ...jogos.filter(j => j !== ultimo)] : jogos;
  const comum = {
    apagado: c.estadoPc === 'desligado' || c.estadoPc === 'ligando',
    desligado: !!c.ocupado || c.estadoPc === 'ligando',
  };
  const botoes = emOrdem.map(j => {
    const quando = j === ultimo ? ultimoJogo?.quando : undefined;
    return (
      <Cartao
        key={j.id}
        {...comum}
        nome={j.nome}
        rotulo={`Jogar ${j.nome} na TV${quando ? `, último jogo, ${quando}` : ''}`}
        logo={LOGOS[j.id]}
        quando={quando}
        abrindo={c.ocupado === `jogo/${j.id}`}
        onPress={() => void c.abrirJogo(j)}
      />
    );
  });
  const atalhos = c.catalogo.atalhos.map(a => (
    <Cartao
      key={a.id}
      {...comum}
      nome={a.nome}
      rotulo={`Abrir o ${a.nome} do PC na TV, com o som nela`}
      logo={LOGOS[a.id]}
      icone="monitor-share"
      abrindo={c.ocupado === `atalho/${a.id}`}
      onPress={() => void c.abrirAtalho(a)}
    />
  ));
  return (
    <Fila>
      {c.estadoPc === 'desligado' &&
        <Botao rotulo="Ligar o PC" texto="Ligar PC" icone="power" desligado={!!c.ocupado} onPress={c.ligarPc} estilo={estilos.alto} />}
      {c.estadoPc === 'ligando' && (
        <Superficie estilo={estilos.ligando}>
          <ActivityIndicator color={cor.apagado} />
          <Text maxFontSizeMultiplier={LETRA_MAX} style={estilos.recado}>Ligando o PC…</Text>
        </Superficie>
      )}
      {/* O atalho vem logo depois do primeiro jogo: no fim da fila ficaria fora da tela. */}
      {botoes.slice(0, 1)}
      {atalhos}
      {botoes.slice(1)}
      {c.estadoPc === 'procurando' && !jogos.length &&
        <Text maxFontSizeMultiplier={LETRA_MAX} style={[estilos.recado, { alignSelf: 'center' }]}>Procurando o PC…</Text>}
      {c.estadoPc === 'desligado' &&
        <Botao rotulo="Procurar o PC de novo" icone="refresh" onPress={c.procurarPc} estilo={estilos.alto} />}
      {c.estadoPc === 'ligado' &&
        <Botao
          rotulo="Voltar as telas do PC ao normal"
          texto="Telas ao normal"
          icone="monitor-multiple"
          desligado={!!c.ocupado}
          onPress={c.telasNormais}
          estilo={estilos.alto}
        />}
    </Fila>
  );
}

export function Prateleira({ c }: { c: Controle }) {
  return (
    <View style={{ gap: 10 }}>
      <Jogos c={c} />
      <Fila>
        {c.catalogo.apps.map(a => {
          const uri = c.icone(a.id);
          return (
            // A chave muda quando a TV volta: assim o ícone que falhou é pedido de novo.
            <CartaoApp
              key={`${uri}|${!!c.infoTv}`}
              nome={a.nome}
              uri={uri}
              aberto={c.appAtivo === a.id}
              desligado={!!c.ocupado}
              onPress={() => void c.abrirApp(a)}
            />
          );
        })}
      </Fila>
    </View>
  );
}

const estilos = StyleSheet.create({
  fila: { gap: 10, paddingHorizontal: 16 },
  // Mesma proporção (4:3) dos ícones da TV.
  app: {
    width: 96, height: 72, borderRadius: RAIO, overflow: 'hidden',
    borderWidth: 2, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center',
  },
  nomeApp: { color: cor.texto, fontSize: 14, fontWeight: '600', textAlign: 'center', padding: 4 },
  alto: { height: 64 },
  cartao: { flexDirection: 'row', alignItems: 'center', height: 64, borderRadius: RAIO, overflow: 'hidden' },
  // Mesma proporção (16:9) das imagens.
  logo: { width: 114, height: 64, borderRadius: RAIO, overflow: 'hidden' },
  imagem: { width: 114, height: 64 },
  abrindo: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: '#101317B3' },
  semLogo: { minWidth: 72, maxWidth: 140, gap: 2, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
  nome: { color: cor.texto, fontSize: 15, fontWeight: '600', textAlign: 'center' },
  ultimo: { paddingHorizontal: 12 },
  ultimoTitulo: { color: cor.apagado, fontSize: 13 },
  ultimoQuando: { color: cor.texto, fontSize: 15, fontWeight: '600' },
  ligando: { flexDirection: 'row', alignItems: 'center', gap: 10, height: 64, paddingHorizontal: 14 },
  recado: { color: cor.apagado, fontSize: 15 },
});
