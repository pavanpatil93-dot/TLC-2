import type { PropertyItem } from '../src/types/tlc.js';

// PropertyItem.portfolio is the canonical stored classification, unlike account/project division.
// Never infer the portfolio from tab text; unknown and residential records stay out of scope.
export function selectCommercialOperationalRows(rows: readonly PropertyItem[]): PropertyItem[] {
  return rows.filter(row => row.portfolio === 'Commercial');
}
