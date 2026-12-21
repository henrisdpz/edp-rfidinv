import { useEffect, useState } from "react";
import { all, api, notice } from "../../../apps/web/common.js";
import PageHeader from "../components/page-header.jsx";
import { go } from "./navigation.jsx";
import { names } from "./records.js";

const sections = [
  "Regras de inventário",
  "RFID e tags",
  "Coletores",
  "Alertas e notificações",
  "Segurança",
  "Listas configuráveis",
  "Dados e privacidade",
  "Saúde do sistema",
];
const roles = ["ADMIN", "MANAGER", "OPERATOR", "AUDITOR", "VIEWER"];
const toggle = (list, item) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);

function Configuration({ meta, permissions = false, refreshMeta }) {
  const [data, setData] = useState();
  const [p, set] = useState();
  const [tab, choose] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    Promise.all([api("admin/settings"), all("location"), all("app_user")])
      .then(([status, sites, users]) => {
        setData({ ...status, sites, users });
        set(status.policy);
      })
      .catch((e) => setError(e.message));
  }, []);
  if (!p) return <p role="status">{error || "Carregando…"}</p>;
  function put(k, value) {
    set({ ...p, [k]: value });
  }
  function nested(k, id, value) {
    put(k, { ...p[k], [id]: value });
  }
  function number(k, title, min = 1, max = 3650) {
    return (
      <label>
        {title}
        <input
          type="number"
          required
          min={min}
          max={max}
          value={p[k]}
          onChange={(e) => put(k, e.target.value === "" ? "" : Number(e.target.value))}
        />
      </label>
    );
  }
  function check(title, checked, onChange, disabled = false) {
    return (
      <label key={title}>
        <input type="checkbox" checked={checked} onChange={onChange} disabled={disabled} />
        {title}
      </label>
    );
  }
  async function save(e) {
    e.preventDefault();
    setBusy(true);
    try {
      const saved = await api("admin/settings", p, "PUT");
      set(saved);
      notice("Configurações salvas.");
      if (permissions) location.reload();
      else await refreshMeta();
    } catch (e) {
      notice(e.message);
    } finally {
      setBusy(false);
    }
  }
  const types = { ...meta.enums["ops.alert_type"], INVENTORY_OVERDUE: "Inventário atrasado" };
  const severities = Object.entries(meta.enums["ops.alert_severity"]);
  return (
    <div className={permissions ? "" : "admin-layout"}>
      {!permissions && (
        <nav aria-label="Configurações">
          {sections.map((title, i) => (
            <button key={title} aria-pressed={tab === i} onClick={() => choose(i)}>
              {title}
            </button>
          ))}
        </nav>
      )}
      <form className="panel controls" onSubmit={save}>
        {permissions ? (
          <Matrix profiles={p.profiles} update={(v) => put("profiles", v)} />
        ) : (
          <>
            <h2>{sections[tab]}</h2>
            {tab === 0 && (
              <>
                <h3>Frequência padrão por tipo de sede (dias)</h3>
                <div className="control-row">
                  {Object.entries(meta.enums["core.location_type"]).map(([id, t]) => (
                    <label key={id}>
                      {t}
                      <input
                        type="number"
                        min={1}
                        max={3650}
                        required
                        value={p.frequencies[id] ?? 30}
                        onChange={(e) => nested("frequencies", id, +e.target.value)}
                      />
                    </label>
                  ))}
                </div>
                <h3>Suspeita de perda</h3>
                <div className="control-row">
                  {number("missing_sessions", "Sessões consecutivas")}
                  {number("missing_days", "Dias de ausência")}
                </div>
                {check("Exigir assinatura para concluir conferências", p.signature, () =>
                  put("signature", !p.signature),
                )}
                {check("Exigir justificativa para ignorar divergência", p.justification, () =>
                  put("justification", !p.justification),
                )}
              </>
            )}
            {tab === 1 && (
              <>
                <div className="control-row">
                  <label>
                    EPC hexadecimal
                    <select value={p.epc} onChange={(e) => put("epc", +e.target.value)}>
                      <option value="0">8 a 64 caracteres</option>
                      <option value="24">96 bits</option>
                      <option value="32">128 bits</option>
                    </select>
                  </label>
                  {number("power", "Potência padrão (dBm)", 0, 33)}
                  {number("rssi", "RSSI mínimo (dBm)", -120, 0)}
                </div>
                {check("Exigir retirada da tag anterior antes da troca", p.replacement, () =>
                  put("replacement", !p.replacement),
                )}
              </>
            )}
            {tab === 2 && (
              <>
                <p>
                  Consulte sede, última sincronização e versão do aplicativo. O token é exibido uma vez ao
                  cadastrar. Para revogá-lo, abra o coletor.
                </p>
                <button type="button" onClick={() => go("reader")}>
                  Gerenciar coletores
                </button>
              </>
            )}
            {tab === 3 && (
              <>
                <h3>Notificações no aplicativo por severidade</h3>
                <div className="scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Alerta</th>
                        {severities.map(([k, t]) => (
                          <th key={k}>{t}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {Object.entries(types).map(([id, t]) => {
                        const selected = p.channels[id] ?? severities.map(([k]) => k);
                        return (
                          <tr key={id}>
                            <td>{t}</td>
                            {severities.map(([k, label]) => (
                              <td key={k}>
                                <input
                                  type="checkbox"
                                  aria-label={t + " · " + label}
                                  checked={selected.includes(k)}
                                  onChange={() => nested("channels", id, toggle(selected, k))}
                                />
                              </td>
                            ))}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <h3>Destinatários por sede</h3>
                <div className="control-row">
                  {data.sites.map((s) => (
                    <label key={s.id}>
                      {s.name}
                      <select
                        multiple
                        value={(p.recipients[s.id] || "").split(",")}
                        onChange={(e) =>
                          nested(
                            "recipients",
                            s.id,
                            Array.from(e.target.selectedOptions, (x) => x.value)
                              .filter(Boolean)
                              .join(","),
                          )
                        }
                      >
                        <option value="">Todos com acesso</option>
                        {data.users
                          .filter((u) => u.is_active)
                          .map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.username}
                            </option>
                          ))}
                      </select>
                    </label>
                  ))}
                </div>
                <h3>Antecedência de vencimento</h3>
                <div className="control-row">
                  {[30, 15, 7].map((d) =>
                    check(d + " dias", p.leads.includes(d), () => put("leads", toggle(p.leads, d))),
                  )}
                  {number("dedup", "Deduplicação (horas)", 0, 8760)}
                </div>
              </>
            )}
            {tab === 4 && (
              <>
                <div className="control-row">
                  {number("minimum", "Tamanho mínimo da senha", 8, 128)}
                  {number("hours", "Sessão (horas)", 1, 72)}
                  {number("attempts", "Tentativas antes do bloqueio de 15 min", 2, 20)}
                </div>
                <h3>Requisitos de senha</h3>
                <small>Exigir pelo menos um caractere de cada tipo selecionado nas novas senhas.</small>
                <div className="control-row">
                  {Object.entries({
                    upper: "Letra maiúscula",
                    lower: "Letra minúscula",
                    digit: "Número",
                    special: "Caractere especial",
                  }).map(([key, title]) =>
                    check(title, p.password_requirements.includes(key), () =>
                      put("password_requirements", toggle(p.password_requirements, key)),
                    ),
                  )}
                </div>
                <h3>MFA obrigatório por perfil</h3>
                <div className="control-row">
                  {roles.map((r) =>
                    check(r, p.mfa.includes(r), () => put("mfa", toggle(p.mfa, r)), r === "ADMIN"),
                  )}
                </div>
                <label>
                  Redes IP autorizadas (CIDR, separadas por espaços)
                  <input
                    placeholder="Em branco permite todas as redes"
                    value={p.networks}
                    onChange={(e) => put("networks", e.target.value)}
                  />
                </label>
                <h3>SSO corporativo</h3>
                {data.oidc_issuer ? (
                  <>
                    {check("Ativar OpenID Connect (OIDC)", p.sso === "OIDC", () =>
                      set({ ...p, sso: p.sso ? "" : "OIDC", issuer: data.oidc_issuer }),
                    )}
                    <small>Provedor · {data.oidc_issuer}</small>
                  </>
                ) : (
                  <small>
                    Para ativar OpenID Connect, configure o emissor, o cliente, os segredos e a URL de retorno
                    HTTPS no servidor.
                  </small>
                )}
              </>
            )}
            {tab === 5 && (
              <>
                <small>Um valor por linha.</small>
                {Object.entries({
                  loss: "Motivos de baixa",
                  tag: "Motivos de troca de tag",
                  ignore: "Motivos para ignorar divergência",
                  maintenance: "Tipos de manutenção",
                }).map(([id, t]) => (
                  <label key={id}>
                    {t}
                    <textarea
                      rows={4}
                      value={p.lists[id] || ""}
                      onChange={(e) => nested("lists", id, e.target.value)}
                    />
                  </label>
                ))}
              </>
            )}
            {tab === 6 && (
              <>
                {number("retention", "Retenção de leituras brutas (meses)", 1, 120)}
                <small>
                  A rotina remove partições antigas de forma definitiva. Confira o backup antes de reduzir o
                  prazo.
                </small>
                <button type="button" onClick={() => go("account")}>
                  Exportar meus dados (LGPD)
                </button>
                <h3>Backup</h3>
                {data.backup ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        const result = await api("admin/backup", {});
                        notice("Backup salvo no servidor · " + result.name);
                      } catch (e) {
                        notice(e.message);
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    Gerar backup no servidor
                  </button>
                ) : (
                  <small>Configure pg_dump e RFID_BACKUP_DIR no servidor para gerar backups.</small>
                )}
              </>
            )}
            {tab === 7 && (
              <>
                <p>API online · SmartTrack {data.version}</p>
                <p>
                  Última execução dos jobs ·{" "}
                  {data.last_job_at ? new Date(data.last_job_at).toLocaleString("pt-BR") : "Sem registro"}
                </p>
                <p>Sessões abertas no servidor · {data.open_sessions}</p>
                <p>Fila de sincronização · {data.queue ?? "Sem registro"}</p>
                <small>
                  Saldo informado pelos coletores no último envio. Leituras ainda offline podem não aparecer.
                </small>
              </>
            )}
          </>
        )}
        {(permissions || ![2, 7].includes(tab)) && (
          <div>
            <button className="primary" disabled={busy}>
              Salvar alterações
            </button>
          </div>
        )}
      </form>
    </div>
  );
}

export function Admin({ meta, refreshMeta }) {
  return (
    <>
      <PageHeader context="Sistema / Administração" title="Configurações" />
      <Configuration meta={meta} refreshMeta={refreshMeta} />
    </>
  );
}

export function Permissions({ meta }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="panel controls" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Perfis e matriz de permissões</summary>
      {open && <Configuration meta={meta} permissions />}
    </details>
  );
}

function Matrix({ profiles, update }) {
  const [role, select] = useState("MANAGER");
  const [name, setName] = useState("");
  const profile = profiles[role] || {};
  const base = profile.base?.[0] || role;
  const manager = ["MANAGER", "ADMIN"].includes(base);
  function clone() {
    const id = name.trim();
    if (!id || roles.includes(id) || Object.hasOwn(profiles, id) || Object.hasOwn(Object.prototype, id))
      return notice("Informe um nome único.");
    update({ ...profiles, [id]: { ...profile, base: [base] } });
    select(id);
    setName("");
  }
  function box(resource, action, title, allowed = true) {
    const blocked = profile[resource] || [];
    return (
      <input
        type="checkbox"
        aria-label={title}
        disabled={!allowed || role === "ADMIN"}
        checked={allowed && !blocked.includes(action)}
        onChange={() => update({ ...profiles, [role]: { ...profile, [resource]: toggle(blocked, action) } })}
      />
    );
  }
  const actions = {
    view: "Ver",
    create: "Criar",
    edit: "Editar",
    delete: "Excluir",
    export: "Exportar",
    approve: "Aprovar",
  };
  const resources = [
    "equipment",
    "vehicle",
    "location",
    "reader",
    "tag",
    "person",
    "alert",
    "scan_session",
    "maintenance_order",
    "reports",
  ];
  return (
    <>
      <div className="control-row">
        <label>
          Perfil
          <select value={role} onChange={(e) => select(e.target.value)}>
            {[...new Set([...roles, ...Object.keys(profiles)])].map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </label>
        <label>
          Nome da cópia
          <input maxLength={64} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <button type="button" disabled={role === "ADMIN"} onClick={clone}>
          Clonar perfil
        </button>
      </div>
      <small>
        Perfil base {base}. A cópia pode restringir as permissões desse perfil. Administradores têm acesso
        integral.
      </small>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th>Recurso</th>
              {Object.values(actions).map((t) => (
                <th key={t}>{t}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {resources.map((r) => (
              <tr key={r}>
                <td>{names[r]}</td>
                {Object.entries(actions).map(([k, t]) => {
                  const can =
                    k === "view" ||
                    k === "export" ||
                    (k === "approve"
                      ? (r === "scan_session" && (manager || base === "OPERATOR")) ||
                        (r === "maintenance_order" && manager)
                      : r === "reports"
                        ? false
                        : r === "scan_session"
                          ? k === "create" && (manager || base === "OPERATOR")
                          : manager && (r === "alert" ? k === "edit" : r !== "tag" || k !== "delete"));
                  return <td key={k}>{box(r, k, names[r] + " · " + t, can)}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h3>Permissões sensíveis</h3>
      {[
        ["sensitive", "personal", "Ver dados pessoais"],
        ["scan_result", "resolve", "Resolver divergência"],
        ["scan_result", "ignore", "Ignorar divergência"],
        ["equipment", "loss", "Dar baixa em equipamento"],
        ["maintenance_order", "approve", "Aprovar manutenção"],
        ["reports", "export", "Exportar relatórios"],
      ].map(([r, k, t]) => (
        <label key={t}>
          {box(r, k, t, manager || r === "reports")}
          {t}
        </label>
      ))}
    </>
  );
}
