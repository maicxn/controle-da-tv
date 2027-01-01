sub init()
    m.top.functionName = "executar"
end sub

' Liga o PC pela rede e espera o servidor dele responder.
sub executar()
    servidor = m.top.servidor
    espera = 300000
    ' Sem pacote enviado nao adianta esperar: consulta so uma vez.
    if not enviarPacote(m.top.mac, enderecoBroadcast(servidor)) then espera = 0

    relogio = CreateObject("roTimespan")
    relogio.mark()
    while true
        inicio = relogio.totalMilliseconds()
        ' Avisa antes de tudo que o PC foi ligado por aqui: sem isso o servidor
        ' bloqueia a tela 12 s depois de subir. Servidor antigo responde 404, que serve.
        resposta = pedir("POST", servidor + "/api/acordei", 1500)
        if resposta.codigo > 0 then resposta = pedir("GET", servidor + "/api/botoes", 5000)
        if resposta.codigo = 200 then exit while
        if relogio.totalMilliseconds() >= espera then exit while
        ' Uma consulta a cada 2 s, contando o tempo da propria consulta.
        pausa = 2000 - (relogio.totalMilliseconds() - inicio)
        if pausa > 0 then sleep(pausa)
    end while

    m.top.resposta = resposta
    if resposta.codigo = 200 then guardarLista(resposta.corpo)
end sub

' Wake-on-LAN: 6 bytes FF e o MAC repetido 16 vezes, tres envios.
function enviarPacote(mac as String, destino as String) as Boolean
    texto = "FFFFFFFFFFFF"
    for i = 1 to 16
        texto = texto + mac
    end for
    pacote = CreateObject("roByteArray")
    pacote.fromHexString(texto)
    if pacote.count() <> 102 then return false

    endereco = CreateObject("roSocketAddress")
    endereco.setAddress(destino + ":9")
    soquete = CreateObject("roDatagramSocket")
    if soquete = invalid then return false
    soquete.setBroadcast(true)
    soquete.setSendToAddress(endereco)

    enviou = false
    for i = 1 to 3
        if soquete.send(pacote, 0, 102) = 102 then enviou = true
        if i < 3 then sleep(300)
    end for
    soquete.close()
    if not enviou then print "Wake-on-LAN: nenhum pacote saiu para "; destino
    return enviou
end function

' "http://192.168.0.20:8123" vira "192.168.0.255".
function enderecoBroadcast(servidor as String) as String
    ip = Mid(servidor, 8)
    fim = Instr(1, ip, ":")
    if fim = 0 then fim = Instr(1, ip, "/")
    if fim > 0 then ip = Left(ip, fim - 1)
    partes = ip.split(".")
    if partes.count() <> 4 then return "255.255.255.255"
    return partes[0] + "." + partes[1] + "." + partes[2] + ".255"
end function
