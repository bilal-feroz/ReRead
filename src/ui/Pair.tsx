import styles from "./pair.module.css";

/** Two views of the same thing, one of them shown. */
export function Pair<T>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; name: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className={styles.pair} role="group" aria-label={label}>
      {options.map((option) => (
        <button key={option.name} type="button" aria-pressed={option.value === value} onClick={() => onChange(option.value)}>
          {option.name}
        </button>
      ))}
    </div>
  );
}
