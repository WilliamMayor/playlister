const SIX = [1, 2, 3, 4, 5, 6];

/** Grey shapes where rows will be. Say what is loading beside them. */
export function RowSkeletons({ covers }: { covers?: boolean }) {
  return (
    <ul aria-hidden="true">
      {SIX.map((key) => (
        <li className="row" key={key}>
          {covers && <span className="skel skel--cover" />}
          <span className="row__text">
            <span className="skel skel--line" />
            {covers && <span className="skel skel--line skel--short" />}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function AlbumSkeletons() {
  return (
    <ul className="albums" aria-hidden="true">
      {SIX.map((key) => (
        <li key={key}>
          <span className="skel skel--album" />
        </li>
      ))}
    </ul>
  );
}
