import { Badge, Button, Card, Group, Stack, Text, Title } from "@mantine/core";
import { useId, useState } from "react";
import { Link } from "react-router-dom";

interface MiniAppCardProps {
  title: string;
  description: string;
  children?: React.ReactNode;
  actionLabel?: string;
  actionTo?: string;
  status?: string;
  defaultCollapsed?: boolean;
  headerActions?: React.ReactNode;
}

// TODO: make collapsible
export function MiniAppCard({
  title,
  description,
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
        <Group justify="space-between" align="flex-start">
          <div>
            <Title order={3}>{title}</Title>
            <Text c="dimmed" size="sm">
              {description}
            </Text>
          </div>
          <Group gap="xs">
            {status ? <Badge variant="light">{status}</Badge> : null}
            {headerActions}
            <Button
              variant="subtle"
              size="compact-sm"
              onClick={() => setCollapsed((value) => !value)}
              aria-expanded={!collapsed}
              aria-controls={contentId}
              aria-label={`${collapsed ? "Expand" : "Collapse"} ${title}`}
            >
              {collapsed ? "Expand" : "Collapse"}
            </Button>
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
