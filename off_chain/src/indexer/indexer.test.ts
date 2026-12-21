import { afterEach, describe, expect, it, vi } from 'vitest';
import { createIndexer } from './indexer';

const transport = vi.hoisted(() => ({ client: undefined as any }));

vi.mock('ws', async () => {
    const { EventEmitter } = await import('node:events');
    return {
        default: class extends EventEmitter {
            height = 10;
            sentInitialBlock = false;
            constructor() {
                super();
                transport.client = this;
                queueMicrotask(() => this.emit('open'));
            }
            response(id: string, result: any) {
                setTimeout(
                    () => this.emit('message', JSON.stringify({ id, result })),
                    0
                );
            }
            errorResponse(id: string, error: any) {
                setTimeout(
                    () => this.emit('message', JSON.stringify({ id, error })),
                    0
                );
            }
            forward(height: number, transactions: any[] = []) {
                this.height = height;
                this.response('block', {
                    direction: 'forward',
                    block: {
                        slot: height,
                        height,
                        id: String(height),
                        transactions
                    }
                });
            }
            send(message: string) {
                const { method, id } = JSON.parse(message);
                if (method === 'findIntersection') {
                    this.response(id, { intersection: 'origin' });
                } else if (method === 'queryNetwork/tip') {
                    this.response(id, { slot: this.height });
                } else if (method === 'nextBlock' && !this.sentInitialBlock) {
                    this.sentInitialBlock = true;
                    this.forward(10);
                }
            }
            close() {}
        }
    };
});

afterEach(() => vi.useRealTimers());

describe('Indexer block waits', () => {
    it('completes when processing advances beyond the requested height between polls', async () => {
        vi.useFakeTimers();
        const checkpoints = {
            getIntersections: async () => ['origin'],
            putCheckpoint: async () => {}
        };
        const indexer = await createIndexer(
            { checkpoints } as any,
            async () => {},
            'ws://controlled-test'
        );
        try {
            await vi.advanceTimersByTimeAsync(0);
            let completedHeight: number | undefined;
            void indexer.waitBlocks(2).then(height => {
                completedHeight = height;
            });
            await vi.advanceTimersByTimeAsync(500);
            transport.client.forward(14);
            await vi.advanceTimersByTimeAsync(500);
            expect(completedHeight).toBe(14);
        } finally {
            await indexer.close();
            vi.clearAllTimers();
        }
    });

    it('persists checkpoint only after all block transactions have been processed (#18)', async () => {
        const events: string[] = [];
        const putCheckpoint = vi.fn(async (cp: any) => {
            events.push(`checkpoint:${cp.id}`);
        });
        const checkpoints = {
            getIntersections: async () => ['origin'],
            putCheckpoint
        };
        const processTx = vi.fn(async (_slot: any, tx: any) => {
            events.push(`process:${tx.id}`);
        });

        const indexer = await createIndexer(
            { checkpoints } as any,
            processTx,
            'ws://controlled-test'
        );
        try {
            await new Promise(r => setTimeout(r, 20));
            events.length = 0;
            putCheckpoint.mockClear();

            transport.client.forward(11, [
                { id: 'tx-1', inputs: [] },
                { id: 'tx-2', inputs: [{ transaction: { id: 'a' }, index: 0 }] }
            ]);
            await new Promise(r => setTimeout(r, 20));

            expect(events).toEqual([
                'process:tx-1',
                'process:tx-2',
                'checkpoint:11'
            ]);
        } finally {
            await indexer.close();
        }
    });

    it('does not persist checkpoint when processing throws mid-block (#18)', async () => {
        const putCheckpoint = vi.fn(async () => {});
        const checkpoints = {
            getIntersections: async () => ['origin'],
            putCheckpoint
        };
        const processTx = vi.fn(async (_slot: any, tx: any) => {
            if (tx.id === 'tx-boom') {
                throw new Error('mid-block failure');
            }
        });

        const indexer = await createIndexer(
            { checkpoints } as any,
            processTx,
            'ws://controlled-test'
        );
        const unhandled: unknown[] = [];
        const onUnhandled = (reason: unknown) => {
            unhandled.push(reason);
        };
        process.on('unhandledRejection', onUnhandled);
        try {
            await new Promise(r => setTimeout(r, 20));
            putCheckpoint.mockClear();

            transport.client.forward(12, [
                { id: 'tx-ok', inputs: [] },
                { id: 'tx-boom', inputs: [] },
                { id: 'tx-after', inputs: [] }
            ]);
            await new Promise(r => setTimeout(r, 30));

            expect(putCheckpoint).not.toHaveBeenCalled();
            expect(unhandled.length).toBeGreaterThan(0);
        } finally {
            process.off('unhandledRejection', onUnhandled);
            await indexer.close();
        }
    });

    it('handles forward block transactions with omitted inputs and surfaces JSON-RPC errors cleanly', async () => {
        const putCheckpoint = vi.fn(async () => {});
        const checkpoints = {
            getIntersections: async () => ['origin'],
            putCheckpoint
        };
        const seen: string[] = [];
        const indexer = await createIndexer(
            { checkpoints } as any,
            async (_slot: any, tx: any) => {
                seen.push(tx.id);
            },
            'ws://controlled-test'
        );
        const unhandled: unknown[] = [];
        const onUnhandled = (reason: unknown) => {
            unhandled.push(reason);
        };
        process.on('unhandledRejection', onUnhandled);
        try {
            await new Promise(r => setTimeout(r, 20));
            putCheckpoint.mockClear();

            transport.client.forward(13, [{ id: 'tx-no-inputs' }]);
            await new Promise(r => setTimeout(r, 20));

            expect(seen).toEqual(['tx-no-inputs']);
            expect(putCheckpoint).toHaveBeenCalledTimes(1);

            transport.client.errorResponse('block', {
                code: 1000,
                message: 'No intersection found'
            });
            await new Promise(r => setTimeout(r, 20));

            expect(
                unhandled.some(
                    err =>
                        err instanceof Error &&
                        err.message.includes('No intersection found')
                )
            ).toBe(true);
        } finally {
            process.off('unhandledRejection', onUnhandled);
            await indexer.close();
        }
    });
});
