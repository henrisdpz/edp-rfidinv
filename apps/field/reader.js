export function capture(raw, source) {
  return raw.map(({ epc, tid, rssi, read_at }) => {
    epc = epc.trim().toUpperCase();
    tid = tid?.trim().toUpperCase() || null;
    rssi = rssi == null || rssi === "" ? null : Number(rssi);
    const time = read_at ? new Date(read_at) : new Date();
    if (
      !/^[A-F0-9]{8,64}$/.test(epc) ||
      (tid && !/^[A-F0-9]{16,48}$/.test(tid)) ||
      (rssi !== null && (!Number.isFinite(rssi) || rssi > 0 || rssi < -120)) ||
      isNaN(time)
    )
      throw Error("Leitura inválida para " + epc);
    return { epc, tid, rssi, read_at: time.toISOString(), source };
  });
}
export const hid = (epc) => capture([{ epc }], "HANDHELD");
export function fromFile(text) {
  const raw = text
    .trim()
    .split(/\r?\n/)
    .filter((x) => x.trim() && !/^"?epc\b/i.test(x))
    .map((line) => {
      const [epc, tid, rssi, read_at] = line
        .replaceAll('"', "")
        .split(/[;,\t]/);
      return { epc, tid, rssi, read_at };
    });
  return capture(raw, "IMPORT");
}
export const simulate = (tags, rate) =>
  capture(
    tags
      .filter((t) => Math.random() >= rate)
      .map((t) => ({ epc: t.epc, rssi: -55 })),
    "SIMULATOR",
  );
export function classify(ref, s) {
  const parked = ref.vehicles
    .filter(
      (v) =>
        v.location === s.location_id && (!s.zone_id || v.zone === s.zone_id),
    )
    .map((v) => v.id);
  const expected = ref.equipment.filter((e) =>
    s.vehicle_id
      ? e.vehicle === s.vehicle_id
      : e.vehicle
        ? s.include_vehicles && parked.includes(e.vehicle)
        : e.status === "IN_STOCK" &&
          e.location === s.location_id &&
          (!s.zone_id || e.zone === s.zone_id),
  );
  const wanted = new Set(expected.map((e) => e.id));
  const seen = new Set(),
    tags = new Map(ref.tags.map((t) => [t.epc, t]));
  const rows = [],
    identities = [];
  for (const epc of new Set(s.reads.map((r) => r.epc))) {
    const t = tags.get(epc);
    let equipment_id = null,
      result_status;
    if (!t) result_status = "UNKNOWN_TAG";
    else if (["LOST", "DAMAGED", "RETIRED"].includes(t.status))
      result_status = "INACTIVE_TAG";
    else if (t.vehicle || t.person) {
      identities.push(t);
      continue;
    } else {
      const asset = ref.equipment.find((e) => e.id === t.equipment);
      equipment_id = asset?.id || null;
      if (asset) seen.add(asset.id);
      result_status = wanted.has(equipment_id)
        ? asset.condition === "DAMAGED"
          ? "DAMAGED"
          : "OK"
        : asset?.vehicle
          ? "WRONG_VEHICLE"
          : "EXTRA";
    }
    rows.push({ epc, equipment_id, result_status });
  }
  for (const e of expected)
    if (!seen.has(e.id))
      rows.push({ equipment_id: e.id, result_status: "MISSING" });
  const kit = ref.kits
    .filter((i) => i.vehicle === s.vehicle_id)
    .map((i) => ({
      ...i,
      found: expected.filter(
        (e) =>
          seen.has(e.id) &&
          e.category === i.category &&
          (!i.model || e.model === i.model),
      ).length,
    }));
  return { rows, kit, expected, identities };
}
