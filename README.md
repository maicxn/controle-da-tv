<div align="center">

# Controle da TV

**Uma tela própria para a Roku TV, um controle no iPhone e um servidor no PC que liga os dois.**

Escolha um jogo no sofá: a TV muda de entrada, o PC troca de tela e o jogo abre.

![Roku](https://img.shields.io/badge/Roku-SceneGraph-662D91)
![Expo](https://img.shields.io/badge/Expo-SDK%2058-000020)
![Node](https://img.shields.io/badge/Node.js-sem%20depend%C3%AAncias-339933)

<img src="docs/tv.png" alt="Tela inicial na TV, com saudação, clima, hora, atalhos do PC e apps" width="800">

</div>

## No iPhone

<p align="center">
  <img src="docs/app-tv.png" alt="Aba TV: direcional, volume, jogos e apps" width="250">
  <img src="docs/app-pc.png" alt="Aba PC: monitores e saída de som" width="250">
  <img src="docs/app-ajustes.png" alt="Ajustes: endereços da TV e do PC" width="250">
</p>

<p align="center"><sub>Prints no iPhone, com o Liquid Glass nativo do iOS 26 ou mais novo. Os endereços são fictícios, e o botão azul é do Expo Go.</sub></p>

## O que faz

**Na TV**
- Abre sozinha quando a TV liga e volta com o botão Home.
- Saúda pelo nome conforme a hora e mostra o clima.
- Abre os jogos do PC e os apps da TV.
- Liga o PC pela rede (Wake-on-LAN) quando ele está desligado.

**No iPhone**
- Direcional, volume e apps, falando direto com a TV, mesmo com o PC desligado.
- Teclado para digitar ou ditar no iPhone e mandar o texto para a TV.
- Liga e desliga cada monitor do PC.
- Escolhe por onde sai o som: TV, fone ou monitor, inclusive por programa.
- "Boa noite": desliga a TV e o PC, com 15 segundos para cancelar.

**Com a Siri**
- "Modo jogo" e "Desligar tudo", por Atalhos que chamam o servidor.

## Como funciona

```mermaid
flowchart LR
    A["App no iPhone<br/>Expo"] -- "teclas e apps" --> T["Roku TV<br/>canal próprio"]
    A -- "jogos, som, monitores" --> P["Servidor no PC<br/>Node.js"]
    P -- "troca de entrada" --> T
    T -- "abrir jogo" --> P
    T -. "Wake-on-LAN" .-> P
    P --> W["Windows<br/>telas, som, jogos"]
```

| Pasta | O que é |
| --- | --- |
| [`canal/`](canal) | Canal da Roku em BrightScript e SceneGraph |
| [`controle/`](controle) | Servidor do PC em Node.js, sem dependências, com PowerShell e C# para o Windows |
| [`app/`](app) | App do iPhone em React Native com Expo e TypeScript |

## Como rodar

Você precisa de uma Roku TV, um PC com Windows e Node.js 22 ou mais novo, Python 3 e um iPhone com o Expo Go, todos na mesma rede.

### 1. Servidor do PC

```powershell
Copy-Item .env.exemplo .env; Copy-Item controle\config.exemplo.json controle\config.json
```

No `.env`, ponha o seu nome e os IPs da TV e do PC. No `config.json`, a entrada HDMI do PC e os seus jogos. Depois:

```powershell
controle\iniciar.cmd
```

Para abrir junto com o Windows, rode `controle\iniciar-com-windows.ps1`. Para abrir mais cedo, logo ao entrar, rode `controle\iniciar-ao-entrar.ps1` como administrador. Com `-Remover`, os dois desfazem.

### 2. Canal na TV

1. Ative o [modo desenvolvedor da Roku](https://developer.roku.com/docs/developer-program/getting-started/developer-setup.md).
2. Gere o pacote:

   ```powershell
   python build.py
   ```

3. Abra `http://IP-DA-TV` no navegador e envie `dist\hello-world.zip`.
4. Na TV, em **Configurações > Sistema > Configurações avançadas > Controle por aplicativos móveis**, escolha **Ativado**.

### 3. App no iPhone

```powershell
cd app; npm install; npx expo start --go
```

Leia o QR code com a câmera. Em **Ajustes**, procure a TV e informe o IP do PC. Para abrir o app sem o PC, publique-o com o EAS Update na sua própria conta da Expo: preencha antes `EXPO_DONO`, `EXPO_PROJETO` e `APP_ID` no `.env`. Os IPs do `.env` vão dentro do app publicado.

## Testes

```powershell
cd controle; node --test
```

```powershell
cd app; npm run tipos; npm test
```

## Segurança

- O servidor só aceita aparelhos da rede local e exige o cabeçalho `x-controle: 1`. **Não há senha:** qualquer aparelho na sua rede pode comandá-lo. Não abra a porta 8123 no roteador.
- O `.env`, o `config.json` e os arquivos de estado ficam fora do repositório.

## Limites conhecidos

- Quem liga o PC é a TV. Se ela dormir fundo e sair da rede, o app não acorda nenhum dos dois. Ative **Início rápido da TV** nas configurações de energia.
- A Roku não deixa trocar a tela inicial do sistema; o servidor reabre a nossa logo depois do Home.
- A troca de saída de som usa interfaces do Windows sem documentação oficial, que uma atualização pode quebrar.
- O nome da TV no Windows (`32S5135`) está fixo em `controle/windows.js`. Em outra TV, ajuste-o.
- O nome da saudação vem do `.env`, mas o das imagens de abertura (`canal/images/splash_*.jpg`) está desenhado nelas.

---

<sub>Projeto pessoal, sem vínculo com Roku, Expo, Anthropic, EA, Rockstar ou os serviços mostrados. Logos e marcas pertencem aos seus donos.</sub>
