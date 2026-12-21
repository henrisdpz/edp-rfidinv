import { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { AuthForm } from "../auth.jsx";
import { api } from "../../../apps/web/common.js";
import { go } from "./navigation.jsx";
import { Workspace } from "./workspace.jsx";
import "../styles.css";
import "../pages/dashboard.css";
import "../smarttrack.css";
import "./styles.css";
import "./controls.css";

function App() {
  const [session, setSession] = useState(),
    [error, setError] = useState("");
  async function start(user) {
    if (location.pathname === "/" && !location.hash && user.preferences?.home) go(user.preferences.home);
    setSession({ user, meta: await api("schema") });
  }
  useEffect(() => {
    api("auth/me")
      .then(start)
      .catch((e) => (e.status === 401 ? setSession(null) : setError(e.message)));
  }, []);
  const theme = session?.user.theme ?? "light";
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    const prefs = session?.user.preferences || {};
    for (const k of ["contrast", "large", "dense"]) root.classList.toggle(k, !!prefs[k]);
  }, [theme, session]);
  if (error) return <p role="alert">{error}</p>;
  if (session === undefined) return <main className="auth">Verificando sessão…</main>;
  if (!session) return <AuthForm authenticate={(d) => api("auth/login", d)} onLogin={start} />;
  return (
    <Workspace
      {...session}
      refreshMeta={async () => {
        const meta = await api("schema");
        setSession((current) => ({ ...current, meta }));
      }}
      onUserUpdate={(changes) =>
        setSession((current) => ({
          ...current,
          user: { ...current.user, ...changes },
        }))
      }
    />
  );
}
createRoot(document.getElementById("root")).render(<App />);
