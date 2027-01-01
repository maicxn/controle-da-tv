sub init()
    m.corpo = m.top.findNode("corpo")
    m.imagem = m.top.findNode("imagem")
    m.anel = m.top.findNode("anel")
    m.crescer = m.top.findNode("crescer")
    m.passos = m.top.findNode("passos")
end sub

sub aoReceberDado()
    dado = m.top.dado
    if dado = invalid then return

    ' As medidas sao as mesmas das imagens em pkg:/images.
    if dado.grande then
        largura = 270
        altura = 207
        escala = 1.05
        sufixo = "g"
    else
        largura = 172
        altura = 129
        escala = 1.08
        sufixo = "p"
    end if
    m.corpo.scaleRotateCenter = [largura / 2, altura / 2]
    m.passos.keyValue = [[1.0, 1.0], [escala, escala]]
    m.imagem.width = largura
    m.imagem.height = altura
    m.anel.width = largura + 16
    m.anel.height = altura + 16
    m.anel.uri = "pkg:/images/anel_" + sufixo + ".png"

    if dado.imagem <> "" then
        m.imagem.blendColor = "0xFFFFFFFF"
        m.imagem.uri = "pkg:/images/" + dado.imagem
        if m.texto <> invalid then m.texto.visible = false
    else
        m.imagem.blendColor = dado.cor
        m.imagem.uri = "pkg:/images/cartao_" + sufixo + ".png"
        if m.texto = invalid then criarTexto(largura, altura, dado.grande)
        m.texto.text = dado.nome
        m.texto.visible = true
    end if
end sub

sub criarTexto(largura as Integer, altura as Integer, grande as Boolean)
    fonte = CreateObject("roSGNode", "Font")
    fonte.uri = "font:BoldSystemFontFile"
    fonte.size = 24
    if grande then fonte.size = 36

    m.texto = CreateObject("roSGNode", "Label")
    m.texto.translation = [12, 12]
    m.texto.width = largura - 24
    m.texto.height = altura - 24
    m.texto.horizAlign = "center"
    m.texto.vertAlign = "center"
    m.texto.wrap = true
    m.texto.maxLines = 2
    m.texto.color = "0xFFFFFFFF"
    m.texto.font = fonte
    m.corpo.appendChild(m.texto)
end sub

sub aoMudarFoco()
    m.crescer.control = "stop"
    m.anel.visible = m.top.focado
    if m.top.focado then
        m.crescer.control = "start"
    else
        m.corpo.scale = [1.0, 1.0]
    end if
end sub
