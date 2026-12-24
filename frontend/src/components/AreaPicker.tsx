import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { api } from "../lib/api";
import type { Area, AreaPathItem } from "../lib/types";
import { Select } from "./ui";

const LEVELS = ["division", "district", "thana", "area"] as const;

/**
 * Cascading বিভাগ → জেলা → থানা → এলাকা selects. `value` is the deepest chosen id.
 * With `requireLeaf` the parent is told only once the last available level is picked.
 */
export function AreaPicker({
  value,
  initialPath,
  onChange,
  requireLeaf = false,
}: {
  value: number | null;
  initialPath?: AreaPathItem[];
  onChange(id: number | null): void;
  requireLeaf?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const [chain, setChain] = useState<number[]>(initialPath?.map((a) => a.id) ?? []);
  const name = (a: Area) => (i18n.language === "en" ? a.name_en : a.name_bn);

  useEffect(() => {
    if (value === null) setChain([]);
  }, [value]);

  const levels = [null, ...chain].slice(0, 4);
  return (
    <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
      {levels.map((parent, i) => (
        <Level
          key={`${i}-${parent}`}
          parent={parent}
          label={t(`choices.area_level.${LEVELS[i]}`)}
          selected={chain[i] ?? null}
          name={name}
          onPick={(id, hasChildren) => {
            const next = id === null ? chain.slice(0, i) : [...chain.slice(0, i), id];
            setChain(next);
            const deepest = next.at(-1) ?? null;
            if (!requireLeaf) onChange(deepest);
            else onChange(id !== null && !hasChildren ? id : null);
          }}
        />
      ))}
    </div>
  );
}

function Level({
  parent,
  label,
  selected,
  name,
  onPick,
}: {
  parent: number | null;
  label: string;
  selected: number | null;
  name(a: Area): string;
  onPick(id: number | null, hasChildren: boolean): void;
}) {
  const { data } = useQuery({
    queryKey: ["areas", parent],
    queryFn: () => api<Area[]>("/areas/", { query: { parent: parent ?? undefined } }),
    staleTime: Infinity,
  });
  if (data && data.length === 0) return null;
  return (
    <Select
      value={selected ?? ""}
      onChange={(e) => {
        const id = e.target.value ? Number(e.target.value) : null;
        onPick(id, !!data?.find((a) => a.id === id)?.has_children);
      }}
      aria-label={label}
    >
      <option value="" className="hint">{label}</option>
      {data?.map((a) => (
        <option key={a.id} value={a.id}>
          {name(a)}
        </option>
      ))}
    </Select>
  );
}
