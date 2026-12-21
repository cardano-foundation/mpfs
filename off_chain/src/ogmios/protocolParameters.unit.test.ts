import { describe, expect, it, vi } from 'vitest';
import { fetchLiveCostModels } from './protocolParameters';

const mockState = vi.hoisted(() => ({
    reply: undefined as any
}));

vi.mock('ws', async () => {
    const { EventEmitter } = await import('node:events');
    return {
        default: class extends EventEmitter {
            constructor() {
                super();
                queueMicrotask(() => this.emit('open'));
            }
            send(raw: string) {
                const { id } = JSON.parse(raw);
                queueMicrotask(() =>
                    this.emit(
                        'message',
                        JSON.stringify({
                            jsonrpc: '2.0',
                            method: 'queryLedgerState/protocolParameters',
                            id,
                            result: mockState.reply
                        })
                    )
                );
            }
            close() {}
        }
    };
});

describe('fetchLiveCostModels against Ogmios v7.0.0 protocolParameters', () => {
    it('parses plutusCostModels when maxReferenceScriptsSizePerTransaction replaces maxReferenceScriptsSize and ignores plutus:v4', async () => {
        mockState.reply = {
            maxReferenceScriptsSizePerTransaction: { bytes: 204800 },
            maxReferenceScriptsSizePerBlock: { bytes: 204800 },
            plutusCostModels: {
                'plutus:v1': [1, -2, 3],
                'plutus:v2': [4, 5],
                'plutus:v3': [6, 7, 8, -9],
                'plutus:v4': [10, 11]
            }
        };

        const live = await fetchLiveCostModels('ws://mock-ogmios-v7:1337');
        expect(live.lengths()).toEqual({ v1: 3, v2: 2, v3: 4 });
        expect(live.digest()).toMatch(/^sha256:[0-9a-f]{64}$/);
    });
});
