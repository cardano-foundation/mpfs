# Tasks: Ogmios v7.0.0 and cardano-node 11.2.4 compatibility

- [X] T001 Guard omitted `tx.outputs` / `tx.inputs` / `output.value` in `process.ts`, guard `tx.inputs` and `response.error` and persist checkpoints after transaction processing in `indexer.ts`, with RED-then-GREEN unit tests covering Ogmios v7.0.0 wire payloads and checkpoint ordering.
