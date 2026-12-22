"use client";

import { useMemo, useState } from "react";
import { formatEmployeeRoleLabel, type EmployeeItem } from "@/lib/dashboard-data";
import type { EmployeeRole } from "@/types/next-auth";

interface IsometricOrgChartProps {
  employees: EmployeeItem[];
  allConfirmedById: Map<string, EmployeeItem>;
  rootNodes: EmployeeItem[];
  getDirectChildren: (parentId: string) => EmployeeItem[];
  countOpenTasks: (empId: string) => number;
  canAssignTo: (target: EmployeeItem) => boolean;
  currentUserEmail: string;
  currentUserRole: EmployeeRole;
  selectedId: string | null;
  onSelectId: (id: string) => void;
  onInspectEmployee: (emp: EmployeeItem) => void;
  onAssignTask: (emp: EmployeeItem) => void;
}

interface PositionedNode {
  emp: EmployeeItem;
  parentId: string | null;
  u: number; // depth (goes down-right)
  v: number; // sibling lane (goes down-left)
  x: number;
  y: number;
  side: "left" | "right";
  index: number;
}

const JACKET_PALETTE = ["#1e293b", "#0f4c5c", "#1d3557", "#334155", "#164e63", "#0f172a"];
const ACCENT_PALETTE = ["#00d4ff", "#06b6d4", "#38bdf8", "#14b8a6", "#22d3ee", "#0ea5e9"];
const HAIR_PALETTE = ["#1f2937", "#7c2d12", "#451a03", "#0f172a", "#92400e", "#374151"];

function IsometricCharacter({
  role,
  gender,
  index,
}: {
  role: EmployeeItem["role"];
  gender?: "male" | "female";
  index: number;
}) {
  const jacket = JACKET_PALETTE[index % JACKET_PALETTE.length];
  const accent = ACCENT_PALETTE[index % ACCENT_PALETTE.length];
  const hair = HAIR_PALETTE[index % HAIR_PALETTE.length];
  const isFemaleVariant = gender === "female";

  return (
    <g
      className="iso-character"
      style={{ animationDelay: `${(index % 5) * 0.35}s` }}
      transform="translate(0, -4)"
    >
      {/* Shadow on platform */}
      <ellipse cx="0" cy="4" rx="14" ry="5" fill="rgba(15, 23, 42, 0.16)" />

      {/* Legs */}
      {isFemaleVariant ? (
        <>
          <rect x="-5" y="-14" width="4" height="16" rx="2" fill="#e2b49a" />
          <rect x="1" y="-14" width="4" height="16" rx="2" fill="#e2b49a" />
          <path d="M-9 -24 L9 -24 L11 -12 L-11 -12 Z" fill={jacket} />
        </>
      ) : (
        <>
          <rect x="-6" y="-20" width="5" height="22" rx="2.2" fill="#1e293b" />
          <rect x="1" y="-20" width="5" height="22" rx="2.2" fill="#0f172a" />
        </>
      )}

      {/* Shoes */}
      <ellipse cx="-3.5" cy="2.5" rx="3.4" ry="1.8" fill="#090d14" />
      <ellipse cx="3.5" cy="2.5" rx="3.4" ry="1.8" fill="#090d14" />

      {/* Torso / Blazer */}
      <path
        d="M-11 -44 C-11 -47 11 -47 11 -44 L10 -20 L-10 -20 Z"
        fill={jacket}
      />
      {/* Shirt V-neck & tie/badge */}
      <polygon points="-3.5,-45 3.5,-45 0,-32" fill="#f8fafc" />
      {role === "executive" && (
        <polygon points="-1.2,-42 1.2,-42 1.8,-31 0,-29 -1.8,-31" fill={accent} />
      )}
      {role === "manager" && (
        <rect x="3" y="-36" width="8" height="10" rx="1.5" fill={accent} opacity="0.92" />
      )}

      {/* Arms (pointing / holding folder) */}
      <path
        d={
          role === "executive"
            ? "M10 -43 L22 -49 L24 -45 L11 -38 Z"
            : "M10 -43 L14 -27 L10 -26 L7 -38 Z"
        }
        fill={jacket}
      />
      <path d="M-10 -43 L-15 -28 L-11 -26 L-7 -38 Z" fill={jacket} />

      {/* Head */}
      <circle cx="0" cy="-54" r="7.5" fill="#f1c2a0" />
      {/* Hair */}
      {isFemaleVariant ? (
        <path
          d="M-8 -55 C-8 -64 8 -64 8 -55 L9 -45 C6 -47 5 -51 5 -55 C2 -57 -2 -57 -5 -55 C-5 -51 -6 -47 -9 -45 Z"
          fill={hair}
        />
      ) : (
        <path
          d="M-7.8 -55 C-7.8 -63.5 7.8 -63.5 7.8 -55 C5 -58 -5 -58 -7.8 -55 Z"
          fill={hair}
        />
      )}
    </g>
  );
}

export default function IsometricOrgChart({
  allConfirmedById,
  rootNodes,
  getDirectChildren,
  countOpenTasks,
  canAssignTo,
  currentUserEmail,
  currentUserRole,
  selectedId,
  onSelectId,
  onInspectEmployee,
  onAssignTask,
}: IsometricOrgChartProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const normalizedUserEmail = currentUserEmail.trim().toLowerCase();

  const { nodes, edges, width, height } = useMemo(() => {
    interface LayoutItem {
      emp: EmployeeItem;
      parentId: string | null;
      u: number;
      v: number;
    }

    const items: LayoutItem[] = [];
    const visited = new Set<string>();

    const measureSpan = (empId: string, seen = new Set<string>()): number => {
      if (seen.has(empId)) return 1;
      const next = new Set(seen);
      next.add(empId);
      const kids = getDirectChildren(empId).filter((c) => !next.has(c.id));
      if (kids.length === 0) return 1;
      return kids.reduce((sum, k) => sum + measureSpan(k.id, next), 0);
    };

    const place = (
      emp: EmployeeItem,
      parentId: string | null,
      depth: number,
      vStart: number
    ) => {
      if (visited.has(emp.id)) return;
      visited.add(emp.id);

      const kids = getDirectChildren(emp.id).filter((c) => !visited.has(c.id));
      const span = kids.length > 0 ? kids.reduce((s, k) => s + measureSpan(k.id), 0) : 1;
      const vCenter = vStart + (span - 1) / 2;

      items.push({ emp, parentId, u: depth, v: vCenter });

      let cursor = vStart;
      for (const kid of kids) {
        const kidSpan = measureSpan(kid.id);
        place(kid, emp.id, depth + 1, cursor);
        cursor += kidSpan;
      }
    };

    let rootCursor = 0;
    for (const root of rootNodes) {
      const span = measureSpan(root.id);
      place(root, null, 0, rootCursor);
      rootCursor += span;
    }

    const UX = 128;
    const UY = 66;
    const VX = -128;
    const VY = 66;

    const rawPoints = items.map((item) => ({
      ...item,
      rawX: item.u * UX + item.v * VX,
      rawY: item.u * UY + item.v * VY,
    }));

    const minX = rawPoints.length ? Math.min(...rawPoints.map((p) => p.rawX)) : 0;
    const maxX = rawPoints.length ? Math.max(...rawPoints.map((p) => p.rawX)) : 0;
    const minY = rawPoints.length ? Math.min(...rawPoints.map((p) => p.rawY)) : 0;
    const maxY = rawPoints.length ? Math.max(...rawPoints.map((p) => p.rawY)) : 0;

    const padLeft = 240;
    const padRight = 240;
    const padTop = 105;
    const padBottom = 80;
    const spanX = Math.max(360, maxX - minX);
    const totalW = padLeft + spanX + padRight;
    const totalH = padTop + Math.max(220, maxY - minY) + padBottom;
    const centerOffsetX = padLeft + (spanX - (maxX - minX)) / 2 - minX;
    const offsetY = padTop - minY;
    const midX = totalW / 2;

    const positioned: PositionedNode[] = rawPoints.map((p, idx) => {
      const x = p.rawX + centerOffsetX;
      const y = p.rawY + offsetY;
      const side: "left" | "right" = x <= midX ? "left" : "right";
      return {
        emp: p.emp,
        parentId: p.parentId,
        u: p.u,
        v: p.v,
        x,
        y,
        side,
        index: idx,
      };
    });

    const posById = new Map(positioned.map((p) => [p.emp.id, p]));
    const builtEdges = positioned
      .filter((p) => p.parentId && posById.has(p.parentId))
      .map((child) => {
        const parent = posById.get(child.parentId!)!;
        const midU = parent.u + 0.5;
        const elbow1X = midU * UX + parent.v * VX + centerOffsetX;
        const elbow1Y = midU * UY + parent.v * VY + offsetY;
        const elbow2X = midU * UX + child.v * VX + centerOffsetX;
        const elbow2Y = midU * UY + child.v * VY + offsetY;
        return {
          id: `${parent.emp.id}->${child.emp.id}`,
          parentId: parent.emp.id,
          childId: child.emp.id,
          d: `M ${parent.x} ${parent.y} L ${elbow1X} ${elbow1Y} L ${elbow2X} ${elbow2Y} L ${child.x} ${child.y}`,
        };
      });

    return {
      nodes: positioned,
      edges: builtEdges,
      width: totalW,
      height: totalH,
    };
  }, [rootNodes, getDirectChildren]);

  const activeId = hoveredId ?? selectedId;
  const selectedNode = nodes.find((n) => n.emp.id === selectedId)?.emp ?? null;

  if (nodes.length === 0) {
    return (
      <div className="org-empty" style={{ marginTop: "12px", textAlign: "center" }}>
        No organization members in the chart yet. Assign Executives, Managers, or Employees via
        &ldquo;+ Assign People to Org&rdquo; or Admin Console.
      </div>
    );
  }

  return (
    <div className="iso-org-wrap">
      <div className="iso-stage" style={{ width: `${width}px`, maxWidth: "100%" }}>
        <svg
          className="iso-svg"
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="Creative Isometric Organization Chart"
        >
          <defs>
            <pattern id="isoFloorDots" width="32" height="32" patternUnits="userSpaceOnUse">
              <circle cx="16" cy="16" r="1" fill="rgba(100, 116, 139, 0.22)" />
            </pattern>
          </defs>

          <rect x="0" y="0" width={width} height={height} fill="url(#isoFloorDots)" rx="12" />

          {/* Isometric Reporting Lines (with animated flow pulse) */}
          {edges.map((edge) => {
            const isHighlighted =
              activeId === edge.parentId || activeId === edge.childId;
            return (
              <g key={edge.id}>
                <path d={edge.d} className="iso-edge-base" />
                <path
                  d={edge.d}
                  className={`iso-edge-pulse ${isHighlighted ? "iso-edge-active" : ""}`}
                />
              </g>
            );
          })}

          {/* Standing Character Nodes & Dashed Leader Lines */}
          {nodes.map((node) => {
            const isSelected = selectedId === node.emp.id;
            const leaderEndX = node.side === "left" ? node.x - 102 : node.x + 102;
            const leaderMidX = node.side === "left" ? node.x - 52 : node.x + 52;
            const leaderY = node.y - 26;

            return (
              <g
                key={node.emp.id}
                className={`iso-node-group iso-node-appear ${isSelected ? "selected" : ""}`}
                style={{ animationDelay: `${node.index * 0.08}s` }}
                onMouseEnter={() => setHoveredId(node.emp.id)}
                onMouseLeave={() => setHoveredId(null)}
                onClick={() => onSelectId(node.emp.id)}
              >
                {/* Dashed Callout Leader */}
                <path
                  d={`M ${node.x} ${node.y} L ${leaderMidX} ${leaderY} L ${leaderEndX} ${leaderY}`}
                  className="iso-leader-line"
                />
                <circle cx={leaderEndX} cy={leaderY} r="3" fill="var(--primary)" />

                {/* Isometric Circular Platform */}
                <g transform={`translate(${node.x}, ${node.y})`}>
                  <ellipse cx="0" cy="0" rx="34" ry="15" className="iso-pad-ring" />
                  <ellipse cx="0" cy="0" rx="28" ry="12" className="iso-pad-outer" />
                  <IsometricCharacter
                    role={node.emp.role}
                    gender={node.emp.gender}
                    index={node.index}
                  />
                </g>
              </g>
            );
          })}
        </svg>

        {/* Interactive HTML Callout Cards aligned to Leader Ends */}
        {nodes.map((node) => {
          const isSelected = selectedId === node.emp.id;
          const isSelf = node.emp.email.toLowerCase() === normalizedUserEmail;
          const openCount = countOpenTasks(node.emp.id);
          const leftPct =
            node.side === "left"
              ? `calc(${((node.x - 106) / width) * 100}% - 196px)`
              : `${((node.x + 106) / width) * 100}%`;
          const topPct = `${((node.y - 26) / height) * 100}%`;

          return (
            <div
              key={`callout-${node.emp.id}`}
              className={`iso-callout ${node.side === "left" ? "align-right" : ""} ${
                isSelected ? "selected" : ""
              }`}
              style={{ left: leftPct, top: topPct }}
              onMouseEnter={() => setHoveredId(node.emp.id)}
              onMouseLeave={() => setHoveredId(null)}
              onClick={() => onSelectId(node.emp.id)}
            >
              <div className="iso-callout-title">
                <span>
                  {node.emp.name} {isSelf ? "• You" : ""}
                </span>
                <span className="badge badge-info">{node.emp.employeeCode}</span>
              </div>
              <div className="iso-callout-role">
                {formatEmployeeRoleLabel(node.emp)}
                {node.emp.department && node.emp.department !== "Unassigned"
                  ? ` • ${node.emp.department}`
                  : ""}
              </div>
              <div className="iso-callout-meta">
                Reports to:{" "}
                {node.emp.reportsTo
                  ? allConfirmedById.get(node.emp.reportsTo)?.name ?? "Top Level"
                  : "Top Level"}{" "}
                • {openCount} open
              </div>
            </div>
          );
        })}
      </div>

      {/* Quick Action Bar for Selected Member */}
      {selectedNode && (
        <div className="iso-selected-bar">
          <div>
            <strong>
              {selectedNode.name} ({selectedNode.employeeCode})
            </strong>{" "}
            — {formatEmployeeRoleLabel(selectedNode)}
            {selectedNode.department && selectedNode.department !== "Unassigned"
              ? ` • ${selectedNode.department}`
              : ""}
          </div>
          <div className="row-actions">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => onInspectEmployee(selectedNode)}
            >
              {currentUserRole === "admin" ? "Edit / Assign" : "View Profile"}
            </button>
            {canAssignTo(selectedNode) && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => onAssignTask(selectedNode)}
              >
                + Give Task
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
