export async function apiRequest(path, options = {}) {
  let response;
  try {
    response = await fetch('/api' + path, options);
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('Não foi possível conectar à API. Tente novamente em instantes.', { cause: error });
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const field = Array.isArray(body?.detail) ? body.detail[0]?.loc : undefined;
    const message = typeof body?.detail === 'string' ? body.detail
      : field?.[0] === 'body' && Number.isInteger(field[1]) ? `Linha ${field[1] + 2}: confira o campo ${field[2] ?? 'informado'}.`
      : response.status === 422 ? 'Confira os campos preenchidos.'
      : 'Falha na comunicação com a API.';
    throw Object.assign(new Error(message), { status: response.status });
  }
  if (response.status !== 204) return response.json();
}

export function request(path = '', options = {}) {
  return apiRequest('/equipment' + path, options);
}
