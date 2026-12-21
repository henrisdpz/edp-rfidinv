export function mountLogin(container, { authenticate, onLogin, field = false }) {
  container.innerHTML = `
    <div class="auth">
      <header>
        <img src="/auth-ui/logo.png" alt="EDP" width="1001" height="375">
        <h1>SmartTrack</h1>
        <p>Acesse sua conta</p>
      </header>
      <p class="auth-error" role="alert" hidden></p>
      <form>
        <fieldset>
          <label>Usuário
            <input name="username" required minlength="3" maxlength="40" pattern="[A-Za-z0-9_.\\-]+"
              placeholder="Digite seu usuário" autocomplete="username">
          </label>
          <label>Senha
            <input name="password" type="password" required minlength="8" maxlength="256"
              placeholder="Digite sua senha" autocomplete="current-password">
          </label>
          <button type="submit">Entrar</button>
          <details>
            <summary>Código do autenticador (MFA)</summary>
            <label>Código do autenticador
              <input name="otp" autocomplete="one-time-code" inputmode="numeric">
            </label>
          </details>
        </fieldset>
      </form>
      ${field ? '<a class="auth-management" href="/">Voltar à gestão</a>' : ''}
    </div>`;

  const form = container.querySelector("form");
  if (!field) fetch("/api/v1/auth/provider").then(r=>r.json()).then(({enabled})=>{
    if (!enabled) return;
    const link=document.createElement("a");
    link.href="/api/v1/auth/oidc";
    link.textContent="Entrar com SSO corporativo";
    form.after(link);
  }).catch(()=>{});
  const fieldset = form.querySelector("fieldset");
  const error = container.querySelector(".auth-error");
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (fieldset.disabled) return;
    const data = Object.fromEntries(new FormData(form));
    data.username = data.username.trim();
    fieldset.disabled = true;
    error.hidden = true;
    try {
      await onLogin(await authenticate(data));
    } catch (failure) {
      error.textContent = failure.message;
      error.hidden = false;
    } finally {
      fieldset.disabled = false;
    }
  };
}
