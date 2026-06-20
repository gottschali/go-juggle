import { Badge, Box } from "@mantine/core";
import type { ReactNode } from "react";
import { FlaskIcon } from "@phosphor-icons/react";
import classes from "./ExperimentalRibbon.module.css";

interface ExperimentalRibbonProps {
  /** Content the ribbon is pinned to. */
  children: ReactNode;
  /** Ribbon text. Defaults to "Experimental". */
  label?: string;
}

/**
 * Wraps any element and pins a small corner ribbon to it, flagging a feature as
 * not-yet-stable. Reusable wherever an experimental control needs marking.
 */
export function ExperimentalRibbon({
  children,
  label = "Experimental",
}: ExperimentalRibbonProps) {
  return (
    <Box className={classes.wrapper}>
      <Badge
        className={classes.ribbon}
        leftSection={<FlaskIcon size={12} />}
        color="yellow"
        variant="filled"
        size="xs"
        radius="sm"
      >
        {label}
      </Badge>
      {children}
    </Box>
  );
}
