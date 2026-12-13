/* tslint:disable */
/* eslint-disable */

export function merge_json(local: string, remote: string): string;

export function open(text: string, pass: string): string;

export function open_key(text: string, key_b64: string): string;

export function pq_dsa_keygen(): string;

export function pq_dsa_sign(sk: string, msg: Uint8Array | number[]): string;

export function pq_dsa_verify(vk: string, msg: Uint8Array | number[], sig: string): boolean;

export function pq_hybrid_key(x: string, kem: string): string;

export function pq_kem_decaps(dk: string, ct: string): string;

export function pq_kem_encaps(ek: string): string;

export function pq_kem_keygen(): string;

export function pq_x_dh(sk: string, pk: string): string;

export function pq_x_keygen(): string;

export function private_ip(ip: string): boolean;

export function seal(json: string, pass: string): string;

export function seal_key(json: string, key_b64: string): string;

export function sha256_hex(bytes: Uint8Array | number[]): string;

export function sync_token(): string;

export type InitInput = RequestInfo | URL | Response | BufferSource | WebAssembly.Module;

export interface InitOutput {
    readonly memory: WebAssembly.Memory;
    readonly merge_json: (a: number, b: number, c: number, d: number) => [number, number, number, number];
    readonly open: (a: number, b: number, c: number, d: number) => [number, number, number, number];
    readonly open_key: (a: number, b: number, c: number, d: number) => [number, number, number, number];
    readonly pq_dsa_keygen: () => [number, number, number, number];
    readonly pq_dsa_sign: (a: number, b: number, c: number, d: number) => [number, number, number, number];
    readonly pq_dsa_verify: (a: number, b: number, c: number, d: number, e: number, f: number) => number;
    readonly pq_hybrid_key: (a: number, b: number, c: number, d: number) => [number, number, number, number];
    readonly pq_kem_decaps: (a: number, b: number, c: number, d: number) => [number, number, number, number];
    readonly pq_kem_encaps: (a: number, b: number) => [number, number, number, number];
    readonly pq_kem_keygen: () => [number, number, number, number];
    readonly pq_x_dh: (a: number, b: number, c: number, d: number) => [number, number, number, number];
    readonly pq_x_keygen: () => [number, number, number, number];
    readonly private_ip: (a: number, b: number) => number;
    readonly seal: (a: number, b: number, c: number, d: number) => [number, number, number, number];
    readonly seal_key: (a: number, b: number, c: number, d: number) => [number, number, number, number];
    readonly sha256_hex: (a: number, b: number) => [number, number];
    readonly sync_token: () => [number, number];
    readonly __wbindgen_exn_store: (a: number) => void;
    readonly __externref_table_alloc: () => number;
    readonly __wbindgen_externrefs: WebAssembly.Table;
    readonly __wbindgen_malloc: (a: number, b: number) => number;
    readonly __wbindgen_realloc: (a: number, b: number, c: number, d: number) => number;
    readonly __wbindgen_free: (a: number, b: number, c: number) => void;
    readonly __externref_table_dealloc: (a: number) => void;
    readonly __wbindgen_start: () => void;
}

export type SyncInitInput = BufferSource | WebAssembly.Module;

/**
 * Instantiates the given `module`, which can either be bytes or
 * a precompiled `WebAssembly.Module`.
 *
 * @param {{ module: SyncInitInput }} module - Passing `SyncInitInput` directly is deprecated.
 *
 * @returns {InitOutput}
 */
export function initSync(module: { module: SyncInitInput } | SyncInitInput): InitOutput;

/**
 * If `module_or_path` is {RequestInfo} or {URL}, makes a request and
 * for everything else, calls `WebAssembly.instantiate` directly.
 *
 * @param {{ module_or_path: InitInput | Promise<InitInput> }} module_or_path - Passing `InitInput` directly is deprecated.
 *
 * @returns {Promise<InitOutput>}
 */
export default function __wbg_init (module_or_path?: { module_or_path: InitInput | Promise<InitInput> } | InitInput | Promise<InitInput>): Promise<InitOutput>;
