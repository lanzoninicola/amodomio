export function isCostIncrease(currentCost: number | null | undefined, lastCost: number | null | undefined) {
  return (
    typeof currentCost === "number" &&
    typeof lastCost === "number" &&
    Number.isFinite(currentCost) &&
    Number.isFinite(lastCost) &&
    lastCost > 0 &&
    currentCost > lastCost
  );
}
