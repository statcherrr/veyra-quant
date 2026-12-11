"use client"
/*! tailwindcss 4.3.3 | MIT License | https://tailwindcss.com */
import { useState, useEffect, useRef } from "react";
import { fetchPaginated } from "@/lib/api";

export default function Markets() {
  const [instruments, setInstruments] = useState<any[]>([]);
  const [filtered, setFiltered] = useState<any[]>([]);
  const [search, setSearch] = useState("");
  const [assetClass, setAssetClass] = useState<string>("");
  const [frequency, setFrequency] = useState("daily");
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    async function loadData() {
      try {
        const data = await fetchPaginated<any>("/markets/", {
          asset_class: assetClass || undefined,
          search,
        });
        setInstruments(data.items);
        setFiltered(data.items);
        setIsLoading(false);
      } catch (err) {
        console.error("Markets load error:", err);
        setError(err instanceof Error ? err.message : "Unknown error");
        setIsLoading(false);
      }
    }

    loadData();
  }, [search, assetClass]);

  // Filter instruments
  const displayed = filtered.filter((inst: any) => {
    const matchesSearch = !search || 
      inst.symbol.toLowerCase().includes(search.toLowerCase()) || 
      (inst.name && inst.name.toLowerCase().includes(search.toLowerCase()));
    const matchesAsset = !assetClass || inst.asset_class === assetClass;
    return matchesSearch && matchesAsset;
  });

  // Pre-compute change percentage display strings
  const displayedWithChange = displayed.map(inst => ({
    ...inst,
    change_percent_number: Number(inst.change_percent) || 0,
  }));

  if (isLoading) {
    return (
      <main className="min-h-screen bg-background p-8">
        <div className="max-w-7xl mx-auto">
          <div className="flex items-center justify-center py-12">
            <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-accent"></div>
            <p className="mt-4 text-sm text-muted">Loading markets...</p>
          </div>
        </div>
      </main>
    );
  }

  if (error) {
    return (
      <main className="min-h-screen p-8">
        <div className="max-w-7xl mx-auto text-center">
          <p className="text-negative text-lg mb-4">Error loading markets</p>
          <button 
            onClick={() => window.location.reload()}
            className="btn btn-primary mt-4"
          >
            Retry
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="bg-background p-8">
      <div className="max-w-7xl mx-auto">
        <header className="mb-8">
          <h1 className="text-3xl font-bold text-foreground">
            Markets
          </h1>
          <p className="text-muted mt-1">
            Multi-market instrument exploration
          </p>
        </header>

        {/* Search and Filters */}
        <div className="card mb-6 p-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-sm text-muted mb-1">Search</label>
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search symbols or names..."
                className="input"
              />
            </div>
            <div>
              <label className="block text-sm text-muted mb-1">Asset Class</label>
              <select
                value={assetClass || ""}
                onChange={(e) => setAssetClass(e.target.value as any)}
                className="select"
              >
                <option value="">All Asset Classes</option>
                <option value="equity">Equity</option>
                <option value="forex">Forex</option>
                <option value="crypto">Crypto</option>
                <option value="commodity">Commodity</option>
                <option value="etf">ETF</option>
              </select>
            </div>
            <div>
              <label className="block text-sm text-muted mb-1">Frequency</label>
              <select
                value={frequency}
                onChange={(e) => setFrequency(e.target.value)}
                className="select"
              >
                <option value="daily">Daily</option>
                <option value="hourly">Hourly</option>
                <option value="minute">Minute</option>
              </select>
            </div>
            <div></div>
          </div>
        </div>

        {/* Instruments Table */}
        <div>
          {displayed.length === 0 && (
            <p className="text-muted text-sm">
              No instruments match your criteria. Try adjusting filters.
            </p>
          )}
          
          <div className="overflow-x-auto">
            <table className="w-full min-w-md">
              <thead>
                <tr>
                  <th className="text-left text-xs font-medium text-muted uppercase tracking-wider">
                    Symbol
                  </th>
                  <th className="text-left text-xs font-medium text-muted uppercase tracking-wider">
                    Name
                  </th>
                  <th className="text-left text-xs font-medium text-muted uppercase tracking-wider">
                    Asset Class
                  </th>
                  <th className="text-left text-xs font-medium text-muted uppercase tracking-wider">
                    Exchange
                  </th>
                  <th className="text-left text-xs font-medium text-muted uppercase tracking-wider">
                    Price
                  </th>
                  <th className="text-left text-xs font-medium text-muted uppercase tracking-wider">
                    Change
                  </th>
                </tr>
              </thead>
              <tbody>
                {displayed.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-center py-8 text-muted">
                      No instruments found
                    </td>
                  </tr>
                ) : (
                  displayed.map((inst: any, idx: number) => (
                    <tr key={idx} className="border-b">
                      <td className="font-medium text-foreground">
                        {inst.symbol}
                      </td>
                      <td>{inst.name || "-"}</td>
                      <td>
                        <span 
                          className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium"
                          style={{ backgroundColor: "hsl(var(--accent-light))", color: "hsl(var(--accent))" }}
                        >
                          {inst.asset_class || "-"}
                        </span>
                      </td>
                      <td>{inst.exchange || "-"}</td>
                      <td className="font-medium text-foreground">{inst.last_price || "—"}</td>
                      <td>
                        {Number(inst.change_percent) >= 0 ? (
                          <span className="text-positive">
                            +{Number(inst.change_percent).toFixed(2)}%
                          </span>
                        ) : (
                          <span className="text-negative">
                            {Number(inst.change_percent).toFixed(2)}%
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* No results message */}
        {displayed.length === 0 && !isLoading && (
          <p className="mt-4 text-center text-sm text-muted">
            No instruments match your criteria. Try adjusting filters.
          </p>
        )}
      </div>
    </main>
  );
}