import { useState } from "react";
import { Camera, KeyRound, LogOut, Moon } from "lucide-react";
import { api } from "../../../apps/web/common.js";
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

export function SettingsPage({ user, canManageUsers, manageUsers, logout, onUserUpdate, saveTheme, themeBusy }) {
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
    execute("password", async () => {
      await api("auth/password", { current_password, new_password }, "PUT");
      form.reset();
    }, "Senha alterada. Suas outras sessões foram encerradas.");
  }

  function message(section) {
    return feedback?.section === section && (
      <p role={feedback.error ? "alert" : "status"} className={feedback.error ? "error" : undefined}>
        {feedback.text}
      </p>
    );
  }

  return (
    <>
      <PageHeader context="Administração / Conta e acesso" title="Configurações" />
      <div className="profile-layout">
        <section className="panel settings-panel">
          <h2>Minha conta</h2>
          <div className="profile-identity">
            <Avatar user={user} />
            <div><strong>{user.username}</strong><small>{user.role}</small></div>
          </div>
          <div className="actions">
            {canManageUsers && <button type="button" onClick={manageUsers}>Usuários e permissões</button>}
            <button type="button" className="with-icon" onClick={logout}><LogOut aria-hidden="true" />Sair</button>
          </div>
        </section>
        <section className="panel settings-panel">
          <h2 className="with-icon"><KeyRound aria-hidden="true" />Alterar senha</h2>
          {message("password")}
          <form onSubmit={changePassword}>
            <fieldset disabled={busy}>
              <label>Senha atual
                <input name="current_password" type="password" autoComplete="current-password" required maxLength={256} />
              </label>
              <label>Nova senha
                <input name="new_password" type="password" autoComplete="new-password" required minLength={12} maxLength={256} />
                <small>Use pelo menos 12 caracteres.</small>
              </label>
              <label>Confirme a nova senha
                <input name="confirmation" type="password" autoComplete="new-password" required minLength={12} maxLength={256} />
              </label>
              <div><button className="primary" type="submit">Salvar senha</button></div>
            </fieldset>
          </form>
        </section>
        <section className="panel settings-panel">
          <h2 className="with-icon"><Camera aria-hidden="true" />Foto de perfil</h2>
          {message("photo")}
          <label>Selecionar foto
            <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={selectPhoto} />
            <small>PNG, JPEG ou WebP de até 10 MB.</small>
          </label>
          {user.avatar && (
            <button type="button" disabled={busy}
              onClick={() => execute("photo", () => savePhoto(null), "Foto removida.")}>
              Remover foto
            </button>
          )}
        </section>
        <section className="panel settings-panel">
          <h2 className="with-icon"><Moon aria-hidden="true" />Aparência</h2>
          {message("theme")}
          <label>Tema
            <select value={user.theme ?? "light"} disabled={busy || themeBusy} onChange={(event) => {
              const theme = event.target.value;
              execute("theme", () => saveTheme(theme), "Tema atualizado.");
            }}>
              <option value="light">Claro</option>
              <option value="dark">Escuro</option>
            </select>
          </label>
        </section>
      </div>
    </>
  );
}
