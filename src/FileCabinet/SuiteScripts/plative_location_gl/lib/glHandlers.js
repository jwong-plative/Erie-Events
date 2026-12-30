/**
 * @NApiVersion 2.1
 * @NModuleScope SameAccount
 *
 * Transaction-level reclass logic on plain data. No NetSuite module dependencies.
 */
define(['./locationAllocation', './reclassLines'], (alloc, reclass) => {
    /**
     * Keep only allocation rows whose location is in allowedLocationIds.
     * A missing list (null or undefined) keeps every row. An empty list keeps none,
     * so no flagged locations means no reclass. Proportions are computed before
     * filtering, so excluded locations never change the allowed locations' amounts.
     */
    function filterAllocation(allocation, allowedLocationIds) {
        if (allowedLocationIds === null || allowedLocationIds === undefined) return allocation;
        const allowed = new Set(allowedLocationIds.map(String));
        return allocation.filter((row) => row.locationId !== null && allowed.has(String(row.locationId)));
    }

    /**
     * Vendor Bill: AP posts as a credit, so the reclass credits AP at each line location.
     * Vendor Credit: AP posts as a debit, so the sides reverse.
     *
     * @param {{recordType: ('vendorbill'|'vendorcredit'), apAccountId: string, total: number,
     *          lineMix: Array<{locationId: (string|null), amount: number}>}} data
     */
    function buildBillLines(data) {
        const allocation = filterAllocation(alloc.allocateByMix(data.total, data.lineMix), data.allowedLocationIds);
        const side = data.recordType === 'vendorcredit' ? 'debit' : 'credit';
        return reclass.buildReclassLines({ accountId: data.apAccountId, allocation, side, offsetLocationId: data.offsetLocationId });
    }

    /**
     * Bill Payment: AP posts as a debit and Bank as a credit. Both reclass together,
     * split by the mix of the applied bills weighted by each applied amount.
     *
     * @param {{apAccountId: string, bankAccountId: string,
     *          applied: Array<{amount: number, mix: Array<{locationId: (string|null), amount: number}>}>}} data
     */
    function buildPaymentLines(data) {
        const allocation = filterAllocation(alloc.combineMixes(data.applied.map((a) => ({ weight: a.amount, mix: a.mix }))), data.allowedLocationIds);
        return [
            ...reclass.buildReclassLines({ accountId: data.apAccountId, allocation, side: 'debit', offsetLocationId: data.offsetLocationId }),
            ...reclass.buildReclassLines({ accountId: data.bankAccountId, allocation, side: 'credit', offsetLocationId: data.offsetLocationId }),
        ];
    }

    return { buildBillLines, buildPaymentLines };
});
