import type { ComponentProps, ReactNode } from 'react';
import { useEffect, useMemo, useRef } from 'react';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';
import { criarRepetidor } from '../rede/repetidor.ts';
import { LETRA_MAX, RAIO, cor } from '../tema.ts';
import { vibrarToque } from '../vibrar.ts';
import { Superficie } from './Vidro.tsx';

export type NomeIcone = ComponentProps<typeof MaterialCommunityIcons>['name'];

export function Icone({ nome, tamanho = 26, tom = cor.texto }: { nome: NomeIcone; tamanho?: number; tom?: string }) {
  return <MaterialCommunityIcons name={nome} size={tamanho} color={tom} />;
}

type PropsTecla = {
  rotulo: string;
  acao: () => Promise<boolean>;
  repetir?: boolean;
  estilo?: StyleProp<ViewStyle>;
  children: ReactNode;
};

/** Tecla do controle: envia assim que o dedo encosta e, se pedido, repete enquanto segura. */
export function Tecla({ estilo, raio, ...props }: PropsTecla & { raio: number }) {
  return (
    <Superficie interativa raio={raio} estilo={estilo}>
      <TeclaSolta {...props} estilo={{ flexGrow: 1, borderRadius: raio }} />
    </Superficie>
  );
}

/** A tecla sem placa própria, para ficar dentro de uma. */
export function TeclaSolta({ rotulo, acao, repetir, estilo, children }: PropsTecla) {
  const acaoAtual = useRef(acao);
  useEffect(() => {
    acaoAtual.current = acao;
  }, [acao]);
  const repetidor = useMemo(() => criarRepetidor(() => acaoAtual.current()), []);
  useEffect(() => repetidor.parar, [repetidor]);
  const enviouNoToque = useRef(false);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={rotulo}
      onPressIn={() => {
        enviouNoToque.current = true;
        vibrarToque();
        if (repetir) repetidor.comecar();
        else void acao();
      }}
      onPressOut={() => {
        repetidor.parar();
        // Depois do onPress, que pode vir logo em seguida.
        setTimeout(() => { enviouNoToque.current = false; }, 50);
      }}
      onPress={() => {
        // Leitor de tela e teclado podem acionar sem "encostar": aí o envio é aqui.
        if (!enviouNoToque.current) void acao();
      }}
      style={({ pressed }) => [estilos.centro, estilo, pressed && { backgroundColor: cor.toque }]}>
      {children}
    </Pressable>
  );
}

type PropsBotao = {
  rotulo: string;
  /** Texto à vista; sem ele, só o ícone aparece. */
  texto?: string;
  icone?: NomeIcone;
  tom?: string;
  onPress: () => void;
  desligado?: boolean;
  /** O botão principal da tela. */
  destaque?: boolean;
  borda?: string;
  raio?: number;
  tamanhoIcone?: number;
  estilo?: StyleProp<ViewStyle>;
};

/** Botão comum: age ao soltar, para rolar a tela sem acionar nada. */
export function Botao({ rotulo, texto, icone, tom, onPress, desligado, destaque, borda, raio = RAIO, tamanhoIcone = 22, estilo }: PropsBotao) {
  return (
    <Superficie interativa destaque={destaque} raio={raio} estilo={estilo}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={rotulo}
        accessibilityState={{ disabled: !!desligado }}
        disabled={desligado}
        onPress={() => {
          vibrarToque();
          onPress();
        }}
        style={({ pressed }) => [
          estilos.centro, estilos.botao, { borderRadius: raio },
          borda && { borderWidth: 1, borderColor: borda },
          desligado && { opacity: 0.5 },
          pressed && { backgroundColor: cor.toque },
        ]}>
        {icone && <Icone nome={icone} tamanho={tamanhoIcone} tom={tom} />}
        {texto && <Text numberOfLines={1} maxFontSizeMultiplier={LETRA_MAX} style={estilos.texto}>{texto}</Text>}
      </Pressable>
    </Superficie>
  );
}

const estilos = StyleSheet.create({
  centro: { alignItems: 'center', justifyContent: 'center' },
  botao: { flexGrow: 1, flexDirection: 'row', gap: 8, minHeight: 48, minWidth: 48, paddingHorizontal: 12 },
  texto: { color: cor.texto, fontSize: 16, fontWeight: '600', flexShrink: 1 },
});
