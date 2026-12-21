import { describe, expect, it, vi } from 'vitest';
import { createProcess } from './process';
import { RollbackKey } from './state/rollbackkey';

const mkStubState = () => ({
    tokens: {
        getToken: vi.fn(async () => undefined)
    },
    request: vi.fn(async () => undefined),
    addToken: vi.fn(async () => {}),
    removeToken: vi.fn(async () => {}),
    updateToken: vi.fn(async () => {}),
    addRequest: vi.fn(async () => {}),
    removeRequest: vi.fn(async () => {})
});

describe('createProcess Ogmios v7.0.0 wire shapes', () => {
    const scriptAddress = 'addr_test1w_script';
    const policyId = 'deadbeef'.repeat(7);
    const blockCtx = { id: 'block-1', height: 100 };
    const slot = new RollbackKey(1000);

    it('handles transactions where Ogmios v7.0.0 omits empty outputs and validityInterval and still removes spent requests', async () => {
        const state = mkStubState();
        const processTx = createProcess(
            {} as any,
            state as any,
            scriptAddress,
            policyId
        );

        const v7EmptyOutputsTx = {
            id: 'tx-no-outputs',
            spends: 'inputs',
            inputs: [{ transaction: { id: 'prev-tx-hash' }, index: 2 }]
            // Ogmios v7.0.0 omits `outputs` and `validityInterval` when empty
        };

        await expect(
            processTx(slot, v7EmptyOutputsTx, blockCtx)
        ).resolves.toBeUndefined();

        expect(state.removeRequest).toHaveBeenCalledTimes(1);
        expect(state.removeRequest).toHaveBeenCalledWith({
            slot,
            value: { txHash: 'prev-tx-hash', outputIndex: 2 }
        });
    });

    it('handles transactions with omitted inputs or output without value without throwing', async () => {
        const state = mkStubState();
        const processTx = createProcess(
            {} as any,
            state as any,
            scriptAddress,
            policyId
        );

        await expect(
            processTx(
                slot,
                {
                    id: 'tx-missing-inputs-and-value',
                    outputs: [{ address: scriptAddress }]
                },
                blockCtx
            )
        ).resolves.toBeUndefined();

        expect(state.removeRequest).not.toHaveBeenCalled();
    });

    it('awaits state.removeRequest before resolving', async () => {
        let settled = false;
        const state = mkStubState();
        state.removeRequest.mockImplementation(
            () =>
                new Promise<void>(resolve => {
                    setTimeout(() => {
                        settled = true;
                        resolve();
                    }, 20);
                })
        );
        const processTx = createProcess(
            {} as any,
            state as any,
            scriptAddress,
            policyId
        );

        await processTx(
            slot,
            {
                id: 'tx-async-remove',
                inputs: [{ transaction: { id: 'spent-req' }, index: 0 }]
            },
            blockCtx
        );

        expect(settled).toBe(true);
    });
});
