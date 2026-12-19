import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { apiRequest } from './api.js';
import { EdpLogo } from './components/edp-logo.jsx';
import { Inventory } from './pages/inventory.jsx';
import '@fontsource/mulish/latin-400.css';
import '@fontsource/mulish/latin-600.css';
import '@fontsource/mulish/latin-700.css';
import './styles.css';

function AuthForm({ onLogin }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const user = await apiRequest('/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      onLogin(user);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth">
      <header><EdpLogo /><h1>Acesse sua conta</h1></header>
      <section className="panel">
        {error && <p className="error" role="alert">{error}</p>}
        <form onSubmit={submit}>
          <fieldset disabled={busy}>
            <label>Usuário
              <input required minLength={3} maxLength={40} pattern={'[A-Za-z0-9_.\\-]+'} placeholder="Digite seu usuário"
                autoComplete="username" value={username} onChange={event => setUsername(event.target.value)} />
            </label>
            <label>Senha
              <input required type="password" minLength={8} maxLength={128} placeholder="Digite sua senha"
                autoComplete="current-password"
                value={password} onChange={event => setPassword(event.target.value)} />
            </label>
            <div className="actions">
              <button className="primary" type="submit">Entrar</button>
            </div>
          </fieldset>
        </form>
      </section>
    </main>
  );
}

function App() {
  const [user, setUser] = useState(undefined);
  const [error, setError] = useState('');

  async function restoreSession() {
    setError('');
    try {
      setUser(await apiRequest('/auth/me'));
    } catch (failure) {
      if (failure.status === 401) setUser(null);
      else setError('Não foi possível conectar à API.');
    }
  }

  useEffect(() => { restoreSession(); }, []);

  if (user === undefined) {
    return <main className="auth">{error
      ? <><p role="alert">{error}</p><button onClick={restoreSession}>Tentar novamente</button></>
      : <p role="status">Verificando sessão…</p>}</main>;
  }
  if (!user) return <AuthForm onLogin={setUser} />;
  return <Inventory user={user} onUserUpdate={setUser} onSessionEnd={() => setUser(null)} />;
}

createRoot(document.getElementById('root')).render(<App />);
