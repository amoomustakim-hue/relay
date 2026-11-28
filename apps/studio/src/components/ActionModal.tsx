"use client";

import { useTx } from "@/lib/tx";
import { Button, Modal } from "./ui";

/** Modal wrapping a form that sends one wallet-signed transaction. Closes on success. */
export function ActionModal({
  open,
  title,
  onClose,
  submitLabel,
  danger,
  canSubmit = true,
  onSubmit,
  children,
}: {
  open: boolean;
  title: string;
  onClose(): void;
  submitLabel: string;
  danger?: boolean;
  canSubmit?: boolean;
  onSubmit(): Promise<boolean>;
  children: React.ReactNode;
}) {
  const { busy } = useTx();
  return (
    <Modal
      open={open}
      title={title}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant={danger ? "danger" : "primary"}
            disabled={!canSubmit || busy}
            onClick={async () => {
              if (await onSubmit()) onClose();
            }}
          >
            {busy ? "Waiting…" : submitLabel}
          </Button>
        </>
      }
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (canSubmit && !busy && (await onSubmit())) onClose();
        }}
        className="space-y-4"
      >
        {children}
        <button type="submit" className="hidden" />
      </form>
      <p className="text-xs text-faint">Your wallet will ask you to sign a Devnet transaction. The RELAY program, not this dashboard, validates it.</p>
    </Modal>
  );
}
