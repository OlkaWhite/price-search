// Look up global winners after publishing the page. A late response can
// annotate only the row objects from its own page, never a newer search.
export async function loadPageAnalysis({ rows, signal, lookup, updateRows, onError }) {
  if (!rows.length || signal.aborted) return;
  const pageRows = new Set(rows);
  try {
    const { data, error } = await lookup(rows.map(row => String(row.id)), signal);
    if (signal.aborted) return;
    if (error) throw error;
    if (!Array.isArray(data)) throw new Error("Invalid price analysis response");
    const primaryIds = new Set(data.map(String));
    updateRows(current => {
      if (signal.aborted) return current;
      return current.map(row => pageRows.has(row) && primaryIds.has(String(row.id))
        ? { ...row, analysis_primary: true }
        : row);
    });
  } catch (error) {
    if (!signal.aborted) onError(error);
  }
}

// Keep one button per normalized P/N, even if a refresh between pages
// results in duplicate winners. The database still decides which offers win.
export function getPrimaryAnalysisIndices(rows) {
  const byPn = new Map();
  rows.forEach((row, index) => {
    if (!row.analysis_primary) return;
    const pn = String(row.pn ?? "").trim().toLowerCase();
    const previous = byPn.get(pn);
    if (previous === undefined || Number(row.price_byn) < Number(rows[previous].price_byn)) {
      byPn.set(pn, index);
    }
  });
  return new Set(byPn.values());
}
