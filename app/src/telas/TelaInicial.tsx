import { Abas } from '../componentes/Abas.tsx';
import type { Ajustes } from '../rede/enderecos.ts';
import { useControle } from '../useControle.ts';
import { TelaControle, type AbrirAjustes } from './TelaControle.tsx';
import { TelaPc } from './TelaPc.tsx';

export function TelaInicial({ ajustes, abrirAjustes }: { ajustes: Ajustes; abrirAjustes: AbrirAjustes }) {
  const c = useControle(ajustes);
  return (
    <Abas
      telas={{
        // O controle fica montado: voltar para ele é imediato e nada muda de tamanho.
        tv: () => <TelaControle c={c} abrirAjustes={abrirAjustes} />,
        pc: aberta => aberta && <TelaPc c={c} />,
      }}
    />
  );
}
