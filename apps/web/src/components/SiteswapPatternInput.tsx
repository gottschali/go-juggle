import { TextInput } from "@mantine/core";
import { useDebouncedValue } from "@mantine/hooks";
import { useQuery } from "@tanstack/react-query";
import { fetchSiteswapInfo } from "../api/siteswap";
import { PatternValidityIcon } from "./PatternValidityIcon";

interface Props {
  value: string;
  onChange: (value: string) => void;
  label?: string;
}

// TODO: add an option for accepted variants (vanilla, synchronous, multiplexed, etc.) and validate accordingly. For now, just accept any alphanumeric string.
// TODO: add an option to jump to the sitewap info panel on click of the right section icon, if valid.
export function SiteswapPatternInput({
  value,
  onChange,
  label = "Siteswap pattern",
}: Props) {
  const [debouncedValue] = useDebouncedValue(value, 350);

  const { data } = useQuery({
    // Share the cache with SiteswapInfoPanel which uses the same key.
    queryKey: ["siteswap-info", debouncedValue.trim()],
    queryFn: () => fetchSiteswapInfo(debouncedValue.trim()),
    enabled: debouncedValue.trim().length > 0,
  });

  const rightSection = data ? (
    <PatternValidityIcon valid={Boolean(data.valid)} error={data.error} />
  ) : null;

  return (
    <TextInput
      label={label}
      placeholder="e.g. 531, 97531"
      value={value}
      onChange={(e) => onChange(e.currentTarget.value)}
      rightSection={rightSection}
      rightSectionWidth={32}
    />
  );
}
