import {
  $,
  api,
  all,
  brand,
  options,
  esc,
  formData,
  notice,
  results,
  types,
} from "/common.js";
import { mountLogin } from "/auth-ui/form.js";
import { hid, fromFile, simulate, classify } from "./reader.js";
if ("serviceWorker" in navigator)
  navigator.serviceWorker.register("/field/sw.js");
const storage = new Promise((resolve, reject) => {
  const req = indexedDB.open("smarttrack-field", 1);
  req.onupgradeneeded = () => req.result.createObjectStore("local");
  req.onerror = () => reject(req.error);
  req.onsuccess = () => resolve(req.result);
});
async function store(key, data) {
  const db = await storage;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(
      "local",
      data === undefined ? "readonly" : "readwrite",
    );
    const os = tx.objectStore("local");
    const req = data === undefined ? os.get(key) : os.put(data, key);
    tx.oncomplete = () => resolve(req.result);
    tx.onabort = () => reject(tx.error);
  });
}
let user,
  state,
  busy = false,
  audio;
const persist = () => store(user.id, state);
const pairs = (rows, k = "name") => rows.map((x) => [x.id, x[k]]);
const app = $("#app");
function showLogin() {
  mountLogin(app, {
    authenticate: (data) => api("auth/login", data),
    onLogin: start,
    field: true,
  });
}
async function start(u) {
  user = u;
  await store("current", {
    id: u.id,
    username: u.username,
    role: u.role,
    authenticated: u.authenticated || Date.now(),
  });
  state = (await store(u.id)) || { queue: [], history: [] };
  await screen();
  if (navigator.onLine && state.queue.length) sync();
}
function status() {
  $("#status").textContent =
    (navigator.onLine ? "Online" : "Sem rede") +
    " · " +
    state.queue.length +
    " na fila";
}
async function screen() {
  app.innerHTML = `${brand}<div class="row spread"><span id="status" class="pill ok"></span><span>${esc(user.username)}</span></div><section id="screen" class="stack"></section><div class="row"><button id="sync">Sincronizar</button><button id="exit">Sair</button></div><div id="history" class="stack"></div>`;
  status();
  $("#exit").onclick = async () => {
    if (state.session || state.queue.length)
      return notice("Conclua e sincronize as leituras antes de sair.");
    if (busy || !navigator.onLine)
      return notice("Conecte-se e conclua a sincronização para sair.");
    await api("auth/logout", {});
    localStorage.setItem("rfidLogout", Date.now().toString());
    await store("current", null);
    state.token = null;
    state.ref = null;
    await persist();
    location.reload();
  };
  $("#sync").onclick = sync;
  historyView();
  if (state.session) return scanning();
  if (state.ref && state.token) return setup();
  await configure();
}
async function configure() {
  const view = $("#screen");
  view.innerHTML = "<p>Conecte-se para baixar a referência da sede.</p>";
  const [locations, readers] = await Promise.all([
    all("location"),
    all("reader"),
  ]);
  view.innerHTML = `<form class="stack card"><h2>Preparar coletor</h2><label>Sede<select required name="location_id">${options(pairs(locations), state.location_id)}</select></label><label>Coletor<select required name="reader_id"></select></label><label>Token do dispositivo<input type="password" required name="token" autocomplete="off"></label><button class="primary">Baixar referência</button></form>`;
  const location = $("[name=location_id]");
  location.onchange = () => {
    $("[name=reader_id]").innerHTML = options(
      pairs(
        readers.filter((x) => x.location_id === location.value && x.is_active),
      ),
      state.reader_id,
    );
  };
  location.onchange();
  $("form").onsubmit = async (e) => {
    e.preventDefault();
    const config = formData(e.target);
    const ref = await download(config);
    Object.assign(state, config, {
      ref,
      site: locations.find((x) => x.id === config.location_id).name,
    });
    await persist();
    setup();
  };
}
const download = (c) =>
  api(
    `sync/reference?location_id=${c.location_id}&reader_id=${c.reader_id}`,
    null,
    "GET",
    c.token,
  );
function setup() {
  const ref = state.ref;
  const stale = Date.now() - Date.parse(ref.version) > 7 * 86400000;
  $("#screen").innerHTML =
    `<div class="card stack"><div><span class="eyebrow">Sede</span><h2>${esc(state.site)}</h2><div class="${stale ? "warn" : "muted"}">${stale ? "Referência desatualizada · " : ""}${new Date(ref.version).toLocaleString("pt-BR")}</div></div><div class="row"><button id="update">Atualizar</button><button id="config">Trocar sede</button></div></div>
 <form class="stack card"><label>Conferência<select name="session_type" required>${options(Object.entries(types))}</select></label><label id="vehicle">Veículo<select name="vehicle_id">${options(pairs(ref.vehicles, "plate"))}</select></label>
 <label>Zona<select name="zone_id">${options(pairs(ref.zones), "", "Todas")}</select></label>
 <label id="include">Incluir veículos estacionados<select name="include_vehicles"><option value="">Não</option><option value="yes">Sim</option></select></label>
 <label>Motorista<select name="driver_person_id" ${ref.signature_required?"required":""}>${options(pairs(ref.drivers))}</select></label>
 <button class="primary">Iniciar conferência</button></form>`;
  $("#config").onclick = () =>
    state.queue.length
      ? notice("Sincronize a fila antes de trocar a sede.")
      : configure();
  $("#update").onclick = async () => {
    state.ref = await download(state);
    await persist();
    setup();
    notice("Referência atualizada.");
  };
  const type = $("[name=session_type]");
  type.onchange = () => {
    const v = type.value.startsWith("VEHICLE");
    $("#vehicle").style.display = v ? "grid" : "none";
    $("[name=vehicle_id]").required = v;
    $("#include").style.display = v ? "none" : "grid";
  };
  type.onchange();
  $("form").onsubmit = async (e) => {
    e.preventDefault();
    if (stale && !confirm("Referência com mais de sete dias. Continuar?"))
      return;
    const d = formData(e.target);
    state.session = {
      client_session_uuid: crypto.randomUUID(),
      session_type: d.session_type,
      location_id: state.location_id,
      reader_id: state.reader_id,
      vehicle_id: d.session_type.startsWith("VEHICLE") ? d.vehicle_id : null,
      zone_id: d.zone_id || null,
      driver_person_id: d.driver_person_id || null,
      include_vehicles: !!d.include_vehicles,
      started_at: new Date().toISOString(),
      reads: [],
    };
    await persist();
    scanning();
  };
}
function beep() {
  navigator.vibrate?.(45);
  if (!window.AudioContext) return;
  audio ??= new AudioContext();
  const tone = audio.createOscillator(),
    gain = audio.createGain();
  gain.gain.value = 0.055;
  tone.frequency.value = 880;
  tone.connect(gain);
  gain.connect(audio.destination);
  tone.start();
  tone.stop(audio.currentTime + 0.075);
}
function scanning() {
  const s = state.session,
    ref = state.ref;
  $("#screen").innerHTML =
    `<h2>${types[s.session_type]} · ${esc(ref.vehicles.find((v) => v.id === s.vehicle_id)?.plate || state.site)}</h2>
 <div class="card stack"><strong id="count"></strong><form class="row"><input name="epc" placeholder="Ler EPC pelo teclado" required autocomplete="off"><button class="primary">Adicionar leitura</button></form>
 <details><summary>Arquivo ou simulação</summary><div class="stack"><label>CSV ou TXT<input type="file" accept=".csv,.txt"></label><label>Falhas simuladas (%)<input id="rate" type="number" min="0" max="100" value="0"></label><button id="simulate">Simular esperados</button></div></details></div>
 <div id="items" class="stack"></div>
 ${s.driver_person_id ? '<label>Assinatura do motorista<canvas width="600" height="200"></canvas></label><button id="clear">Limpar assinatura</button>' : ""}
 <div class="row bar"><button id="cancel">Cancelar</button><button class="primary" id="finish">Concluir leitura</button></div>`;
  function draw() {
    const { rows, expected, kit, identities } = classify(ref, s);
    $("#count").textContent =
      `${new Set(s.reads.map((r) => r.epc)).size} EPCs · ${s.reads.length} leituras · ${expected.length} esperados`;
    $("#items").innerHTML =
      kit
        .map(
          (i) =>
            `<strong class="line ${i.found < i.quantity ? "warn" : "ok"}">Kit · ${esc(i.name)} · ${i.found}/${i.quantity}</strong>`,
        )
        .join("") +
      identities
        .map(
          (t) =>
            `<div class="line ok">${t.vehicle ? (t.vehicle === s.vehicle_id ? "Veículo confirmado" : "Veículo diferente") : esc(ref.drivers.find((d) => d.id === t.person)?.name)}</div>`,
        )
        .join("") +
      rows
        .map((r) => {
          const e = ref.equipment.find((x) => x.id === r.equipment_id);
          return `<div class="line ${r.result_status === "OK" ? "ok" : "warn"}"><b>${results[r.result_status]}</b> · ${esc(e ? e.asset_tag + " " + e.name : r.epc)}</div>`;
        })
        .join("");
  }
  draw();
  async function add(reads) {
    s.reads.push(...reads);
    await persist();
    draw();
    if (reads.length) beep();
  }
  const epc = $("[name=epc]");
  $("form").onsubmit = (e) => {
    e.preventDefault();
    add(hid(epc.value));
    epc.value = "";
    epc.focus();
  };
  $("[type=file]").onchange = async (e) =>
    add(fromFile(await e.target.files[0].text()));
  $("#simulate").onclick = () => {
    const ids = classify(ref, s).expected.map((e) => e.id);
    add(
      simulate(
        ref.tags.filter((t) => ids.includes(t.equipment)),
        Number($("#rate").value) / 100,
      ),
    );
  };
  if ($("canvas")) {
    const canvas = $("canvas"),
      ctx = canvas.getContext("2d");
    ctx.lineWidth = 3;
    if (s.signature) {
      const img = new Image();
      img.onload = () => ctx.drawImage(img, 0, 0);
      img.src = s.signature;
    }
    const point = (e) => [
      (e.offsetX * 600) / canvas.clientWidth,
      (e.offsetY * 200) / canvas.clientHeight,
    ];
    canvas.onpointerdown = (e) => {
      canvas.setPointerCapture(e.pointerId);
      ctx.beginPath();
      ctx.moveTo(...point(e));
    };
    canvas.onpointermove = (e) => {
      if (canvas.hasPointerCapture(e.pointerId)) {
        ctx.lineTo(...point(e));
        ctx.stroke();
      }
    };
    canvas.onpointerup = () => {
      s.signature = canvas.toDataURL();
      persist();
    };
    $("#clear").onclick = () => {
      ctx.clearRect(0, 0, 600, 200);
      delete s.signature;
      persist();
    };
  }
  $("#cancel").onclick = async () => {
    if (confirm("Descartar esta conferência?")) {
      state.session = null;
      await persist();
      screen();
    }
  };
  $("#finish").onclick = async () => {
    if (s.driver_person_id && !s.signature)
      return notice("Colete a assinatura do motorista.");
    if (!s.reads.length && !confirm("Concluir sem leituras?")) return;
    $("#finish").disabled = true;
    const local = classify(ref, s);
    const ids = new Set(local.rows.map((r) => r.equipment_id));
    s.assignments = Object.fromEntries(
      ref.equipment.filter((x) => ids.has(x.id)).map((x) => [x.id, x.vehicle]),
    );
    state.queue.push({ s, rows: local.rows, kit: local.kit });
    state.session = null;
    await persist();
    await screen();
    if (navigator.onLine) sync();
  };
}
function historyView() {
  $("#history").innerHTML = state.history
    .map(
      (x) =>
        `<div class="card"><b>${esc(x.title)}</b><p>${esc(x.summary)}</p>${x.changes.map((c) => `<div class="warn line">${esc(c)}</div>`).join("")}</div>`,
    )
    .join("");
}
async function sync() {
  if (busy) return;
  if (!state.queue.length) return notice("Fila vazia.");
  busy = true;
  try {
    while (state.queue.length) {
      const { s, rows, kit } = state.queue[0];
      const result = await api("sync/sessions", {...s,queue_depth:state.queue.length-1}, "POST", state.token);
      const changes = [];
      const map = (list) =>
        new Map(list.map((x) => [x.epc || x.equipment_id, x.result_status]));
      const before = map(rows),
        after = map(result.results);
      for (const key of new Set([...before.keys(), ...after.keys()]))
        if (before.get(key) !== after.get(key))
          changes.push(
            `${key} · ${results[before.get(key)] || "—"} → ${results[after.get(key)] || "—"}`,
          );
      if (result.conflicts.length)
        changes.push("Atribuição alterada. Revisão do gestor necessária.");
      if (
        result.kit_incomplete !==
        kit.some((i) => i.mandatory && i.found < i.quantity)
      )
        changes.push("Conformidade do kit alterada pelo servidor.");
      state.history.unshift({
        title:
          types[s.session_type] +
          " · " +
          (result.is_compliant ? "Conforme" : "Com divergências"),
        summary: `Sincronizado · ${result.found_count}/${result.expected_count} encontrados · ${result.missing_count} ausentes`,
        changes,
      });
      state.history = state.history.slice(0, 20);
      state.queue.shift();
      await persist();
      status();
      historyView();
    }
  } catch (e) {
    if (e.status === 401) {
      await store("current", null);
      showLogin();
    } else notice("Sessão mantida na fila. " + e.message);
  } finally {
    busy = false;
  }
}
window.addEventListener("online", () => {
  if ($("#status")) {
    status();
    sync();
  }
});
window.addEventListener("offline", () => {
  if ($("#status")) status();
});
try {
  await start(await api("auth/me"));
} catch (e) {
  const current = await store("current");
  if (
    current &&
    !e.status &&
    current.authenticated > Number(localStorage.getItem("rfidLogout") || 0) &&
    Date.now() - current.authenticated < 8 * 3600000
  )
    await start(current);
  else showLogin();
}
