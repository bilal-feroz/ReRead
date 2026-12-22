import type { Panel } from "@/agents/compose";

import { Cautions, Questions } from "./advice";
import { Codon, Frame, Predictions } from "./effect";
import { Nearby, People } from "./evidence";
import { Address, Protein, Reach, Splice } from "./place";
import { Labs, Papers, Periods, Quotes, Redline, Rules } from "./record";

export interface PanelProps {
  panel: Panel;
  today: string;
  onPick: (text: string) => void;
  onPrint: () => void;
}

/** The agents say which panels a card needs; this is the whole set they can choose from. */
export function PanelView({ panel, today, onPick, onPrint }: PanelProps) {
  switch (panel.kind) {
    case "address":
      return <Address panel={panel} />;
    case "extent":
      return <Reach panel={panel} />;
    case "periods":
      return <Periods panel={panel} today={today} />;
    case "labs":
      return <Labs panel={panel} />;
    case "redline":
      return <Redline panel={panel} />;
    case "quotes":
      return <Quotes panel={panel} />;
    case "rules":
      return <Rules panel={panel} />;
    case "codon":
      return <Codon panel={panel} />;
    case "frame":
      return <Frame panel={panel} />;
    case "splice":
      return <Splice panel={panel} />;
    case "protein":
      return <Protein panel={panel} />;
    case "predictions":
      return <Predictions panel={panel} />;
    case "people":
      return <People panel={panel} />;
    case "nearby":
      return <Nearby panel={panel} onPick={onPick} />;
    case "papers":
      return <Papers panel={panel} />;
    case "cautions":
      return <Cautions panel={panel} />;
    case "questions":
      return <Questions panel={panel} onPrint={onPrint} />;
  }
}
