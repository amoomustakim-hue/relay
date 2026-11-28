// `@anchor-lang/core` ships as CommonJS. Node's ESM loader can't always detect its named exports
// (it fails on Node 22), while bundlers expose them directly. Resolve both shapes once here.
import * as anchorNs from "@anchor-lang/core";

type AnchorModule = typeof anchorNs;
const mod = anchorNs as unknown as AnchorModule & { default?: AnchorModule };
const anchor: AnchorModule = mod.BN && mod.Program && mod.AnchorProvider ? mod : (mod.default as AnchorModule);

export const AnchorProvider = anchor.AnchorProvider;
export const BN = anchor.BN;
export const Program = anchor.Program;
export type AnchorProvider = anchorNs.AnchorProvider;
export type BN = anchorNs.BN;
export type Program<T extends anchorNs.Idl = anchorNs.Idl> = anchorNs.Program<T>;
