sub init()
    m.servidor = ""
    m.mac = ""
    m.chave = ""
    m.ocupado = false
    m.mensagem = ""
    ' true enquanto a mensagem fala da lista, e nao de uma acao.
    m.avisoLista = false
    ' true na atualizacao periodica, que nao mostra erro.
    m.silencioso = false
    m.ultimoJogo = invalid

    ' Ligar o PC: ligando = em andamento; rotaPendente = o que abrir depois;
    ' rotaOferta = item em que um segundo OK liga o PC ("" = nenhum).
    m.ligando = false
    m.rotaPendente = ""
    m.rotaOferta = ""

    ' Posicao do foco. Fila 0 = PC, jogos e atalhos; fila 1 = apps.
    m.fila = 0
    m.coluna = 0
    m.cartaoFocado = invalid
    m.filas = [
        novaFila("jogos", "rolarJogos", "passosJogos", 152, 270, 4),
        novaFila("apps", "rolarApps", "passosApps", 444, 172, 6)
    ]

    ' Logo de cada item, em pkg:/images. Quem nao esta aqui mostra o nome.
    m.imagens = {
        "pc": "pc.png"
        "jogo/fc27": "jogo_fc27.png"
        "jogo/gta": "jogo_gta.png"
        "atalho/claude": "claude.png"
        "app/12": "app_12.png"
        "app/13": "app_13.png"
        "app/837": "app_837.png"
        "app/2595": "app_2595.png"
        "app/22297": "app_22297.png"
        "app/61322": "app_61322.png"
    }

    m.tituloApps = m.top.findNode("tituloApps")
    m.status = m.top.findNode("status")
    m.tentar = m.top.findNode("tentar")
    m.tentar.observeField("fire", "carregarLista")

    m.renovar = m.top.findNode("renovar")
    m.renovar.observeField("fire", "renovarLista")

    m.clima = m.top.findNode("clima")
    m.relogio = m.top.findNode("relogio")
    m.saudacao = m.top.findNode("saudacao")
    ' Nome do .env, posto no pacote pelo build.py.
    m.nome = ""
    casa = ParseJson(ReadAsciiFile("pkg:/casa.json"))
    if casa <> invalid and casa.nome <> "" then m.nome = ", " + casa.nome
    m.minuto = m.top.findNode("minuto")
    m.minuto.observeField("fire", "atualizarRelogio")
    atualizarRelogio()

    m.top.setFocus(true)
end sub

' visiveis = quantos cartoes cabem na tela; primeiro = o mais a esquerda agora.
function novaFila(grupo as String, rolar as String, passos as String, y as Integer, largura as Integer, visiveis as Integer) as Object
    return {
        grupo: m.top.findNode(grupo)
        rolar: m.top.findNode(rolar)
        passos: m.top.findNode(passos)
        y: y
        largura: largura
        visiveis: visiveis
        primeiro: 0
        itens: []
        cartoes: []
    }
end function

' Chamado pelo main.brs na abertura e a cada nova abertura.
sub aoReceberEntrada()
    dados = m.top.entrada
    if dados = invalid then return
    mudouServidor = dados.servidor <> m.servidor
    m.servidor = dados.servidor
    m.mac = dados.mac

    if m.filas[0].itens.count() = 0 then
        if not aplicarLista(dados.lista) then
            m.avisoLista = true
            avisar("Carregando…")
            mostrar([itemPc()])
        end if
    end if

    if dados.acordar and m.mac <> "" then
        rota = ""
        if dados.jogo <> "" then rota = "jogo/" + dados.jogo
        if rota = "" and dados.atalho <> "" then rota = "atalho/" + dados.atalho
        ligarPc(rota)
    else if m.ligando then
        ' O PC pode ter voltado com outro endereco.
        if mudouServidor then ligarPc(m.rotaPendente)
    else
        carregarLista()
    end if
end sub

' ---------- Lista ----------

sub carregarLista()
    if m.ligando then return
    m.silencioso = false
    m.tentar.control = "stop"
    parar(m.tarefaLista)
    m.tarefaLista = novaTarefa("GET", "botoes", 5000, "aoReceberLista", "")
end sub

' A cada 15 min com a tela aberta.
sub renovarLista()
    carregarLista()
    m.silencioso = true
end sub

sub aoReceberLista(evento as Object)
    resposta = evento.getData()
    m.renovar.control = "start"
    aplicou = false
    if resposta.codigo = 200 then aplicou = aplicarLista(resposta.corpo)

    if aplicou then
        ' O PC respondeu: a oferta de ligar perdeu o sentido.
        if m.avisoLista or m.rotaOferta <> "" then avisar("")
        m.avisoLista = false
        m.rotaOferta = ""
        return
    end if

    mostrarClima(invalid)
    if m.silencioso and not m.avisoLista then return
    if m.avisoLista or m.mensagem = "" then
        avisar(textoErro(resposta))
        m.avisoLista = true
    end if
    ' Wi-Fi ou PC podem demorar a ligar: tenta de novo em 15 s.
    m.tentar.control = "start"
end sub

function itemPc() as Object
    return { nome: "PC", rota: "pc", fila: 0, cor: "0x2F5FD0FF" }
end function

' Leva a resposta do servidor a tela. false = nao e uma lista valida.
function aplicarLista(corpo as String) as Boolean
    if corpo = "" then return false
    dados = ParseJson(corpo)
    if type(dados) <> "roAssociativeArray" then return false
    itens = [itemPc()]
    juntar(itens, dados["jogos"], "jogo/", 0, "0x3A4555FF")
    juntar(itens, dados["atalhos"], "atalho/", 0, "0x3A4555FF")
    juntar(itens, dados["apps"], "app/", 1, "0x3A4555FF")
    ' Servidores antigos nao mandam estes dois, nem atalhos.
    m.ultimoJogo = dados["ultimoJogo"]
    mostrarClima(dados["clima"])
    mostrar(itens)
    escreverStatus()
    return true
end function

' Sem clima valido, o texto some.
sub mostrarClima(clima as Dynamic)
    texto = ""
    if type(clima) = "roAssociativeArray" then
        temp = clima["temp"]
        if ehNumero(temp) then
            texto = Cint(temp).toStr() + "°"
            if ehTexto(clima["texto"]) then texto = texto + " " + clima["texto"]
        end if
    end if
    m.clima.text = texto
end sub

function ehNumero(valor as Dynamic) as Boolean
    tipo = LCase(type(valor))
    if Left(tipo, 2) = "ro" then tipo = Mid(tipo, 3)
    return tipo = "int" or tipo = "integer" or tipo = "longinteger" or tipo = "float" or tipo = "double"
end function

sub juntar(itens as Object, lista as Dynamic, prefixo as String, fila as Integer, cor as String)
    if type(lista) <> "roArray" then return
    for each dado in lista
        if itens.count() >= 24 then return
        if type(dado) = "roAssociativeArray" then
            if ehTexto(dado.id) and ehTexto(dado.nome) then
                itens.push({ nome: dado.nome, rota: prefixo + dado.id, fila: fila, cor: cor })
            end if
        end if
    end for
end sub

function ehTexto(valor as Dynamic) as Boolean
    return type(valor) = "String" or type(valor) = "roString"
end function

' ---------- Desenho ----------

sub mostrar(itens as Object)
    chave = ""
    for each item in itens
        chave = chave + item.rota + "|" + item.nome + Chr(10)
    end for
    if chave = m.chave then return
    m.chave = chave

    ' Mantem o foco no mesmo item, se ele ainda existir.
    rotaFoco = ""
    atual = itemFocado()
    if atual <> invalid then rotaFoco = atual.rota
    m.fila = 0
    m.coluna = 0
    m.filas[0].itens = []
    m.filas[1].itens = []
    for each item in itens
        lista = m.filas[item.fila].itens
        if item.rota = rotaFoco then
            m.fila = item.fila
            m.coluna = lista.count()
        end if
        lista.push(item)
    end for

    desenharFila(m.filas[0])
    desenharFila(m.filas[1])
    m.tituloApps.visible = m.filas[1].itens.count() > 0
    focar()
end sub

sub desenharFila(fila as Object)
    for i = 0 to fila.itens.count() - 1
        if i >= fila.cartoes.count() then
            cartao = CreateObject("roSGNode", "Cartao")
            cartao.translation = [i * (fila.largura + 24), 0]
            fila.grupo.appendChild(cartao)
            fila.cartoes.push(cartao)
        end if
        item = fila.itens[i]
        imagem = m.imagens[item.rota]
        if imagem = invalid then imagem = ""
        fila.cartoes[i].dado = { nome: item.nome, imagem: imagem, cor: item.cor, grande: (item.fila = 0) }
        fila.cartoes[i].visible = true
    end for
    for i = fila.itens.count() to fila.cartoes.count() - 1
        fila.cartoes[i].visible = false
    end for

    ' A lista pode ter encolhido.
    limite = fila.itens.count() - fila.visiveis
    if limite < 0 then limite = 0
    if fila.primeiro > limite then rolarPara(fila, limite)
end sub

function itemFocado() as Dynamic
    itens = m.filas[m.fila].itens
    if m.coluna < itens.count() then return itens[m.coluna]
    return invalid
end function

' Leva o destaque ao cartao em m.fila e m.coluna.
sub focar()
    fila = m.filas[m.fila]
    if m.cartaoFocado <> invalid then m.cartaoFocado.focado = false
    m.cartaoFocado = fila.cartoes[m.coluna]
    m.cartaoFocado.focado = true

    if m.coluna < fila.primeiro then
        rolarPara(fila, m.coluna)
    else if m.coluna >= fila.primeiro + fila.visiveis then
        rolarPara(fila, m.coluna - fila.visiveis + 1)
    end if
    escreverStatus()
end sub

sub rolarPara(fila as Object, primeiro as Integer)
    fila.primeiro = primeiro
    fila.rolar.control = "stop"
    destino = [64 - primeiro * (fila.largura + 24), fila.y]
    fila.passos.keyValue = [fila.grupo.translation, destino]
    fila.rolar.control = "start"
end sub

' Coluna da outra fila cujo centro esta mais perto, na tela, do cartao focado.
function colunaMaisProxima(origem as Object, destino as Object) as Integer
    centro = centroDe(origem, m.coluna)
    melhor = 0
    menor = 100000
    for i = 0 to destino.itens.count() - 1
        distancia = Abs(centroDe(destino, i) - centro)
        if distancia < menor then
            menor = distancia
            melhor = i
        end if
    end for
    return melhor
end function

function centroDe(fila as Object, coluna as Integer) as Integer
    return (coluna - fila.primeiro) * (fila.largura + 24) + Int(fila.largura / 2)
end function

' Mensagem vazia devolve a linha ao nome do item focado.
sub avisar(texto as String)
    m.mensagem = texto
    escreverStatus()
end sub

sub escreverStatus()
    if m.mensagem <> "" then
        m.status.color = "0xFFFFFFFF"
        m.status.text = m.mensagem
        return
    end if
    m.status.color = "0xC6CFDAFF"
    item = itemFocado()
    if item <> invalid then m.status.text = item.nome + textoUltimo(item.rota)
end sub

' " · último jogado ontem" no jogo que foi aberto por ultimo.
function textoUltimo(rota as String) as String
    if type(m.ultimoJogo) <> "roAssociativeArray" then return ""
    id = m.ultimoJogo["id"]
    if not ehTexto(id) then return ""
    if rota <> "jogo/" + id then return ""
    texto = " · último jogado"
    quando = m.ultimoJogo["quando"]
    if ehTexto(quando) then texto = texto + " " + quando
    return texto
end function

sub atualizarRelogio()
    agora = CreateObject("roDateTime")
    agora.toLocalTime()
    m.relogio.text = doisDigitos(agora.getHours()) + ":" + doisDigitos(agora.getMinutes())
    m.saudacao.text = saudacaoDaHora(agora.getHours()) + m.nome
    ' Acorda de novo logo depois da virada do minuto.
    m.minuto.control = "stop"
    m.minuto.duration = 61 - agora.getSeconds()
    m.minuto.control = "start"
end sub

function saudacaoDaHora(hora as Integer) as String
    if hora >= 5 and hora < 12 then return "Bom dia"
    if hora >= 12 and hora < 18 then return "Boa tarde"
    return "Boa noite"
end function

function doisDigitos(numero as Integer) as String
    return Right("0" + numero.toStr(), 2)
end function

' ---------- Controle remoto ----------

function onKeyEvent(key as String, press as Boolean) as Boolean
    if not press then return false
    if itemFocado() = invalid then return false

    fila = m.fila
    coluna = m.coluna
    if key = "OK" then
        acionar()
        return true
    else if key = "left" then
        if coluna > 0 then coluna = coluna - 1
    else if key = "right" then
        if coluna + 1 < m.filas[fila].itens.count() then coluna = coluna + 1
    else if key = "up" then
        if fila = 1 then
            fila = 0
            coluna = colunaMaisProxima(m.filas[1], m.filas[0])
        end if
    else if key = "down" then
        if fila = 0 and m.filas[1].itens.count() > 0 then
            fila = 1
            coluna = colunaMaisProxima(m.filas[0], m.filas[1])
        end if
    else
        ' Voltar cai aqui e fecha o canal.
        return false
    end if

    if fila <> m.fila or coluna <> m.coluna then
        m.fila = fila
        m.coluna = coluna
        m.rotaOferta = ""
        ' O resultado da ultima acao sai; aviso da lista e "Abrindo" ficam.
        if not m.ocupado and not m.avisoLista then m.mensagem = ""
        focar()
    end if
    return true
end function

' ---------- Acoes ----------

sub acionar()
    item = itemFocado()
    if item = invalid then return
    ' App da TV abre mesmo enquanto o PC liga.
    if item.fila = 1 then
        abrirNaTv(item)
        return
    end if
    if m.ocupado then return
    if m.rotaOferta = item.rota then
        ligarPc(item.rota)
    else
        abrir(item)
    end if
end sub

sub abrir(item as Object)
    m.ocupado = true
    m.avisoLista = false
    m.rotaOferta = ""
    m.rotaAcao = item.rota
    avisar("Abrindo " + item.nome + "…")
    ' A fila 0 depende do PC ligado: descobre isso antes, se der para liga-lo.
    sondar = ""
    if item.fila = 0 and m.mac <> "" then sondar = m.servidor + "/api/botoes"
    m.tarefaAcao = novaTarefa("POST", item.rota, 25000, "aoReceberAcao", sondar)
end sub

' Apps nao passam pelo PC: a TV abre sozinha.
sub abrirNaTv(item as Object)
    parar(m.tarefaApp)
    if not m.ligando then
        m.avisoLista = false
        avisar("Abrindo " + item.nome + "…")
    end if
    m.tarefaApp = CreateObject("roSGNode", "PedidoTask")
    m.tarefaApp.app = Mid(item.rota, 5)
    m.tarefaApp.observeField("resposta", "aoAbrirNaTv")
    m.tarefaApp.control = "RUN"
end sub

sub aoAbrirNaTv(evento as Object)
    resposta = evento.getData()
    if resposta.codigo = 200 then
        if not m.ligando then avisar("")
    else
        avisar(textoErro(resposta))
    end if
end sub

sub aoReceberAcao(evento as Object)
    resposta = evento.getData()
    m.ocupado = false
    if resposta.codigo = 200 then
        avisar(campoTexto(resposta.corpo, "ok"))
        return
    end if

    ' So oferece se o foco continua no item escolhido.
    item = itemFocado()
    if resposta.doesExist("desligado") and item <> invalid then
        if item.rota = m.rotaAcao then
            m.rotaOferta = item.rota
            avisar("PC desligado. Aperte OK para ligar.")
            return
        end if
    end if
    avisar(textoErro(resposta))
end sub

' rota = jogo ou atalho a abrir quando o PC responder; "" ou "pc" so liga.
sub ligarPc(rota as String)
    parar(m.tarefaLista)
    parar(m.tarefaAcao)
    parar(m.tarefaLigar)
    m.tentar.control = "stop"
    m.ocupado = true
    m.ligando = true
    m.avisoLista = false
    m.rotaOferta = ""
    m.rotaPendente = rota
    avisar("Ligando o PC… Se o Windows pedir o PIN, digite.")

    m.tarefaLigar = CreateObject("roSGNode", "AcordarTask")
    m.tarefaLigar.servidor = m.servidor
    m.tarefaLigar.mac = m.mac
    m.tarefaLigar.observeField("resposta", "aoLigarPc")
    m.tarefaLigar.control = "RUN"
end sub

sub aoLigarPc(evento as Object)
    resposta = evento.getData()
    m.ocupado = false
    m.ligando = false
    m.renovar.control = "start"

    ligou = false
    if resposta.codigo = 200 then ligou = aplicarLista(resposta.corpo)
    if not ligou then
        avisar("O PC não ligou. Talvez precise entrar no Windows.")
        ' Se ele ligar mais tarde, a lista se atualiza sozinha.
        m.tentar.control = "start"
        return
    end if

    for each item in m.filas[0].itens
        if item.rota = m.rotaPendente and item.rota <> "pc" then
            abrir(item)
            return
        end if
    end for
    avisar("PC ligado")
end sub

sub parar(tarefa as Dynamic)
    if tarefa = invalid then return
    tarefa.unobserveField("resposta")
    tarefa.control = "STOP"
end sub

function novaTarefa(metodo as String, rota as String, limite as Integer, retorno as String, sondar as String) as Object
    tarefa = CreateObject("roSGNode", "PedidoTask")
    tarefa.metodo = metodo
    tarefa.endereco = m.servidor + "/api/" + rota
    tarefa.limite = limite
    tarefa.sondar = sondar
    tarefa.observeField("resposta", retorno)
    tarefa.control = "RUN"
    return tarefa
end function

function textoErro(resposta as Object) as String
    texto = campoTexto(resposta.corpo, "erro")
    if texto <> "" then return texto
    if resposta.codigo > 0 then return "O PC respondeu algo inesperado."
    return "O PC não respondeu. Ele está ligado?"
end function

function campoTexto(corpo as String, campo as String) as String
    if corpo = "" then return ""
    dados = ParseJson(corpo)
    if type(dados) <> "roAssociativeArray" then return ""
    if ehTexto(dados[campo]) then return dados[campo]
    return ""
end function
