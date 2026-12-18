import sql from '../../backend/app/init.sql?raw';

export const namespaces = {
  core: 'Cadastros PostgreSQL',
  ops: 'Operações',
  rfid: 'Modelo RFID',
  audit: 'Auditoria',
};

const comments = Object.fromEntries(
  Array.from(sql.matchAll(/^COMMENT ON (?:TABLE|COLUMN) ([\w.]+) IS '((?:[^']|'')*)';/gm),
    ([, identifier, comment]) => [identifier, comment.replaceAll("''", "'")]),
);

export const tables = Array.from(
  sql.matchAll(/^CREATE TABLE IF NOT EXISTS (\w+)\.(\w+) \(\r?\n([\s\S]*?)^\);/gm),
  ([, namespace, name, body]) => {
    const identifier = namespace + '.' + name;
    const columns = body.split(/\r?\n/).flatMap(line => {
      const field = line.trim().replace(/,$/, '').match(/^([a-z][a-z_0-9]*)\s+(.+)$/);
      if (!field) return [];
      const [, column, definition] = field;
      return [{ column, definition, comment: comments[identifier + '.' + column] }];
    });
    return { namespace, identifier, comment: comments[identifier], columns: columns.filter(field => !['default_kit_id', 'equipment_kit_id'].includes(field.column)) };
  },
).filter(table => !['ops.equipment_kit', 'ops.equipment_kit_item'].includes(table.identifier));
