from flask import Flask, jsonify, render_template_string, request

from db import execute_query, init_db

app = Flask(__name__)

PAGINA = """
<!doctype html>
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Leitor</title>
<input id="codigo" autofocus autocomplete="off"
       style="font-size:24px;width:100%;box-sizing:border-box">
<p id="status"></p>
<ul id="log"></ul>
<script>
const campo = document.getElementById("codigo");
const status = document.getElementById("status");
const log = document.getElementById("log");

campo.addEventListener("keydown", async (e) => {
  if (e.key !== "Enter") return;
  const codigo = campo.value.trim();
  campo.value = "";
  if (!codigo) return;
  try {
    const r = await fetch("/api/leitura", {
      method: "POST",
      headers: {"Content-Type": "application/json"},
      body: JSON.stringify({codigo, tipo: "datawedge"})
    });
    status.textContent = r.ok ? "OK" : "Erro " + r.status;
  } catch (err) {
    status.textContent = "Sem conexão com o servidor";
  }
  log.insertAdjacentHTML("afterbegin", "<li>" + codigo + "</li>");
  campo.focus();
});
// mantém o foco no campo para o DataWedge sempre digitar nele
document.addEventListener("click", () => campo.focus());
</script>
"""


@app.get("/")
def home():
    return render_template_string(PAGINA)


@app.post("/api/leitura")
def receber():
    dados = request.get_json(silent=True) or {}
    codigo = str(dados.get("codigo", "")).strip()
    if not codigo:
        return jsonify(ok=False, erro="codigo vazio"), 400

    tipo = str(dados.get("tipo", "desconhecido"))
    execute_query(
        "INSERT INTO leituras (codigo, tipo) VALUES (%s, %s)",
        (codigo, tipo),
    )
    return jsonify(ok=True)


@app.get("/api/leituras")
def listar():
    linhas = execute_query(
        "SELECT id, codigo, tipo, lido_em FROM leituras ORDER BY id DESC LIMIT 50"
    ) or []
    return jsonify(
        [
            {"id": i, "codigo": c, "tipo": t, "lido_em": d.isoformat()}
            for i, c, t, d in linhas
        ]
    )


if __name__ == "__main__":
    init_db()
    # threaded=False porque o db.py usa uma única conexão global
    app.run(host="0.0.0.0", port=5000, threaded=False)
