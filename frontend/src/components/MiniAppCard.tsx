import {
  ActionIcon,
  Badge,
  Button,
  Card,
  Group,
  Stack,
  Text,
  Title,
  VisuallyHidden,
} from "@mantine/core";
import { ArrowsInLineVerticalIcon } from "@phosphor-icons/react/dist/icons/ArrowsInLineVertical";
import { useId, useState } from "react";
import { Link } from "react-router-dom";

interface MiniAppCardProps {
  title: string;
  description: string;
  icon?: React.ReactNode;
  children?: React.ReactNode;
  actionLabel?: string;
  actionTo?: string;
  status?: string;
  defaultCollapsed?: boolean;
  headerActions?: React.ReactNode;
}

export function MiniAppCard({
  title,
  description,
  icon,
  children,
  actionLabel,
  actionTo,
  status,
  defaultCollapsed = false,
  headerActions,
}: MiniAppCardProps) {
  const [collapsed, setCollapsed] = useState(defaultCollapsed);
  const contentId = useId();

  return (
    <Card withBorder radius="md" padding="lg">
      <Stack gap="sm">
        <Group justify="space-between" align="flex-start" wrap="nowrap">
          <Group gap="sm" align="flex-start" wrap="nowrap">
            {icon ? <span aria-hidden>{icon}</span> : null}
            <div>
              <Title order={3}>{title}</Title>
              <Text c="dimmed" size="sm">
                {description}
              </Text>
            </div>
          </Group>
          <Group gap="xs">
            {status ? <Badge variant="light">{status}</Badge> : null}
            {headerActions}
            <ActionIcon
              variant="subtle"
              onClick={() => setCollapsed((value) => !value)}
            >
              <VisuallyHidden>
                `${collapsed ? "Expand" : "Collapse"}`
              </VisuallyHidden>
              <ArrowsInLineVerticalIcon size={8} />
            </ActionIcon>
          </Group>
        </Group>
        {!collapsed ? (
          <Stack gap="sm" id={contentId}>
            {children}
            {actionTo ? (
              <Group justify="flex-end">
                <Button
                  component={Link}
                  to={actionTo}
                  variant="light"
                  size="sm"
                >
                  {actionLabel ?? "Open"}
                </Button>
              </Group>
            ) : null}
          </Stack>
        ) : null}
      </Stack>
    </Card>
  );
}
