import { Tooltip } from "@mantine/core";
import { CheckCircleIcon } from "@phosphor-icons/react/dist/icons/CheckCircle";
import { SealWarningIcon } from "@phosphor-icons/react/dist/icons/SealWarning";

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
      <CheckCircleIcon
        size={20}
        color="var(--mantine-color-green-6)"
        aria-label="Valid siteswap"
      />
    );
  }
  return (
    <Tooltip label={error ?? "Invalid siteswap"} withArrow color="orange">
      <SealWarningIcon
        size={20}
        color="var(--mantine-color-orange-5)"
        aria-label="Invalid siteswap"
        style={{ cursor: "default" }}
      />
    </Tooltip>
  );
}
