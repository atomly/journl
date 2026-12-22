/**
 * Version of the editor schema and shared-edit format.
 *
 * Increase it when an already open tab could no longer read or safely write
 * documents. The server then asks that tab to reload instead of letting its
 * older editor drop content that it does not understand.
 */
export const documentProtocol = 3;
