import { Pair } from "./Pair";
import styles from "./stagecontrols.module.css";

export interface StageControlsProps {
  withChange: boolean;
  onChange: (withChange: boolean) => void;
  atoms: boolean;
  onAtoms: (atoms: boolean) => void;
  /** How many changes the letters carry. */
  changes?: number;
}

export function StageControls({ withChange, onChange, atoms, onAtoms, changes = 1 }: StageControlsProps) {
  return (
    <div className={styles.controls}>
      {changes > 0 && (
        <Pair
          label="Letters shown"
          options={[
            { value: false, name: "Usual DNA" },
            { value: true, name: changes === 1 ? "With the change" : "With the changes" },
          ]}
          value={withChange}
          onChange={onChange}
        />
      )}
      <button type="button" className={styles.single} aria-pressed={atoms} onClick={() => onAtoms(!atoms)}>
        Show atoms
      </button>
    </div>
  );
}
