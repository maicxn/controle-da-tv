"""Gera dist/hello-world.zip com o manifest na raiz e o nome e o IP do .env. Uso: python build.py"""
import json
import re
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

raiz = Path(__file__).resolve().parent
canal = raiz / "canal"
destino = raiz / "dist" / "hello-world.zip"
destino.parent.mkdir(exist_ok=True)

env = {}
if (raiz / ".env").exists():
    for linha in (raiz / ".env").read_text(encoding="utf-8").splitlines():
        if "=" in linha and not linha.lstrip().startswith("#"):
            chave, valor = linha.split("=", 1)
            env[chave.strip()] = valor.strip()
nome = env.get("NOME", "")

with ZipFile(destino, "w", ZIP_DEFLATED) as z:
    for arq in sorted(canal.rglob("*")):
        if arq == canal / "manifest" and nome:
            texto = arq.read_text(encoding="utf-8")
            z.writestr("manifest", re.sub(r"(?m)^title=.*$", lambda _: f"title={nome}", texto))
        elif arq.is_file():
            z.write(arq, arq.relative_to(canal).as_posix())
    z.writestr("casa.json", json.dumps({"nome": nome, "pc": env.get("PC_IP", "")}, ensure_ascii=False))

print(destino, destino.stat().st_size, "bytes")
