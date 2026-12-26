// Where focus goes when an arrow is pressed. Pure, so it can be tested without a browser.
// Focus never wraps and never leaves the tiles.

export const COLUMNS = { home: 4, library: 5 };

/** Column in `to` whose centre is nearest to `column` in `from`. */
function matchColumn(column, from, to) {
  return Math.min(to - 1, Math.floor(((column + 0.5) / from) * to));
}

/**
 * @param {{page: 'home'|'library', index: number}} at
 * @param {'left'|'right'|'up'|'down'} direction
 * @param {{home: number, library: number}} counts tiles on each page
 */
export function move(at, direction, counts) {
  const { page, index } = at;
  const columns = COLUMNS[page];
  const column = index % columns;
  const last = counts[page] - 1;

  if (direction === 'left') return column > 0 ? { page, index: index - 1 } : at;
  if (direction === 'right') return column < columns - 1 && index < last ? { page, index: index + 1 } : at;

  const lastRow = Math.floor(last / columns);
  const row = Math.floor(index / columns);
  if (direction === 'down') {
    if (row < lastRow) return { page, index: Math.min(index + columns, last) };
    if (page === 'library' || !counts.library) return at;
    const target = matchColumn(column, columns, COLUMNS.library);
    return { page: 'library', index: Math.min(target, counts.library - 1) };
  }
  if (row > 0) return { page, index: index - columns };
  if (page === 'home') return at;
  const homeLast = counts.home - 1;
  const homeRowStart = Math.floor(homeLast / COLUMNS.home) * COLUMNS.home;
  return { page: 'home', index: Math.min(homeRowStart + matchColumn(column, columns, COLUMNS.home), homeLast) };
}
