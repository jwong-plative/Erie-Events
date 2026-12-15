/**
 * @NApiVersion 2.1
 * @NModuleScope SameAccount
 *
 * Builds balanced reclass line pairs. Pure logic, no NetSuite dependencies.
 */
define([], () => {
    /**
     * For each allocated location, emit one line at that location on `side`
     * and one offsetting line on the opposite side with no location.
     * Rows with no location produce nothing. Negative amounts swap sides.
     *
     * @param {{accountId: string, allocation: Array<{locationId: (string|null), amount: number}>, side: ('debit'|'credit')}} args
     * @returns {Array<{accountId: string, locationId: (string|null), debit: number, credit: number}>}
     */
    function buildReclassLines({ accountId, allocation, side }) {
        const lines = [];
        (allocation || []).forEach((row) => {
            if (row.locationId === null || row.locationId === undefined || row.amount === 0) return;
            const amount = Math.abs(row.amount);
            const effectiveSide = row.amount < 0 ? (side === 'debit' ? 'credit' : 'debit') : side;
            const other = effectiveSide === 'debit' ? 'credit' : 'debit';
            lines.push({ accountId, locationId: String(row.locationId), [effectiveSide]: amount, [other]: 0 });
            lines.push({ accountId, locationId: null, [effectiveSide]: 0, [other]: amount });
        });
        return lines;
    }

    return { buildReclassLines };
});
