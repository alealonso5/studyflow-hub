export type ReadPage = { from: number; to: number };

/** Read to an empty page, even if the server caps pages below the requested size. */
export async function collectAllPages<T extends { id: string }>(
  read: (page: ReadPage) => Promise<T[]>,
): Promise<T[]> {
  const rows: T[] = [],
    seen = new Set<string>();
  for (let from = 0; ; ) {
    const page = await read({ from, to: from + 499 });
    if (page.length === 0) return rows;
    for (const row of page) {
      if (seen.has(row.id))
        throw new Error("Los datos cambiaron durante la lectura. Vuelve a generar la propuesta.");
      seen.add(row.id);
      rows.push(row);
    }
    from += page.length;
  }
}
