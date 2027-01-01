import { useRef, useState, type ComponentRef } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { initialWindowMetrics } from 'react-native-safe-area-context';
import { LETRA_MAX, RAIO, cor } from '../tema.ts';
import type { Controle } from '../useControle.ts';
import { Botao, Icone, Tecla } from './Botao.tsx';
import { Superficie } from './Vidro.tsx';

const DICA = 'Abra o teclado na TV antes. Para falar, use o microfone do teclado.';
// A da janela: a margem da tela inclui a barra de abas, que o painel cobre.
const MARGEM = initialWindowMetrics?.insets.bottom ?? 0;

/** Campo para digitar ou ditar no iPhone e mandar para o teclado aberto na TV. Fica montado: fechar guarda o texto. */
export function PainelTexto({ c, aberto, fechar }: { c: Controle; aberto: boolean; fechar: () => void }) {
  const [texto, setTexto] = useState('');
  const campo = useRef<ComponentRef<typeof TextInput>>(null);
  // O estado só muda no próximo desenho; dois toques rápidos passariam por ele.
  const enviando = useRef(false);

  // Só no fim, e não a cada letra: o ditado revisa o que já escreveu.
  const enviar = async (pedido: string) => {
    if (!pedido || enviando.current) return;
    enviando.current = true;
    // O campo esvazia já, e o que não foi volta para a frente do que se escreveu nesse meio-tempo.
    setTexto('');
    const falta = await c.escrever(pedido);
    enviando.current = false;
    if (falta) setTexto(novo => falta + novo);
  };

  return (
    // Sem animação própria: "fade" poria opacidade sobre o vidro. O painel sobe com o teclado.
    <Modal visible={aberto} transparent animationType="none" onRequestClose={fechar} onShow={() => campo.current?.focus()}>
      {/* Irmão do painel, não pai. Para o leitor de tela, quem fecha é o botão. */}
      <Pressable accessible={false} onPress={fechar} style={[StyleSheet.absoluteFill, estilos.fora]} />
      {/* A margem de baixo só vale sem o teclado, que já a cobre. */}
      <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={-MARGEM} pointerEvents="box-none" style={estilos.base}>
        <View onAccessibilityEscape={fechar} style={estilos.painel}>
          <View style={estilos.linha}>
            <Superficie estilo={{ flex: 1 }}>
              <TextInput
                ref={campo}
                accessibilityLabel="Texto para a TV"
                placeholder="Digite ou dite o texto"
                placeholderTextColor={cor.apagado}
                value={texto}
                onChangeText={setTexto}
                onSubmitEditing={e => void enviar(e.nativeEvent.text)}
                submitBehavior="submit"
                returnKeyType="send"
                autoCorrect
                keyboardAppearance="dark"
                maxFontSizeMultiplier={LETRA_MAX}
                style={estilos.campo}
              />
            </Superficie>
            <Botao rotulo="Fechar" icone="close" onPress={fechar} />
          </View>
          <View style={estilos.linha}>
            <Tecla
              rotulo="Apagar na TV"
              repetir
              // No meio de um envio, apagaria a letra errada.
              acao={async () => !c.escrevendo && c.tecla('Backspace')}
              raio={RAIO}
              estilo={estilos.botao}>
              <View style={[estilos.apagar, c.escrevendo && { opacity: 0.5 }]}>
                <Icone nome="backspace-outline" tamanho={22} />
                <Text numberOfLines={1} maxFontSizeMultiplier={LETRA_MAX} style={estilos.texto}>Apagar</Text>
              </View>
            </Tecla>
            <Botao
              rotulo="Enviar para a TV"
              texto={c.escrevendo ? 'Enviando…' : 'Enviar'}
              icone="send"
              destaque
              desligado={!texto || c.escrevendo}
              onPress={() => void enviar(texto)}
              estilo={estilos.botao}
            />
          </View>
          {/* O painel cobre o título, então o aviso do momento aparece aqui. */}
          <Text
            numberOfLines={2}
            maxFontSizeMultiplier={LETRA_MAX}
            style={[estilos.dica, c.aviso && { color: c.aviso.erro ? cor.erro : cor.texto }]}>
            {c.aviso?.texto ?? DICA}
          </Text>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const estilos = StyleSheet.create({
  fora: { backgroundColor: '#00000080' },
  base: { flex: 1, justifyContent: 'flex-end' },
  // Cor lisa, e não uma Superficie: os botões de dentro já são de vidro.
  painel: {
    width: '100%', maxWidth: 480, alignSelf: 'center', gap: 10, padding: 16, paddingBottom: MARGEM + 10,
    backgroundColor: cor.fundo, borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: 1, borderBottomWidth: 0, borderColor: cor.linha,
  },
  linha: { flexDirection: 'row', gap: 10 },
  campo: {
    minHeight: 48, borderRadius: RAIO, borderWidth: 1, borderColor: cor.linha,
    color: cor.texto, fontSize: 18, paddingHorizontal: 14,
  },
  botao: { flex: 1, height: 52 },
  apagar: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  texto: { color: cor.texto, fontSize: 16, fontWeight: '600' },
  // Altura de duas linhas: trocar a dica pelo aviso não mexe o painel.
  dica: { color: cor.apagado, fontSize: 14, lineHeight: 19, minHeight: 38 * LETRA_MAX, textAlign: 'center' },
});
