sub init()
    m.top.functionName = "executar"
end sub

sub executar()
    if m.top.app <> "" then
        m.top.resposta = abrirApp(m.top.app)
        return
    end if

    ' Confere antes, em poucos segundos, se o PC esta ligado.
    if m.top.sondar <> "" then
        sonda = pedir("GET", m.top.sondar, 5000)
        if sonda.codigo <= 0 then
            m.top.resposta = { codigo: 0, corpo: "", desligado: true }
            return
        end if
    end if

    resposta = pedir(m.top.metodo, m.top.endereco, m.top.limite)
    m.top.resposta = resposta
    ' O unico GET e a lista de botoes: guarda para a proxima abertura.
    if m.top.metodo = "GET" and resposta.codigo = 200 then guardarLista(resposta.corpo)
end sub

' Abre um app instalado pela propria TV, sem depender do PC.
function abrirApp(id as String) as Object
    try
        if CreateObject("roAppManager").LaunchApp(id, "", {}) then return { codigo: 200, corpo: "" }
    catch e
        print "abrir "; id; " erro: "; e.message
    end try
    return { codigo: 0, corpo: FormatJson({ erro: "A TV não conseguiu abrir o app." }) }
end function
