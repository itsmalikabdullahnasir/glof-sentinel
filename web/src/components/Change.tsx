/** Late summer change in words. The arrow repeats what the words say. */
export function Change({ change }: { change: string }) {
  if (change.startsWith("grew") || change.startsWith("shrank")) {
    const grew = change.startsWith("grew");
    return (
      <strong className="font-semibold">
        <span aria-hidden="true">{grew ? "↑ " : "↓ "}</span>
        {grew ? "Grew" : "Shrank"} {change.split(" ").slice(1).join(" ").replace(/^[+-]/, "")}
      </strong>
    );
  }
  return (
    <span className="text-muted">
      {change === "no clear change" ? "No clear change" : "Too few readings"}
    </span>
  );
}
