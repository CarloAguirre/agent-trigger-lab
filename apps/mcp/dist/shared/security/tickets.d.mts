export type Dict = Record<string, unknown>;
export declare const record: (value: unknown) => Dict;
export declare const exact: (value: unknown, keys: readonly string[]) => value is Dict;
export declare const hex: (value: unknown) => value is string;
export declare const uuid: (value: unknown) => value is string;
export declare const digest: (value: string) => Buffer;
export declare const matchesTicket: (value: unknown, key: Buffer | undefined) => boolean;
