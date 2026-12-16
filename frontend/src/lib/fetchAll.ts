// Supabase answers any select with at most 1,000 rows and says nothing about the rest, so a list
// that reads a whole table has to ask page by page. The query passed in must have a stable order
// ending in a unique column, or rows can repeat or go missing between pages.
const PAGE = 1000;

type Page = { data: unknown; error: { message: string } | null };

export async function fetchAll<T>(page: (from: number, to: number) => PromiseLike<Page>): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await page(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    const got = data as T[];
    rows.push(...got);
    if (got.length < PAGE) return rows;
  }
}
