import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { SiteswapTrainer } from "./SiteswapTrainer";

interface SiteswapTrainerPanelProps {
  /** Initial pattern when no `?pattern=` query param is present. */
  defaultPattern?: string;
}

export function SiteswapTrainerPanel({
  defaultPattern = "97531",
}: SiteswapTrainerPanelProps) {
  const [searchParams] = useSearchParams();
  const [pattern, setPattern] = useState(
    () => searchParams.get("pattern") ?? defaultPattern,
  );

  return <SiteswapTrainer pattern={pattern} onPatternChange={setPattern} />;
}
