' Pedidos ao servidor do PC. So para Tasks: bloqueia ate a resposta.

' codigo <= 0 significa sem resposta (falha de conexao ou tempo esgotado).
function pedir(metodo as String, endereco as String, limite as Integer) as Object
    porta = CreateObject("roMessagePort")
    pedido = CreateObject("roUrlTransfer")
    pedido.setMessagePort(porta)
    pedido.setUrl(endereco)
    pedido.retainBodyOnError(true)
    pedido.addHeader("x-controle", "1")

    if metodo = "POST" then
        enviado = pedido.asyncPostFromString("")
    else
        enviado = pedido.asyncGetToString()
    end if
    if not enviado then return { codigo: -1, corpo: "" }

    msg = wait(limite, porta)
    if type(msg) <> "roUrlEvent" then
        pedido.asyncCancel()
        return { codigo: -1, corpo: "" }
    end if
    return { codigo: msg.getResponseCode(), corpo: msg.getString() }
end function

' Guarda so jogos, atalhos e apps para a proxima abertura: o clima muda sempre e
' nao deve regravar o registro.
sub guardarLista(corpo as String)
    dados = ParseJson(corpo)
    if type(dados) <> "roAssociativeArray" then return
    lista = FormatJson({ jogos: dados["jogos"], atalhos: dados["atalhos"], apps: dados["apps"] })
    if lista = "" then return
    registro = CreateObject("roRegistrySection", "minhatv")
    if registro.Read("lista") = lista then return
    registro.Write("lista", lista)
    registro.Flush()
end sub
