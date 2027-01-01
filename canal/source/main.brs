sub Main(args as Dynamic)
    registro = CreateObject("roRegistrySection", "minhatv")
    servidor = escolherServidor(args, registro)
    mac = escolherMac(args, registro)

    port = CreateObject("roMessagePort")
    screen = CreateObject("roSGScreen")
    screen.setMessagePort(port)
    cena = screen.CreateScene("HomeScene")
    cena.entrada = montarEntrada(args, servidor, mac, registro.Read("lista"))
    screen.show()

    ' Recebe nova abertura quando o canal ja esta na tela.
    entrada = CreateObject("roInput")
    entrada.setMessagePort(port)

    while true
        msg = wait(0, port)
        tipo = type(msg)
        if tipo = "roSGScreenEvent" then
            if msg.isScreenClosed() then return
        else if tipo = "roInputEvent" then
            if msg.isInput() then
                dados = msg.getInfo()
                servidor = escolherServidor(dados, registro)
                mac = escolherMac(dados, registro)
                cena.entrada = montarEntrada(dados, servidor, mac, "")
            end if
        end if
    end while
end sub

' Ordem: parametro de abertura, endereco guardado, padrao.
function escolherServidor(args as Dynamic, registro as Object) as String
    guardado = registro.Read("servidor")
    novo = parametro(args, "servidor")
    if Right(novo, 1) = "/" then novo = Left(novo, Len(novo) - 1)

    if Left(LCase(novo), 7) = "http://" then
        if novo <> guardado then
            registro.Write("servidor", novo)
            registro.Flush()
        end if
        return novo
    end if
    if guardado <> "" then return guardado
    ' Vem do .env, pelo build.py. Vazio: a tela abre, mas so mostra o que nao depende do PC.
    casa = ParseJson(ReadAsciiFile("pkg:/casa.json"))
    if casa <> invalid and casa.pc <> "" then return "http://" + casa.pc + ":8123"
    return ""
end function

' Ordem: parametro de abertura, MAC guardado. "" = ainda nao conhecido.
function escolherMac(args as Dynamic, registro as Object) as String
    guardado = registro.Read("mac")
    novo = UCase(parametro(args, "mac"))
    if novo = "" or novo = guardado or not ehMac(novo) then return guardado
    registro.Write("mac", novo)
    registro.Flush()
    return novo
end function

function ehMac(texto as String) as Boolean
    if Len(texto) <> 12 then return false
    for i = 1 to 12
        if Instr(1, "0123456789ABCDEF", Mid(texto, i, 1)) = 0 then return false
    end for
    return true
end function

function montarEntrada(args as Dynamic, servidor as String, mac as String, lista as String) as Object
    return {
        servidor: servidor
        mac: mac
        lista: lista
        acordar: (parametro(args, "acordar") = "1")
        jogo: parametro(args, "jogo")
        atalho: parametro(args, "atalho")
    }
end function

function parametro(args as Dynamic, nome as String) as String
    if type(args) <> "roAssociativeArray" then return ""
    valor = args[nome]
    if type(valor) = "String" or type(valor) = "roString" then return valor.trim()
    return ""
end function
