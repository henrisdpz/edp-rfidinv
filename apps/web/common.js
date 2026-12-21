export const $ = (s) => document.querySelector(s);
export const esc = (x) =>
  String(x ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
export const brand =
  '<div class="brand"><img src="/logo.png" alt="EDP">SmartTrack</div>';
export const formData = (f) => Object.fromEntries(new FormData(f));
export const options = (list, current = "", blank = "Selecione") =>
  `<option value="">${blank}</option>` +
  list
    .map(
      ([id, label]) =>
        `<option value="${esc(id)}" ${String(id) === String(current) ? "selected" : ""}>${esc(label)}</option>`,
    )
    .join("");
export async function api(path, data, method = data ? "POST" : "GET", token) {
  const r = await fetch("/api/v1/" + path, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { "X-Device-Token": token } : {}),
    },
    body: data ? JSON.stringify(data) : undefined,
  });
  const value = await r.json();
  if (!r.ok)
    throw Object.assign(
      new Error(value.detail || "Não foi possível concluir."),
      { status: r.status },
    );
  return value;
}
export async function all(name) {
  let items = [],
    cursor = "";
  do {
    const page = await api(
      "records/" + name + "?limit=500" + (cursor ? "&cursor=" + cursor : ""),
    );
    items.push(...page.items);
    cursor = page.next_cursor;
  } while (cursor);
  return items;
}
let timer;
export function notice(text) {
  let box = $("#notice");
  if ($("dialog[open]")) $("dialog").append(box);
  else document.body.append(box);
  box.hidden = false;
  box.textContent = text;
  clearTimeout(timer);
  timer = setTimeout(() => (box.hidden = true), 6500);
}
window.onunhandledrejection = (e) =>
  notice(e.reason?.message || "Verifique a conexão.");
export const results = {
  OK: "Conforme",
  MISSING: "Ausente",
  EXTRA: "Extra",
  WRONG_VEHICLE: "Veículo incorreto",
  UNKNOWN_TAG: "Tag desconhecida",
  INACTIVE_TAG: "Tag inativa",
  DAMAGED: "Danificado",
};
export const types = {
  VEHICLE_CHECK_OUT: "Saída de veículo",
  VEHICLE_CHECK_IN: "Entrada de veículo",
  VEHICLE_AUDIT: "Auditoria de veículo",
  LOCATION_INVENTORY: "Inventário de sede",
  SPOT_CHECK: "Verificação pontual",
};
