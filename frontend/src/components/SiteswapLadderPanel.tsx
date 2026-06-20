import { useState } from "react";
import { Stack } from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import { useQuery } from "@tanstack/react-query";
import { fetchSiteswapInfo } from "../api/siteswap";
import { SiteswapPatternInput } from "./SiteswapPatternInput";
import { SiteswapLadderDiagram } from "./SiteswapLadderDiagram";

export function SiteswapLadderPanel() {
  const [pattern, setPattern] = useState("531");
  const [debouncedPattern] = useDebouncedValue(pattern, 350);
  const trimmed = debouncedPattern.trim();

  const { data } = useQuery({
    queryKey: ["siteswap-info", trimmed],
    queryFn: () => fetchSiteswapInfo(trimmed),
    enabled: trimmed.length > 0,
  });

  return (
    <Stack gap="sm">
      <SiteswapPatternInput value={pattern} onChange={setPattern} />
      {data?.valid ? (
        <SiteswapLadderDiagram sequence={trimmed} defaultSettingsOpen />
      ) : null}
    </Stack>
  );
}
