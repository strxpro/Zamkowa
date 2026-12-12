"use client";
import { useState } from "react";
import { Icon } from "@/components/ui/icon";
import { NfcSheet, useCopyLink } from "../../nfc";

/** The three things you do with a finished card: print it, put it on an NFC sticker, copy its link. */
export function PrintTools({ label, url }: { label: string; url: string }) {
  const copy = useCopyLink();
  const [nfc, setNfc] = useState(false);
  return (
    <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap">
      <button type="button" className="btn btn-lg btn-block sm:w-auto" onClick={() => window.print()}>
        <Icon name="download" size={20} /> Drukuj arkusz A4
      </button>
      <div className="grid grid-cols-2 gap-2.5 sm:flex">
        <button type="button" className="btn btn-soft" onClick={() => setNfc(true)}>
          <Icon name="nfc" size={18} /> Zapisz na NFC
        </button>
        <button type="button" className="btn btn-soft" onClick={() => copy(url)}>
          <Icon name="copy" size={18} /> Skopiuj link
        </button>
      </div>
      <NfcSheet target={nfc ? { label, url } : null} onClose={() => setNfc(false)} />
    </div>
  );
}
