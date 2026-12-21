# Specification: Ogmios v7.0.0 and cardano-node 11.2.4 compatibility

## Problem

`cardano-node 11.2.4` removed `NodeToClientV_16` through `NodeToClientV_22` (minimum `NodeToClientV_23`), so `ogmios v6.14.0` (maximum `NodeToClientV_21`) can no longer connect. Upgrading to `ogmios v7.0.0` (which speaks `NodeToClientV_23`) introduces a wire-format change: transaction objects omit `outputs` and `validityInterval` when empty.

`off_chain/src/indexer/process.ts` iterates `tx.outputs.length` directly, which throws a `TypeError` and crashes the indexer on any zero-output transaction. In addition, `off_chain/src/indexer/indexer.ts` persists `checkpoints.putCheckpoint(...)` before processing the block's transactions (#18), so an exception mid-block advances the persisted checkpoint and permanently skips remaining transactions on restart, and `indexer.ts` dereferences `response.result` without checking `response.error`.

## Acceptance criteria

1. `createProcess` handles transactions where `outputs`, `inputs`, or `output.value` are omitted (`undefined`), still processing transaction inputs (e.g. removing spent requests) and subsequent transactions in the same block.
2. `createIndexer` handles transactions where `inputs` is omitted when computing checkpoint input references, checks `response.error` before dereferencing `response.result`, and persists `checkpoints.putCheckpoint(...)` only after all transactions in the block finish processing (#18).
3. `fetchLiveCostModels` resolves cleanly against Ogmios v7.0.0 `queryLedgerState/protocolParameters` payloads (`maxReferenceScriptsSizePerTransaction` without `maxReferenceScriptsSize`, plus extra future Plutus keys).
4. Unit tests fail against the unpatched code and pass with the fix. Existing AVA, Vitest, Aiken, and frozen Docker image checks pass with validator bytes unchanged.
