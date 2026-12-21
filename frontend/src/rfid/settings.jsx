import { useEffect, useState } from "react";
import { Camera, KeyRound, LogOut, Moon } from "lucide-react";
import { api, all, notice } from "../../../apps/web/common.js";
import PageHeader from "../components/page-header.jsx";

export function Avatar({ user }) {
  return (
    <span className="avatar" aria-hidden="true">
      {user.avatar ? <img src={user.avatar} alt="" /> : user.username.slice(0, 2).toUpperCase()}
    </span>
  );
}

async function preparePhoto(file) {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type) || file.size > 10 * 1024 * 1024) {
    throw new Error("Selecione uma imagem PNG, JPEG ou WebP de até 10 MB.");
  }
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("Não foi possível ler essa imagem.");
  }
  try {
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 256 / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/webp", 0.85);
  } finally {
    bitmap.close();
  }
}

export function SettingsPage({
  passwordPolicy,
  user,
  canManageUsers,
  manageUsers,
  logout,
  onUserUpdate,
  saveTheme,
  themeBusy,
}) {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);

  async function execute(section, operation, success) {
    setBusy(true);
    setFeedback(null);
    try {
      await operation();
      setFeedback({ section, text: success });
    } catch (error) {
      setFeedback({ section, text: error.message, error: true });
    } finally {
      setBusy(false);
    }
  }

  async function savePhoto(avatar) {
    const profile = await api("auth/profile", { avatar }, "PATCH");
    onUserUpdate({ avatar: profile.avatar });
  }

  function selectPhoto(event) {
    const file = event.target.files[0];
    event.target.value = "";
    if (file) {
      execute("photo", async () => savePhoto(await preparePhoto(file)), "Foto atualizada.");
    }
  }

  function changePassword(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const { current_password, new_password, confirmation } = Object.fromEntries(new FormData(form));
    if (new_password !== confirmation) {
      setFeedback({ section: "password", text: "A confirmação deve ser igual à nova senha.", error: true });
      return;
    }
    execute(
      "password",
      async () => {
        await api("auth/password", { current_password, new_password }, "PUT");
        form.reset();
      },
      "Senha alterada. Suas outras sessões foram encerradas.",
    );
  }

  function message(section) {
    return (
      feedback?.section === section && (
        <p role={feedback.error ? "alert" : "status"} className={feedback.error ? "error" : undefined}>
          {feedback.text}
        </p>
      )
    );
  }

  return (
    <>
      <PageHeader context="Administração / Conta e acesso" title="Configurações da conta" />
      <div className="profile-layout">
        <Personal user={user} onUserUpdate={onUserUpdate} />
        <section className="panel settings-panel">
          <h2>Minha conta</h2>
          <div className="profile-identity">
            <Avatar user={user} />
            <div>
              <strong>{user.username}</strong>
              <small>{user.role}</small>
            </div>
          </div>
          <div className="actions">
            {canManageUsers && (
              <button type="button" onClick={manageUsers}>
                Usuários e permissões
              </button>
            )}
            <button type="button" className="with-icon" onClick={logout}>
              <LogOut aria-hidden="true" />
              Sair
            </button>
          </div>
        </section>
        <section className="panel settings-panel">
          <h2 className="with-icon">
            <KeyRound aria-hidden="true" />
            Alterar senha
          </h2>
          {message("password")}
          <form onSubmit={changePassword}>
            <fieldset disabled={busy}>
              <label>
                Senha atual
                <input
                  name="current_password"
                  type="password"
                  autoComplete="current-password"
                  required
                  maxLength={256}
                />
              </label>
              <label>
                Nova senha
                <input
                  name="new_password"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={passwordPolicy.minimum}
                  maxLength={256}
                />
                <small>{passwordPolicy.hint}</small>
              </label>
              <label>
                Confirme a nova senha
                <input
                  name="confirmation"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={passwordPolicy.minimum}
                  maxLength={256}
                />
              </label>
              <div>
                <button className="primary" type="submit">
                  Salvar senha
                </button>
              </div>
            </fieldset>
          </form>
        </section>
        <section className="panel settings-panel">
          <h2 className="with-icon">
            <Camera aria-hidden="true" />
            Foto de perfil
          </h2>
          {message("photo")}
          <label>
            Selecionar foto
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              disabled={busy}
              onChange={selectPhoto}
            />
            <small>PNG, JPEG ou WebP de até 10 MB.</small>
          </label>
          {user.avatar && (
            <button
              type="button"
              disabled={busy}
              onClick={() => execute("photo", () => savePhoto(null), "Foto removida.")}
            >
              Remover foto
            </button>
          )}
        </section>
        <section className="panel settings-panel">
          <h2 className="with-icon">
            <Moon aria-hidden="true" />
            Aparência
          </h2>
          {message("theme")}
          <label>
            Tema
            <select
              value={user.theme ?? "light"}
              disabled={busy || themeBusy}
              onChange={(event) => {
                const theme = event.target.value;
                execute("theme", () => saveTheme(theme), "Tema atualizado.");
              }}
            >
              <option value="light">Claro</option>
              <option value="dark">Escuro</option>
            </select>
          </label>
        </section>
      </div>
    </>
  );
}

function Personal({ user, onUserUpdate }) {
  const [prefs, setPrefs] = useState(user.preferences || {});
  const [email, setEmail] = useState(user.email);
  const [activity, setActivity] = useState(null);
  const [sites, setSites] = useState({});
  const [secret, setSecret] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api("auth/activity")
      .then((data) => {
        setActivity(data);
        if (data.person) {
          const { full_name, phone, employee_code, job_title } = data.person;
          setPrefs((current) => ({
            name: full_name || "",
            phone: phone || "",
            employee: employee_code || "",
            job: job_title || "",
            ...current,
          }));
        }
      })
      .catch((e) => notice(e.message));
    all("location")
      .then((rows) => setSites(Object.fromEntries(rows.map((r) => [r.id, r.name]))))
      .catch((e) => notice(e.message));
  }, []);
  const change = (key, value) => setPrefs({ ...prefs, [key]: value });
  function select(key, title, options) {
    return (
      <label>
        {title}
        <select value={prefs[key] ?? Object.keys(options)[0]} onChange={(e) => change(key, e.target.value)}>
          {Object.entries(options).map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </label>
    );
  }
  async function run(fn) {
    setBusy(true);
    setMessage("");
    try {
      await fn();
    } catch (e) {
      notice(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function download() {
    const data = await api("auth/activity");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    a.download = "minha-conta.json";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  function time(stamp) {
    return new Date(stamp).toLocaleString(prefs.language || "pt-BR", {
      timeZone: prefs.zone || "America/Sao_Paulo",
    });
  }
  return (
    <>
      <form
        className="panel settings-panel controls"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            onUserUpdate(await api("auth/profile", { preferences: prefs, email }, "PATCH"));
            setMessage("Perfil e preferências salvos.");
          });
        }}
      >
        <h2>Perfil</h2>
        <div className="control-row">
          {Object.entries({ name: "Nome", phone: "Telefone", employee: "Matrícula", job: "Cargo" }).map(
            ([k, t]) => (
              <label key={k}>
                {t}
                <input maxLength={120} value={prefs[k] || ""} onChange={(e) => change(k, e.target.value)} />
              </label>
            ),
          )}
          <label>
            E-mail
            <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          {select("site", "Sede padrão", { "": "Todas as sedes", ...sites })}
        </div>
        <h2>Preferências</h2>
        <div className="control-row">
          {select("language", "Idioma de datas e horas", {
            "pt-BR": "Português",
            "en-US": "English",
            "es-ES": "Español",
          })}
          {select(
            "zone",
            "Fuso horário",
            Object.fromEntries(
              ["America/Sao_Paulo", ...Intl.supportedValuesOf("timeZone"), "UTC"].map((z) => [z, z]),
            ),
          )}
          {select("home", "Página inicial", {
            home: "Dashboard",
            equipment: "Equipamentos",
            vehicle: "Veículos",
            alert: "Alertas",
            scan_session: "Sessões",
          })}
          {select("limit", "Itens por página", { 25: 25, 50: 50, 100: 100, 250: 250 })}
        </div>
        <h2>Acessibilidade e tabelas</h2>
        {Object.entries({
          large: "Fonte maior",
          contrast: "Alto contraste",
          shortcuts: "Atalhos de teclado (/ e Ctrl+K)",
          dense: "Tabelas compactas",
          remember: "Salvar colunas neste navegador",
        }).map(([k, t]) => (
          <label key={k}>
            <input
              type="checkbox"
              checked={prefs[k] ?? ["shortcuts", "remember"].includes(k)}
              onChange={(e) => change(k, e.target.checked)}
            />
            {t}
          </label>
        ))}
        <button className="primary" disabled={busy}>
          Salvar perfil e preferências
        </button>
        <span role="status">{message}</span>
      </form>
      <section className="panel settings-panel controls">
        <h2>Segurança da conta</h2>
        {user.mfa_enabled ? (
          <p>MFA ativo por aplicativo autenticador</p>
        ) : (
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              const data = Object.fromEntries(new FormData(e.currentTarget));
              run(async () => {
                const result = await api("auth/mfa", data);
                if (result.secret) setSecret(result.secret);
                else location.reload();
              });
            }}
          >
            <label>
              Senha atual
              <input type="password" name="password" required autoComplete="current-password" />
            </label>
            {secret && (
              <>
                <p>Insira esta chave no autenticador</p>
                <code>{secret}</code>
                <label>
                  Código de seis dígitos
                  <input name="otp" required pattern="[0-9]{6}" />
                </label>
              </>
            )}
            <button disabled={busy}>{secret ? "Confirmar e entrar novamente" : "Configurar MFA"}</button>
          </form>
        )}
        <h3>Sessões ativas</h3>
        {activity?.sessions.map((s, i) => (
          <small key={i}>
            {time(s.started_at)} até {time(s.expires_at)}
          </small>
        ))}
        <button
          disabled={busy}
          onClick={() =>
            run(async () => {
              await api("auth/end-all", {});
              location.reload();
            })
          }
        >
          Encerrar todas as sessões
        </button>
        <h3>Histórico de login</h3>
        {activity?.logins.slice(0, 10).map((l, i) => (
          <small key={i}>{time(l.logged_at)}</small>
        ))}
        <h3>Minha atividade</h3>
        {activity?.actions.slice(0, 10).map((a, i) => (
          <small key={i}>
            {time(a.changed_at)} · {a.table_name} · {a.action}
          </small>
        ))}
        {!activity?.actions.length && <small>Sem ações registradas.</small>}
        <h3>Meus dados (LGPD)</h3>
        <button disabled={busy} onClick={() => run(download)}>
          Exportar dados da conta em JSON
        </button>
      </section>
    </>
  );
}
