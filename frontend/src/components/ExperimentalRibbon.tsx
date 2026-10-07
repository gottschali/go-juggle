import { Badge, Box } from "@mantine/core";
import type { ReactNode } from "react";
import { ExperimentalIcon } from "../icons";
import classes from "./ExperimentalRibbon.module.css";
import { experimentalColor } from '../colors'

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
        leftSection={<ExperimentalIcon size={12} />}
        color={experimentalColor}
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
