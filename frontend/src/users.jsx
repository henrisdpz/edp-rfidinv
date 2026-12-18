import { useEffect, useState } from 'react';
import { Camera, KeyRound, UserPlus } from 'lucide-react';

export const roles = {
  admin: 'Administrador',
  operator: 'Operador',
  viewer: 'Consulta',
};

const roleDescriptions = {
  admin: 'Gerencia usuários e ativos.',
  operator: 'Consulta, cadastra, edita e remove ativos.',
  viewer: 'Consulta ativos e a hierarquia.',
};

function send(api, path, method, data) {
  return api(path, {
    method,
    ...(data && { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }),
  });
}

export function Avatar({ user }) {
  return <span className="avatar" aria-hidden="true">{user.avatar
    ? <img src={user.avatar} alt="" />
    : user.username.slice(0, 2).toUpperCase()}</span>;
}

export function UsersPage({ api, user }) {
  const [users, setUsers] = useState(null);
  const [role, setRole] = useState('viewer');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function load() {
    setError('');
    try { setUsers(await api('/admin/users')); }
    catch (failure) { setError(failure.message); }
  }

  useEffect(() => { load(); }, []);

  async function execute(operation) {
    setBusy(true);
    setError('');
    setNotice('');
    try { await operation(); }
    catch (failure) { setError(failure.message); }
    finally { setBusy(false); }
  }

  function addUser(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = Object.fromEntries(new FormData(form));
    execute(async () => {
      const created = await send(api, '/admin/users', 'POST', data);
      setUsers(current => [...current, created].sort((a, b) => a.username.localeCompare(b.username)));
      form.reset();
      setRole('viewer');
      setNotice('Usuário cadastrado.');
    });
  }

  function changeRole(id, nextRole) {
    execute(async () => {
      const updated = await send(api, '/admin/users/' + id + '/role', 'PUT', { role: nextRole });
      setUsers(current => current.map(account => account.id === id ? updated : account));
      setNotice('Permissão atualizada.');
    });
  }

  function remove(account) {
    if (!window.confirm('Remover a conta de ' + account.username + '? As sessões dessa conta serão encerradas.')) return;
    execute(async () => {
      await send(api, '/admin/users/' + account.id, 'DELETE');
      setUsers(current => current.filter(item => item.id !== account.id));
      setNotice('Usuário removido.');
    });
  }

  return (
    <>
      <header className="inventory-header"><h1>Usuários e permissões</h1></header>
      {error && <p role="alert" className="error">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <div className="layout">
        <section className="panel listing">
          <div className="list-header"><h2>Contas cadastradas</h2></div>
          {users ? <div className="table-wrap">
            <table className="users-table">
              <thead><tr><th>Usuário</th><th>Permissão</th><th>Ações</th></tr></thead>
              <tbody>{users.map(account => {
                const locked = account.protected || account.username === user.username;
                return <tr key={account.id}>
                  <td><strong>{account.username}</strong>{account.protected && <small>Conta administrativa principal</small>}</td>
                  <td><select aria-label={'Permissão de ' + account.username} value={account.role} disabled={busy || locked}
                    onChange={event => changeRole(account.id, event.target.value)}>
                    {Object.entries(roles).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                  </select></td>
                  <td>{locked ? '—' : <button className="remove" disabled={busy} aria-label={'Remover ' + account.username}
                    onClick={() => remove(account)}>Remover</button>}</td>
                </tr>;
              })}</tbody>
            </table>
          </div> : <div className="list-state">{error ? <button onClick={load}>Tentar novamente</button> : 'Carregando usuários…'}</div>}
        </section>
        <section className="panel settings-panel">
          <h2>Novo usuário</h2>
          <form onSubmit={addUser}>
            <fieldset disabled={busy || !users}>
              <label>Usuário
                <input name="username" autoComplete="off" required minLength={3} maxLength={40} pattern={'[A-Za-z0-9_.\-]+'} />
              </label>
              <label>Senha inicial
                <input name="password" autoComplete="new-password" type="password" required minLength={8} maxLength={128} />
              </label>
              <label>Permissão
                <select name="role" value={role} onChange={event => setRole(event.target.value)}>
                  {Object.entries(roles).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
                <small>{roleDescriptions[role]}</small>
              </label>
              <div><button className="primary with-icon"><UserPlus aria-hidden="true" />Cadastrar</button></div>
            </fieldset>
          </form>
        </section>
      </div>
    </>
  );
}

export function ProfilePage({ api, user, onUpdate }) {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);

  async function execute(section, operation, success) {
    setBusy(true);
    setFeedback(null);
    try {
      await operation();
      setFeedback({ section, message: success });
    } catch (failure) {
      setFeedback({ section, message: failure.message, error: true });
    } finally {
      setBusy(false);
    }
  }

  function changeAvatar(avatar) {
    return execute('photo', async () => {
      onUpdate(await send(api, '/auth/avatar', 'PUT', { avatar }));
    }, avatar ? 'Imagem atualizada.' : 'Imagem removida.');
  }

  async function pickPhoto(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 256 * 1024) {
      setFeedback({ section: 'photo', error: true, message: 'Envie uma imagem PNG, JPEG ou WebP de até 256 KB.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => changeAvatar(reader.result);
    reader.onerror = () => setFeedback({ section: 'photo', error: true, message: 'Não foi possível ler a imagem.' });
    reader.readAsDataURL(file);
  }

  function changePassword(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const { current_password, new_password, confirmation } = Object.fromEntries(new FormData(form));
    if (new_password !== confirmation) {
      setFeedback({ section: 'password', error: true, message: 'A confirmação deve ser igual à nova senha.' });
      return;
    }
    execute('password', async () => {
      await send(api, '/auth/password', 'PUT', { current_password, new_password });
      form.reset();
    }, 'Senha alterada. Suas outras sessões foram encerradas.');
  }

  function message(section) {
    return feedback?.section === section && <p role={feedback.error ? 'alert' : 'status'}
      className={feedback.error ? 'error' : undefined}>{feedback.message}</p>;
  }

  return (
    <>
      <header className="inventory-header"><h1>Meu perfil</h1></header>
      <div className="profile-layout">
        <section className="panel settings-panel">
          <h2 className="with-icon"><Camera aria-hidden="true" />Imagem de perfil</h2>
          <div className="profile-identity"><Avatar user={user} /><div><strong>{user.username}</strong><small>{roles[user.role]}</small></div></div>
          {message('photo')}
          <label>Selecionar imagem
            <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={pickPhoto} />
            <small>PNG, JPEG ou WebP até 256 KB.</small>
          </label>
          {user.avatar && <button type="button" disabled={busy} onClick={() => changeAvatar(null)}>Remover imagem</button>}
        </section>
        <section className="panel settings-panel">
          <h2 className="with-icon"><KeyRound aria-hidden="true" />Alterar senha</h2>
          {message('password')}
          <form onSubmit={changePassword}>
            <fieldset disabled={busy}>
              <label>Senha atual<input name="current_password" type="password" autoComplete="current-password" required /></label>
              <label>Nova senha<input name="new_password" type="password" minLength={8} maxLength={128} autoComplete="new-password" required /></label>
              <label>Confirme a nova senha<input name="confirmation" type="password" minLength={8} maxLength={128} autoComplete="new-password" required /></label>
              <div><button className="primary">Salvar senha</button></div>
            </fieldset>
          </form>
        </section>
      </div>
    </>
  );
}
