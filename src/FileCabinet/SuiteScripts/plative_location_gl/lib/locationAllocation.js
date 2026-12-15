/**
 * @NApiVersion 2.1
 * @NModuleScope SameAccount
 *
 * Pure allocation helpers. No NetSuite module dependencies.
 * All math runs in integer cents to avoid floating point drift.
 */
define([], () => {
    const toCents = (n) => Math.round(Number(n) * 100);
    const fromCents = (c) => c / 100;
    const keyOf = (locationId) => (locationId === null || locationId === undefined || locationId === '' ? null : String(locationId));

    /** Merge rows that share a location and drop zero rows. */
    function normalizeMix(mix) {
        const byLoc = new Map();
        (mix || []).forEach((row) => {
            const key = keyOf(row.locationId);
            byLoc.set(key, (byLoc.get(key) || 0) + toCents(row.amount));
        });
        return Array.from(byLoc, ([locationId, cents]) => ({ locationId, cents })).filter((r) => r.cents !== 0);
    }

    /**
     * Split total across mix proportionally.
     * Result amounts sum exactly to total. Remainder goes to the largest location.
     * An empty or zero mix returns the whole total at no location.
     */
    function allocateByMix(total, mix) {
        const totalCents = toCents(total);
        const rows = normalizeMix(mix);
        const weight = rows.reduce((sum, r) => sum + Math.abs(r.cents), 0);
        if (weight === 0) {
            return [{ locationId: null, amount: fromCents(totalCents) }];
        }
        const shares = rows.map((r) => ({
            locationId: r.locationId,
            cents: Math.round((totalCents * Math.abs(r.cents)) / weight),
            weight: Math.abs(r.cents),
        }));
        const remainder = totalCents - shares.reduce((sum, s) => sum + s.cents, 0);
        if (remainder !== 0) {
            const largest = shares.reduce((a, b) => (b.weight > a.weight ? b : a));
            largest.cents += remainder;
        }
        return shares.map((s) => ({ locationId: s.locationId, amount: fromCents(s.cents) }));
    }

    /**
     * Combine several weighted mixes (for example, each applied bill on a payment).
     * Each part allocates its own weight by its own mix. Results are summed by location.
     */
    function combineMixes(parts) {
        const byLoc = new Map();
        (parts || []).forEach((part) => {
            allocateByMix(part.weight, part.mix).forEach((row) => {
                const key = keyOf(row.locationId);
                byLoc.set(key, (byLoc.get(key) || 0) + toCents(row.amount));
            });
        });
        return Array.from(byLoc, ([locationId, cents]) => ({ locationId, amount: fromCents(cents) })).filter((r) => r.amount !== 0);
    }

    return { allocateByMix, combineMixes };
});
