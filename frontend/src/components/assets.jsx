import { useState } from "react";
import { Building2, CarFront, ChevronRight, Folder, Plus, Settings } from "lucide-react";
import { statuses, ancestorIds } from "../equipment.js";

function AssetName({ item, onOpen }) {
  return (
    <button className="asset-name" type="button" onClick={() => onOpen(item)}>
      <Settings aria-hidden="true" />
      {item.name}
    </button>
  );
}

function FolderBranch({ summary, filtering, children }) {
  const [open, setOpen] = useState(filtering);
  return (
    <details
      className="site-folder"
      open={open}
      onToggle={(event) => {
        if (event.target === event.currentTarget) setOpen(event.currentTarget.open);
      }}
    >
      {summary}
      {open && <div className="site-folder-children">{children()}</div>}
    </details>
  );
}

function AssetRow({ item, matched, hasChildren, filtering, onOpen, onEdit, onAddChild, busy, renderBranch }) {
  const [open, setOpen] = useState(filtering);
  const expanded = hasChildren && open;
  return (
    <li>
      <div className={"asset-node" + (matched ? "" : " asset-context")}>
        {hasChildren ? (
          <button
            type="button"
            className="folder-toggle"
            aria-expanded={expanded}
            aria-label={(expanded ? "Recolher " : "Expandir ") + item.name}
            onClick={() => setOpen(!open)}
          >
            <ChevronRight aria-hidden="true" />
          </button>
        ) : (
          <span className="asset-leaf" aria-hidden="true" />
        )}
        <div className="asset-details">
          <AssetName item={item} onOpen={onOpen} />
          <small>
            {item.asset_tag}
            {item.location && " · " + item.location} · {statuses[item.status]}
          </small>
        </div>
        {onEdit && (
          <div className="actions">
            <button disabled={busy} aria-label={"Editar " + item.name} onClick={() => onEdit(item)}>
              Editar
            </button>
            <button
              disabled={busy}
              aria-label={"Adicionar filho a " + item.name}
              onClick={() => {
                setOpen(true);
                onAddChild(item.id);
              }}
            >
              Novo filho
            </button>
          </div>
        )}
      </div>
      {expanded && renderBranch(item.id)}
    </li>
  );
}

export function AssetTree({
  filtering = false,
  equipment,
  results,
  equipmentById,
  hierarchy,
  busy,
  onOpen,
  onEdit,
  onAddChild,
  onAddAsset,
}) {
  const matches = new Set(results.map((item) => item.id));
  const visible = new Set(matches);
  if (results.length !== equipment.length) {
    for (const item of results) {
      for (const id of ancestorIds(item, equipmentById)) visible.add(id);
    }
  }
  const childrenByParent = new Map();
  const groups = new Map();
  function levelsFor(placement) {
    return [
      {
        type: "organization",
        id: placement.organization_id,
        label: placement.organization_name ?? "Organização",
        context: { organization_id: placement.organization_id },
      },
      {
        type: "location",
        id: placement.location_id,
        label: placement.location_name,
        context: { organization_id: placement.organization_id, site_id: placement.location_id },
      },
      {
        type: "zone",
        id: placement.zone_id,
        label: placement.zone_name,
        context: {
          organization_id: placement.organization_id,
          site_id: placement.location_id,
          zone_id: placement.zone_id,
        },
      },
      {
        type: "vehicle",
        id: placement.vehicle_id,
        label: placement.vehicle_name || "Veículo",
        context: {
          organization_id: placement.organization_id,
          site_id: placement.location_id,
          vehicle_id: placement.vehicle_id,
        },
      },
    ].filter((level) => level.id != null && level.label);
  }
  const keyFor = (level) => level.type + "-" + level.id;
  const placements = new Map(
    hierarchy.map((row) => {
      const levels = levelsFor(row);
      return [row.equipment_id, { levels, group: levels.map(keyFor).join("/") }];
    }),
  );
  const groupKey = (item) => placements.get(item?.id)?.group ?? "site-" + (item?.site_id ?? "none");
  for (const item of equipment) {
    if (!visible.has(item.id)) continue;
    const group = groupKey(item);
    const parent =
      visible.has(item.parent_id) && groupKey(equipmentById.get(item.parent_id)) === group
        ? item.parent_id
        : group;
    if (!childrenByParent.has(parent)) childrenByParent.set(parent, []);
    childrenByParent.get(parent).push(item);
    const placement = placements.get(item.id);
    if (!placement) continue;
    let branch = groups;
    const { levels } = placement;
    for (const level of levels) {
      const key = keyFor(level);
      if (!branch.has(key)) branch.set(key, { ...level, count: 0, children: new Map() });
      const node = branch.get(key);
      if (matches.has(item.id)) node.count++;
      if (level === levels.at(-1) && parent === group) node.group = group;
      branch = node.children;
    }
  }

  function renderBranch(parent) {
    return (
      <ul className="asset-branch">
        {childrenByParent.get(parent)?.map((item) => (
          <AssetRow
            key={item.id}
            item={item}
            matched={matches.has(item.id)}
            hasChildren={childrenByParent.has(item.id)}
            filtering={filtering}
            onOpen={onOpen}
            onEdit={onEdit}
            onAddChild={onAddChild}
            busy={busy}
            renderBranch={renderBranch}
          />
        ))}
      </ul>
    );
  }

  const folderSummary = (label, type, context, count) => (
    <summary className="with-icon">
      <ChevronRight className="tree-chevron" aria-hidden="true" />
      {type === "organization" ? (
        <Building2 aria-hidden="true" />
      ) : type === "vehicle" ? (
        <CarFront aria-hidden="true" />
      ) : (
        <Folder aria-hidden="true" />
      )}
      <span>{label}</span>
      {count != null && <small>({count})</small>}
      {onAddAsset && (
        <button
          type="button"
          className="folder-add"
          title={"Adicionar ativo em " + label}
          aria-label={"Adicionar ativo em " + label}
          disabled={busy}
          onClick={(event) => {
            event.preventDefault();
            onAddAsset({ ...context, folderLabel: label });
          }}
        >
          <Plus aria-hidden="true" />
        </button>
      )}
    </summary>
  );
  const renderGroups = (branch) =>
    [...branch.entries()]
      .sort(([, a], [, b]) => a.label.localeCompare(b.label, "pt-BR"))
      .map(([id, node]) => (
        <FolderBranch
          key={id}
          filtering={filtering}
          summary={folderSummary(node.label, node.type, node.context, node.count)}
        >
          {() => (
            <>
              {node.children.size > 0 && renderGroups(node.children)}
              {node.group && renderBranch(node.group)}
            </>
          )}
        </FolderBranch>
      ));
  return (
    <div className="asset-tree" aria-label="Hierarquia de ativos">
      {renderGroups(groups)}
      {childrenByParent.has("site-none") && (
        <FolderBranch filtering={filtering} summary={folderSummary("Ativos sem localização", "location", {})}>
          {() => renderBranch("site-none")}
        </FolderBranch>
      )}
    </div>
  );
}
