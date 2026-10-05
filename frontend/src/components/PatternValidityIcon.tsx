import { Tooltip } from "@mantine/core";
import { InvalidIcon, ValidIcon } from "../icons";

interface PatternValidityIconProps {
  valid: boolean;
  /** Shown in the tooltip when invalid. */
  error?: string | null;
}

/**
 * Green check / orange warning indicator for a siteswap pattern input's
 * right section.
 */
export function PatternValidityIcon({ valid, error }: PatternValidityIconProps) {
  if (valid) {
    return (
      <ValidIcon
        size={20}
        color="var(--mantine-color-green-6)"
        aria-label="Valid siteswap"
      />
    );
  }
  return (
    <Tooltip label={error ?? "Invalid siteswap"} withArrow color="orange">
      <InvalidIcon
        size={20}
        color="var(--mantine-color-orange-5)"
        aria-label="Invalid siteswap"
        style={{ cursor: "default" }}
      />
    </Tooltip>
  );
}
