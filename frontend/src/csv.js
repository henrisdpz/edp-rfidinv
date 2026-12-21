export const importLimit = 1000;

export function parseCsv(content, separator) {
  content = content.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let value = '';
  let state = 'start';

  for (let index = 0; index < content.length; index += 1) {
    const character = content[index];
    if (state === 'quoted') {
      if (character === '"' && content[index + 1] === '"') {
        value += '"';
        index += 1;
      } else if (character === '"') {
        state = 'closed';
      } else {
        value += character;
      }
    } else if (character === separator || character === '\n' || character === '\r') {
      row.push(value);
      value = '';
      state = 'start';
      if (character !== separator) {
        if (character === '\r' && content[index + 1] === '\n') index += 1;
        if (row.some(cell => cell !== '')) rows.push(row);
        row = [];
      }
    } else if (character === '"' && state === 'start') {
      state = 'quoted';
    } else if (character === '"' || state === 'closed') {
      throw new Error('Confira as aspas na linha ' + (rows.length + 1) + '.');
    } else {
      value += character;
      state = 'unquoted';
    }
  }

  if (state === 'quoted') throw new Error('O arquivo termina dentro de um campo entre aspas.');
  if (row.length || state !== 'start') {
    row.push(value);
    if (row.some(cell => cell !== '')) rows.push(row);
  }
  return rows;
}

const spreadsheetFormula = /^'*(?:\s*[=+@-]|[\t\r\n])/;

export function encodeCsv(columns, rows, separator) {
  const encode = value => {
    let text = value != null && typeof value === 'object' ? JSON.stringify(value) : String(value ?? '');
    if (typeof value === 'string' && spreadsheetFormula.test(text)) text = "'" + text;
    return text.includes(separator) || /["\r\n]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
  };
  return '\uFEFF' + [columns, ...rows].map(row => row.map(encode).join(separator)).join('\r\n') + '\r\n';
}

export function downloadCsv(filename, columns, rows, separator) {
  const blob = new Blob([encodeCsv(columns, rows, separator)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename + '.csv';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function validateCsv(parsed, fields) {
  const [header, ...rows] = parsed;
  const names = header?.map(value => value.trim()) ?? [];
  const allowed = new Map(fields.map(field => [field.name, field]));
  if (!rows.length) throw new Error('Inclua um cabeçalho e pelo menos uma linha de dados.');
  if (rows.length > importLimit) throw new Error('O limite por importação é de ' + importLimit + ' registros.');
  if (new Set(names).size !== names.length || names.some(name => !allowed.has(name))) {
    throw new Error('Confira os nomes das colunas e o separador. Use o cabeçalho exibido nesta janela.');
  }
  const required = fields.filter(field => field.required).map(field => field.name);
  if (required.some(name => !names.includes(name))) {
    throw new Error('Colunas obrigatórias: ' + required.join(', ') + '.');
  }
  return rows.map((row, index) => {
    const fail = message => { throw new Error('Linha ' + (index + 2) + ': ' + message); };
    if (row.length !== names.length) fail('quantidade de colunas diferente do cabeçalho.');
    return Object.fromEntries(names.flatMap((name, column) => {
      const field = allowed.get(name);
      if (field.readOnly) return [];
      const raw = row[column];
      const value = (raw.startsWith("'") && spreadsheetFormula.test(raw) ? raw.slice(1) : raw).trim();
      if (!value) {
        if (field.required) fail('preencha ' + name + '.');
        return [];
      }
      if (field.choices && !field.choices.includes(value)) fail('valor inválido para ' + name + '.');
      if (field.type === 'number') {
        const number = Number(value.replace(',', '.'));
        if (!Number.isFinite(number) || (!field.decimal && !Number.isSafeInteger(number))) {
          fail('informe um número válido em ' + name + '.');
        }
        return [[name, number]];
      }
      if (field.type === 'boolean') {
        const lower = value.toLowerCase();
        if (['true', 'sim', '1'].includes(lower)) return [[name, true]];
        if (['false', 'não', 'nao', '0'].includes(lower)) return [[name, false]];
        fail('informe Sim ou Não em ' + name + '.');
      }
      if (field.type === 'json') {
        try {
          const object = JSON.parse(value);
          if (object == null || typeof object !== 'object') fail('informe um objeto ou uma lista em ' + name + '.');
          return [[name, object]];
        } catch {
          fail('informe um JSON válido em ' + name + '.');
        }
      }
      return [[name, value]];
    }));
  });
}
