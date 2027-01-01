import { useCallback, useEffect, useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider, initialWindowMetrics } from 'react-native-safe-area-context';
import { Fundo } from './src/componentes/Vidro.tsx';
import { lerAjustes, salvarAjustes } from './src/guardado.ts';
import type { Ajustes } from './src/rede/enderecos.ts';
import { TelaAjustes } from './src/telas/TelaAjustes.tsx';
import { TelaInicial } from './src/telas/TelaInicial.tsx';

export default function App() {
  const [ajustes, setAjustes] = useState<Ajustes | null>(null);
  const [emAjustes, setEmAjustes] = useState<false | 'editar' | 'procurar'>(false);

  useEffect(() => {
    void lerAjustes().then(setAjustes);
  }, []);

  const voltar = useCallback(() => setEmAjustes(false), []);
  const salvar = useCallback(async (novos: Ajustes) => {
    await salvarAjustes(novos);
    setAjustes(novos);
  }, []);

  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <StatusBar style="light" />
      <Fundo>
        {ajustes && (emAjustes
          ? <TelaAjustes ajustes={ajustes} salvar={salvar} voltar={voltar} procurarJa={emAjustes === 'procurar'} />
          : <TelaInicial ajustes={ajustes} abrirAjustes={setEmAjustes} />)}
      </Fundo>
    </SafeAreaProvider>
  );
}
