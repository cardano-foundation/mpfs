# Plan: Ogmios v7.0.0 and cardano-node 11.2.4 compatibility

1. Add failing unit tests first (RED):
   - `off_chain/src/indexer/process.test.ts`: cover Ogmios v7.0.0 transactions with omitted `outputs` and `validityInterval`, verifying spent-request cleanup still runs and valid MPFS transactions in the same block are unaffected, plus omitted `inputs` and `output.value`.
   - `off_chain/src/indexer/indexer.test.ts`: cover checkpoint-after-process ordering (no checkpoint persisted if `process` throws mid-block; checkpoint persisted after `process` resolves), omitted `tx.inputs` in checkpoint extraction, and JSON-RPC `response.error` handling.
   - `off_chain/src/ogmios/protocolParameters.unit.test.ts`: cover Ogmios v7.0.0 `queryLedgerState/protocolParameters` payload (`maxReferenceScriptsSizePerTransaction`, extra `'plutus:v4'`).
2. Apply minimal defensive guards in `off_chain/src/indexer/process.ts` and `off_chain/src/indexer/indexer.ts` (GREEN).
3. Verify inside the exact `node:24.22.0-alpine` + `npm@10.9.9` frozen environment: AVA, Vitest unit suite, Aiken validator check/identity, and frozen `Dockerfile.signingless` build.
4. Open PR on `cardano-foundation/mpfs` closing #45 and fixing #18 and verify hosted CI passes.
