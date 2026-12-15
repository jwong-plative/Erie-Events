/**
 * @NApiVersion 2.1
 * @NModuleScope SameAccount
 *
 * Transaction-level reclass logic on plain data. No NetSuite module dependencies.
 */
define(['./locationAllocation', './reclassLines'], (alloc, reclass) => {
    /**
     * Vendor Bill: AP posts as a credit, so the reclass credits AP at each line location.
     * Vendor Credit: AP posts as a debit, so the sides reverse.
     *
     * @param {{recordType: ('vendorbill'|'vendorcredit'), apAccountId: string, total: number,
     *          lineMix: Array<{locationId: (string|null), amount: number}>}} data
     */
    function buildBillLines(data) {
        const allocation = alloc.allocateByMix(data.total, data.lineMix);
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
        const allocation = alloc.combineMixes(data.applied.map((a) => ({ weight: a.amount, mix: a.mix })));
        return [
            ...reclass.buildReclassLines({ accountId: data.apAccountId, allocation, side: 'debit', offsetLocationId: data.offsetLocationId }),
            ...reclass.buildReclassLines({ accountId: data.bankAccountId, allocation, side: 'credit', offsetLocationId: data.offsetLocationId }),
        ];
    }

    return { buildBillLines, buildPaymentLines };
});
