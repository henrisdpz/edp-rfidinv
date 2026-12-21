import { useEffect, useRef } from 'react';
import { mountLogin } from '../../apps/web/auth/form.js';
import '../../apps/web/auth/form.css';

export function AuthForm({ onLogin, authenticate }) {
  const container = useRef(null);
  useEffect(() => {
    mountLogin(container.current, { onLogin, authenticate });
  }, [onLogin, authenticate]);
  return <main ref={container} />;
}
