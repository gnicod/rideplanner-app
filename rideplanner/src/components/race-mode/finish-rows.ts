/** Preserve the published ranks and field size. Only the broadcast shortens the list. */
export function finishRows<T extends { isUser: boolean }>(rows: readonly T[]): T[] {
  return rows.filter((row, index) => index < 10 || row.isUser)
}
