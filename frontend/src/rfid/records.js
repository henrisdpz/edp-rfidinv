import { $, esc, api, all, formData, options, notice, results, types } from "../../../apps/web/common.js";
export const groups = {
  "Visão geral": {
    home: "Dashboard",
    equipment: "Equipamentos",
    hierarchy: "Hierarquia",
    geolocation: "Geolocalização",
    vehicle: "Veículos",
    scan_session: "Sessões",
    divergences: "Divergências",
    alert: "Alertas",
    maintenance_order: "Manutenção",
    inventory_schedule: "Agenda",
    cadastros: "Cadastro",
    reports: "Relatórios",
    account: "Minha conta",
    settings: "Configurações",
    app_user: "Usuários e permissões",
  },
  "Dados mestres": {
    location: "Sedes",
    location_zone: "Zonas",
    vehicle_compartment: "Compartimentos",
    person: "Pessoas",
    supplier: "Fornecedores",
    equipment_category: "Categorias",
    equipment_model: "Modelos",
    equipment_kit: "Kits",
    equipment_kit_item: "Itens dos kits",
    tag: "Tags RFID",
    reader: "Coletores",
  },
  Relatórios: {
    compliance: "Conformidade",
    unseen: "Não vistos",
    due: "Vencimentos",
    kits: "Kit × atribuído",
    schedule: "Inventários por sede",
  },
  Histórico: {
    movement: "Movimentações",
    equipment_assignment: "Atribuições",
    vehicle_location_assignment: "Bases dos veículos",
    tag_binding: "Vínculos de tags",
    scan_result: "Resultados",
    audit_log: "Auditoria",
  },
};
export const names = Object.assign({}, ...Object.values(groups));

export const registryGroups = {
  Estrutura: ["location", "location_zone", "vehicle_compartment"],
  "Pessoas e fornecedores": ["person", "supplier"],
  "Catálogo de equipamentos": [
    "equipment_category",
    "equipment_model",
    "equipment_kit",
    "equipment_kit_item",
  ],
  "Infraestrutura RFID": ["tag", "reader"],
};

const descriptions = {
  equipment: "Inventário / Controle patrimonial",
  hierarchy: "Inventário / Estrutura de ativos",
  vehicle: "Inventário / Frota",
  scan_session: "Operações / Conferências RFID",
  divergences: "Monitoramento / Conciliação de inventário",
  alert: "Monitoramento / Ocorrências",
  maintenance_order: "Operações / Ordens de serviço",
  inventory_schedule: "Operações / Planejamento de inventário",
  app_user: "Administração / Controle de acesso",
};

export function pageContext(page) {
  if (descriptions[page]) return descriptions[page];
  const registry = Object.entries(registryGroups).find(([, ids]) => ids.includes(page));
  if (registry) return "Dados mestres / " + registry[0];
  if (Object.hasOwn(groups.Histórico, page)) return "Histórico / Rastreabilidade";
  return "Relatórios / Indicadores de inventário";
}
const labels = {
  id: "Identificador",
  name: "Nome",
  asset_tag: "Patrimônio",
  location: "Localização",
  manufacturer: "Fabricante",
  category: "Categoria",
  parent_id: "Ativo pai",
  due_on: "Vencimento",
  streak: "Faltas seguidas",
  suspect: "Suspeita de perda",
  since: "Ausente desde",
  zone: "Zona",
  overdue: "Em atraso",
  assigned: "Atribuído",
  quantity_required: "Exigido",
  next_due_on: "Próxima data",
  epc: "EPC",
  status: "Situação",
  is_compliant: "Conforme",
  plate: "Placa",
  session_type: "Conferência",
  ended_at: "Fechamento",
  expected_count: "Esperados",
  found_count: "Encontrados",
  extra_count: "Extras",
  missing_count: "Ausentes",
  unknown_count: "Desconhecidos",
  result_status: "Resultado",
  resolution_status: "Tratamento",
  alert_type: "Alerta",
  session_id: "Sessão",
  last_seen_at: "Última leitura",
};
const dialog = $("#record");
dialog.addEventListener("close", () => document.body.append($("#notice")));
export function controller(user, meta, page, refresh) {
  const refs = {},
    lookup = {};
  const translations = Object.assign({}, ...Object.values(meta.enums), results, types, {
    INVENTORY_OVERDUE: "Inventário atrasado",
  });
  const admin = () => !user.scoped && ["ADMIN", "MANAGER"].includes(user.role);
  function label(r) {
    return (
      [
        r.asset_tag || r.code || r.fleet_code,
        r.name || r.plate || r.model_name || r.full_name || r.username || r.epc || r.order_number || r.title,
      ]
        .filter(Boolean)
        .join(" · ") || r.id
    );
  }
  function register(n, rows) {
    refs[n] = rows;
    for (const row of rows) lookup[row.id] = label(row);
  }
  async function loadRefs(fields) {
    await Promise.all(
      [...new Set(fields.filter((x) => x && !refs[x] && meta.entities[x]))].map(async (n) => {
        try {
          register(n, await all(n));
        } catch (e) {
          if (e.status === 403) register(n, []);
          else throw e;
        }
      }),
    );
  }
  function value(x) {
    if (x == null) return "—";
    if (typeof x === "boolean") return x ? "Sim" : "Não";
    if (typeof x === "object") return JSON.stringify(x);
    if (/^\d{4}-\d\d-\d\dT/.test(x))
      return new Date(x).toLocaleString(user.preferences?.language || "pt-BR", {
        timeZone: user.preferences?.zone || "America/Sao_Paulo",
      });
    if (/^\d{4}-\d\d-\d\d$/.test(x)) return x.split("-").reverse().join("/");
    return lookup[x] || translations[x] || x;
  }
  function table(rows, action = false, entity = page, hidden = []) {
    if (!rows.length) return '<div class="card muted">Nenhum registro encontrado.</div>';
    const preferred =
      entity === "app_user"
        ? [
            "username",
            "role",
            "custom_role",
            "scope_site",
            "scope_zone",
            "is_active",
            "mfa_enabled",
            "last_login_at",
          ]
        : entity === "reader"
          ? ["code", "name", "location_id", "last_sync_at", "app_version", "queue_depth", "is_active"]
          : entity === "equipment"
            ? [
                "asset_tag",
                "name",
                "category",
                "manufacturer",
                "parent_id",
                "location",
                "current_vehicle_id",
                "status",
              ]
            : [];
    const keys = [...new Set([...preferred, ...Object.keys(rows[0])])].filter(
      (k) => k !== "id" && !hidden.includes(k) && (k === "last_login_at" || rows.some((r) => r[k] != null)),
    );
    const cols = meta.entities[entity]?.columns || {};
    return `<div class="scroll"><table><thead><tr>${action ? "<th>Ações</th>" : ""}${keys.map((k) => `<th>${esc(labels[k] || cols[k]?.label || k)}</th>`).join("")}</tr></thead><tbody>${rows.map((row, i) => `<tr>${action ? `<td><button data-i="${i}">Abrir</button></td>` : ""}${keys.map((k) => `<td title="${esc(value(row[k]))}">${esc(value(row[k]))}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  }
  function modal(title, html) {
    document.body.append($("#notice"));
    dialog.innerHTML = `<div class="row spread"><h2>${esc(title)}</h2><button id="back">Fechar</button></div><div class="stack">${html}</div>`;
    $("#back").onclick = () => dialog.close();
    dialog.showModal();
  }
  function input(k, f, v) {
    let attr = `name="${k}" ${f.required ? "required" : ""}`;
    let list = f.ref
      ? (refs[f.ref] || []).map((r) => [r.id, label(r)])
      : f.type === "boolean"
        ? [
            [true, "Sim"],
            [false, "Não"],
          ]
        : meta.enums[f.type]
          ? Object.entries(meta.enums[f.type]).filter(([id]) => id !== "SERVICE")
          : null;
    let type =
      f.type === "date"
        ? "date"
        : f.type === "password"
          ? "password"
          : f.type === "timestamptz"
            ? "datetime-local"
            : /^(smallint|bigint|integer|numeric)/.test(f.type)
              ? "number"
              : "text";
    if (type === "datetime-local" && v) {
      const d = new Date(v);
      v = new Date(+d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    }
    const content = list
      ? `<select ${attr}>${options(list, v, "—")}</select>`
      : `<input ${attr} type="${type}" step="any" value="${esc(typeof v === "object" && v ? JSON.stringify(v) : v)}">`;
    return `<label>${esc(labels[k] || f.label)}${f.required ? " *" : ""}${content}${type === "password" ? `<small>${esc(meta.password_policy.hint)}</small>` : ""}</label>`;
  }
  async function submit(path, data, method) {
    const result = await api(path, data, method);
    dialog.close();
    refresh();
    if (result?.device_token || result?.otp_secret)
      modal(
        "Guarde esta chave agora",
        `<p>${result.device_token ? "Token do coletor" : "Chave TOTP para o autenticador"}</p><pre>${esc(result.device_token || result.otp_secret)}</pre>`,
      );
    else notice("Alterações salvas.");
  }
  async function edit(row = {}) {
    const form = { ...meta.entities[page].form };
    if (page === "inventory_schedule" && !row.id)
      form.frequency_days = {
        ...form.frequency_days,
        required: false,
        label: "Intervalo em dias (vazio usa o padrão)",
      };
    if (page === "equipment" && !row.id)
      form.initial_vehicle_id = { ref: "vehicle", label: "Veículo inicial" };
    await loadRefs(Object.values(form).map((f) => f.ref));
    modal(
      names[page],
      `<form class="stack"><div class="form">${Object.entries(form)
        .map(([k, f]) => input(k, f, row[k]))
        .join("")}</div><div class="actions"><button class="primary">Salvar</button></div></form>`,
    );
    if (page === "equipment" && row.id) {
      const excluded = new Set([row.id]);
      const children = new Map();
      for (const item of refs.equipment) {
        if (!children.has(item.parent_id)) children.set(item.parent_id, []);
        children.get(item.parent_id).push(item.id);
      }
      for (const id of excluded) for (const child of children.get(id) || []) excluded.add(child);
      for (const option of [...dialog.querySelector("[name=parent_id]").options])
        if (excluded.has(option.value)) option.remove();
    }
    $("#record form").onsubmit = async (e) => {
      e.preventDefault();
      const data = formData(e.target);
      for (const [k, x] of Object.entries(data)) {
        if (x === "") {
          if (row[k] != null) data[k] = null;
          else delete data[k];
        } else if (form[k].type === "boolean") data[k] = x === "true";
        else if (form[k].type === "jsonb") data[k] = JSON.parse(x);
        else if (form[k].type === "timestamptz") data[k] = new Date(x).toISOString();
      }
      await submit("records/" + page + (row.id ? "/" + row.id : ""), data, row.id ? "PATCH" : "POST");
    };
  }
  function action(title, path, fields) {
    modal(title, `<form class="stack">${fields}<button class="primary">Confirmar</button></form>`);
    $("#record form").onsubmit = (e) => {
      e.preventDefault();
      const data = formData(e.target);
      for (const k in data) if (data[k] === "") delete data[k];
      submit(path, data);
    };
  }
  async function open(row) {
    const buttons = {};
    let content = `<p class="muted">${esc(row.id)}</p>` + table([row]);
    if (page === "equipment") {
      const items = (await all("movement"))
        .filter((x) => x.equipment_id === row.id)
        .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
      content += "<h3>Linha do tempo</h3>" + table(items, false, "movement");
    }
    if (page === "vehicle")
      content +=
        "<h3>Kit esperado e atribuído</h3>" +
        table((await api("reports/kits")).filter((x) => x.plate === row.plate));
    if (page === "scan_session") {
      const detail = await api("sessions/" + row.id);
      content += table(
        (await all("scan_result")).filter((x) => x.session_id === row.id),
        false,
        "scan_result",
      );
      if (detail.signature?.startsWith("data:image/png;base64,"))
        content += `<img style="max-width:100%" alt="Assinatura" src="${esc(detail.signature)}">`;
    }
    const blocked = meta.denied?.[page] || [];
    if (!blocked.includes("edit") && user.scoped && Object.keys(meta.entities[page]?.form || {}).length)
      buttons.Editar = () => edit(row);
    if (admin()) {
      const reason =
        page === "tag" && meta.lists?.tag
          ? `<label>Motivo<select required name="reason">${options(meta.lists.tag.split("\n").map((v) => [v, v]))}</select></label>`
          : '<label>Motivo<input name="reason" required></label>';
      if (meta.entities[page]?.form && Object.keys(meta.entities[page].form).length) {
        if (!blocked.includes("edit")) buttons.Editar = () => edit(row);
        if (page !== "tag" && !blocked.includes("delete"))
          buttons.Arquivar = () =>
            confirm("Arquivar este registro?") &&
            submit("records/" + page + "/" + row.id, undefined, "DELETE");
      }
      if (page === "tag" && !blocked.includes("edit")) {
        buttons["Vincular ou trocar"] = async () => {
          await loadRefs(["equipment", "vehicle", "person"]);
          action(
            "Vínculo da tag",
            "tags/" + row.id + "/bind",
            `<label>Tipo<select name="entity"><option value="equipment">Equipamento</option><option value="vehicle">Veículo</option><option value="person">Pessoa</option></select></label><label>Destino<select required name="owner_id"></select></label>${reason}`,
          );
          const select = $("[name=entity]");
          select.onchange = () => {
            $("[name=owner_id]").innerHTML = options(refs[select.value].map((x) => [x.id, label(x)]));
          };
          select.onchange();
        };
        buttons.Desativar = () =>
          action(
            "Desativar tag",
            "tags/" + row.id + "/retire",
            '<select name="status"><option value="RETIRED">Aposentada</option><option value="LOST">Perdida</option><option value="DAMAGED">Danificada</option></select>' +
              reason,
          );
      }
      if (page === "equipment")
        buttons["Atribuir ou transferir"] = async () => {
          await loadRefs(["vehicle", "vehicle_compartment", "location", "location_zone"]);
          action(
            "Transferência",
            "equipment/" + row.id + "/assign",
            "<p>Deixe veículo vazio para devolver à sede.</p>" +
              ["vehicle", "vehicle_compartment", "location", "location_zone"]
                .map((n, i) =>
                  input(["vehicle_id", "compartment_id", "location_id", "zone_id"][i], {
                    ref: n,
                    label: names[n],
                  }),
                )
                .join("") +
              reason,
          );
        };
      if (page === "unseen" && row.suspect && !meta.denied?.equipment?.includes("loss"))
        buttons["Confirmar perda"] = () =>
          meta.lists?.loss
            ? action(
                "Confirmar perda",
                "equipment/" + row.id + "/confirm-loss",
                `<label>Motivo<select name="reason" required>${options(meta.lists.loss.split("\n").map((v) => [v, v]))}</select></label>`,
              )
            : confirm("Registrar perda?") && submit("equipment/" + row.id + "/confirm-loss", {});
      if (page === "reader" && !blocked.includes("edit"))
        buttons["Revogar token"] = () =>
          confirm("Revogar o acesso do coletor?") && submit("readers/" + row.id + "/revoke", {});
      if (page === "divergences" || page === "alert")
        buttons.Tratar = () =>
          action(
            "Registrar decisão",
            (page === "alert" ? "alerts" : "divergences") + "/" + row.id,
            `<select name="status"><option value="ACKNOWLEDGED">Reconhecer</option><option value="RESOLVED">Resolver</option>${page === "alert" ? "" : '<option value="IGNORED">Ignorar</option><option value="ESCALATED">Escalar</option>'}</select><label>Justificativa<input ${page === "alert" || meta.justification ? "required" : ""} name="note" list="reasons"><datalist id="reasons">${(
              meta.lists?.ignore || ""
            )
              .split("\n")
              .map((v) => `<option value="${esc(v)}"></option>`)
              .join(
                "",
              )}</datalist></label>${["EXTRA", "WRONG_VEHICLE"].includes(row.result_status) ? '<label>Ao resolver<select name="correct_assignment"><option value="false">Manter atribuição</option><option value="true">Transferir ao destino da sessão</option></select></label>' : ""}`,
          );
    }
    modal(
      names[page],
      `<div class="row">${Object.keys(buttons)
        .map((k, i) => `<button data-a="${i}">${k}</button>`)
        .join("")}</div>${content}`,
    );
    dialog.querySelectorAll("[data-a]").forEach((b) => (b.onclick = Object.values(buttons)[b.dataset.a]));
  }
  return {
    refs,
    register,
    loadRefs,
    value,
    edit,
    open,
    table,
    admin: admin(),
    columns: meta.entities[page]?.columns,
  };
}
