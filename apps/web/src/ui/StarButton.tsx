import { Icon } from "./Icon";

/** A star toggle for favorites. It sits on a card's hover tools and stays shown while starred. */
export function StarButton({ starred, what, onChange }: { starred: boolean; what: string; onChange: (starred: boolean) => void }) {
  return (
    <button
      type="button"
      className={`star-btn${starred ? " on" : ""}`}
      aria-pressed={starred}
      aria-label={starred ? `Remove ${what} from favorites` : `Add ${what} to favorites`}
      title={starred ? "Remove from favorites" : "Add to favorites"}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onChange(!starred);
      }}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <Icon name="star" size="sm" weight={starred ? "fill" : "regular"} />
    </button>
  );
}
