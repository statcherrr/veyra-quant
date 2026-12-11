"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

/* DataTable - displays tabular data with optional sorting */
type DataTableProps = {
  headers: string[];
  rows: any[];
  className?: string;
  onSort?: (column: string) => void;
  initialSort?: { column: string; direction: "asc" | "desc" };
};

export function DataTable({
  headers,
  rows,
  className,
  onSort,
  initialSort = { column: headers[0], direction: "asc" },
}: DataTableProps) {
  const [sortColumn, setSortColumn] = useState(initialSort.column);
  const [sortDirection, setSortDirection] = useState(initialSort.direction);

  const sortedRows = [...rows].sort((a, b) => {
    const aVal = a[sortColumn];
    const bVal = b[sortColumn];
    if (typeof aVal === "string" && typeof bVal === "string") {
      return sortDirection === "asc"
        ? aVal.localeCompare(bVal)
        : bVal.localeCompare(aVal);
    }
    return sortDirection === "asc" ? (aVal > bVal ? 1 : -1) : (aVal > bVal ? -1 : 1);
  });

  const sortIcon = sortColumn
    ? sortDirection === "asc"
      ? "▲"
      : "▼"
    : "";

  return (
    <div className={cn(["w-full rounded-xl overflow-hidden", className])}>
      <div className="border-b border-border">
        <div className="px-4 py-2">
          <div className="flex justify-between items-center">
            {headers.map((header, idx) => (
              <div key={header} className="text-xs font-medium text-muted">
                {header}
                {sortColumn === header && (
                  <span className="mx-1">{sortIcon}</span>
                )}
              </div>
            ))}
            {onSort && (
              <svg
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                className="cursor-pointer"
                onClick={() => onSort(sortColumn || headers[0])}
              >
                <path d="M6 9l6 6 6-6" />
              </svg>
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full">
            <thead>
              <tr>
                {headers.map((header) => (
                  <th key={header} className="p-4 text-left text-xs font-medium text-muted">
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sortedRows.map((row, idx) => (
                <tr key={idx} className="border-b">
                  {headers.map((header) => (
                    <td key={header} className="p-4 text-sm text-foreground">
                      {row[header]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}