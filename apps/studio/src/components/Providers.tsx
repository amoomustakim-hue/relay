"use client";

import "@/lib/polyfills";
import { useMemo } from "react";
import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import { SolflareWalletAdapter } from "@solana/wallet-adapter-wallets";
import { SettingsProvider, useSettings } from "@/lib/settings";
import { RelayProvider } from "@/lib/relay";
import { TxProvider } from "@/lib/tx";
import { SessionProvider } from "@/lib/session";

function Chain({ children }: { children: React.ReactNode }) {
  const { rpcUrl } = useSettings();
  // Wallet Standard wallets (Phantom, Backpack, Solflare, ...) are detected automatically;
  // the Solflare adapter adds its web/extension fallback.
  const wallets = useMemo(() => [new SolflareWalletAdapter()], []);
  return (
    <ConnectionProvider endpoint={rpcUrl} config={{ commitment: "confirmed" }}>
      <WalletProvider wallets={wallets} autoConnect>
        <WalletModalProvider>
          <RelayProvider>
            <TxProvider>{children}</TxProvider>
          </RelayProvider>
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <SettingsProvider>
      <SessionProvider>
        <Chain>{children}</Chain>
      </SessionProvider>
    </SettingsProvider>
  );
}
